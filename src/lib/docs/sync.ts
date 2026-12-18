"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import * as Y from "yjs";
import { createClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/live";

/**
 * Keeps a Yjs document in step with everyone else who has the doc open, and saved.
 *
 * - Live: each edit is broadcast on the private Realtime channel "doc:<id>". Newcomers
 *   send their state vector ("sv") and the others answer with whatever they're missing.
 * - Saved: each edit is also stored as a row (push_doc_update). Opening a doc loads the
 *   merged state plus those rows (load_doc). Every so often a client merges the rows into
 *   the state and drops them (compact_doc), naming the rows it merged one by one.
 * - Presence: Realtime presence lists who's here; Yjs awareness carries their cursors.
 *
 * Yjs updates can be applied more than once and in any order, which is what makes
 * all of this safe to retry.
 */

export type SyncStatus = "loading" | "saved" | "saving" | "offline" | "error";
export type Peer = { key: string; userId: string; name: string; color: string };
export type DocMeta = { title?: string; icon?: string | null; private?: boolean };
export type Me = { id: string; name: string; color: string };

type Snapshot = { status: SyncStatus; peers: Peer[] };
type Loaded = { access: "edit" | "view"; state: string | null; updates: [number, string][] };

/** Edits that came from elsewhere: applied, never sent back out. */
const REMOTE = Symbol("remote");
/** Realtime messages above this size aren't broadcast; others are told to re-read the doc. */
const MAX_BROADCAST = 200_000;
/** Merge saved rows once there are this many... */
const COMPACT_ROWS = 30;
/** ...or once this long has passed since the last merge with unmerged edits of ours... */
const COMPACT_EVERY = 60_000;
/** ...or when typing has stopped this long (keeps search text fresh if the tab is then closed). */
const COMPACT_IDLE = 5_000;

export class DocSync {
  readonly ydoc = new Y.Doc();
  readonly awareness = new Awareness(this.ydoc);
  readonly fragment = this.ydoc.getXmlFragment("document-store");
  canEdit = false;

  private supabase = createClient();
  private snapshot: Snapshot = { status: "loading", peers: [] };
  private listeners = new Set<() => void>();
  private metaListeners = new Set<(meta: DocMeta) => void>();
  private channel: RealtimeChannel | null = null;
  private closeChannel: (() => void) | null = null;
  private subscribedOnce = false;
  private destroyed = false;

  /** Local edits not yet saved. */
  private pending: Uint8Array[] = [];
  private flushing = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  /** An edit was too big to broadcast: tell the others to re-read once it's saved. */
  private pokeAfterSave = false;

  /** Saved rows we know of (from loads and our own saves), not yet merged. */
  private rows = new Set<number>();
  private compacting = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCompact = Date.now();
  /** We've saved edits since the last merge. */
  private dirty = false;

  constructor(
    readonly docId: string,
    private me: Me,
    /** Plain text of the doc, stored for search and previews when rows are merged. */
    private getText: () => string = () => "",
  ) {}

  // ---------- Store for React (useSyncExternalStore) ----------
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.snapshot;
  private set(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const fn of this.listeners) fn();
  }

  setTextSource(fn: () => string) {
    this.getText = fn;
  }

  // ---------- Lifecycle ----------
  /** Loads the doc and joins its channel. Throws "not_found" if it can't be opened. */
  async start() {
    const loaded = await this.load();
    this.canEdit = loaded.access === "edit";
    this.apply(loaded, REMOTE);

    this.ydoc.on("update", this.onLocalUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
    this.awareness.setLocalStateField("user", { name: this.me.name, color: this.me.color });

    this.closeChannel = openChannel(
      `doc:${this.docId}`,
      { config: { private: true, broadcast: { self: false }, presence: { key: String(this.ydoc.clientID) } } },
      (ch) => this.setup(ch),
      (ch) => void this.onSubscribed(ch),
    );

    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", this.onBeforeUnload);
      document.addEventListener("visibilitychange", this.onVisibility);
    }
    this.set({ status: "saved" });
    void this.maybeCompact();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    // Leaving within the app: JS keeps running, so these still finish.
    void this.flush().then(() => this.maybeCompact(true));
    removeAwarenessStates(this.awareness, [this.ydoc.clientID], "leave");
    this.ydoc.off("update", this.onLocalUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    this.closeChannel?.();
    if (typeof window !== "undefined") {
      window.removeEventListener("beforeunload", this.onBeforeUnload);
      document.removeEventListener("visibilitychange", this.onVisibility);
    }
  }

  /** Saves and merges every edit, so the version history holds the doc as it is now. */
  async saveNow() {
    await this.flush();
    await this.maybeCompact(true);
  }

  /** Has edits that aren't saved yet. */
  get unsaved() {
    return this.pending.length > 0 || this.flushing;
  }

  // ---------- Loading ----------
  private async load(): Promise<Loaded> {
    const { data, error } = await this.supabase.rpc("load_doc", { p_doc: this.docId });
    if (error) throw new Error(error.message.includes("not_found") ? "not_found" : error.message);
    return data as unknown as Loaded;
  }

  private apply(loaded: Loaded, origin: unknown) {
    Y.transact(
      this.ydoc,
      () => {
        if (loaded.state) Y.applyUpdate(this.ydoc, fromB64(loaded.state), origin);
        for (const [id, data] of loaded.updates) {
          Y.applyUpdate(this.ydoc, fromB64(data), origin);
          this.rows.add(id);
        }
      },
      origin,
    );
  }

  /** Re-reads the saved doc (after reconnecting, or when told an edit was too big to broadcast). */
  private async reload() {
    try {
      this.apply(await this.load(), REMOTE);
    } catch {
      // Offline or gone; the next reconnect tries again.
    }
  }

  // ---------- Realtime ----------
  private setup(ch: RealtimeChannel) {
    this.channel = ch;
    ch.on("broadcast", { event: "u" }, ({ payload }) => {
      if (typeof payload?.d === "string") Y.applyUpdate(this.ydoc, fromB64(payload.d), REMOTE);
    });
    ch.on("broadcast", { event: "sv" }, ({ payload }) => {
      if (!this.canEdit || typeof payload?.sv !== "string") return;
      const diff = Y.encodeStateAsUpdate(this.ydoc, fromB64(payload.sv));
      if (diff.length > 2) this.broadcastUpdate(diff);
      // Let the newcomer see our cursor straight away.
      this.send("aw", { d: toB64(encodeAwarenessUpdate(this.awareness, [this.ydoc.clientID])) });
    });
    ch.on("broadcast", { event: "poke" }, () => void this.reload());
    ch.on("broadcast", { event: "aw" }, ({ payload }) => {
      if (typeof payload?.d === "string") applyAwarenessUpdate(this.awareness, fromB64(payload.d), REMOTE);
    });
    ch.on("broadcast", { event: "meta" }, ({ payload }) => {
      for (const fn of this.metaListeners) fn(payload as DocMeta);
    });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<{ userId: string; name: string; color: string }>();
      const peers = Object.entries(state).flatMap(([key, metas]) =>
        metas[0] ? [{ key, userId: metas[0].userId, name: metas[0].name, color: metas[0].color }] : [],
      );
      this.set({ peers });
    });
    ch.on("presence", { event: "leave" }, ({ key }) => {
      const id = Number(key);
      if (Number.isFinite(id) && id !== this.ydoc.clientID) removeAwarenessStates(this.awareness, [id], REMOTE);
    });
  }

  private async onSubscribed(ch: RealtimeChannel) {
    if (this.destroyed) return;
    const again = this.subscribedOnce;
    this.subscribedOnce = true;
    await ch.track({ userId: this.me.id, name: this.me.name, color: this.me.color });
    // After a reconnect, pick up edits that were saved while we were away.
    if (again) await this.reload();
    if (!this.canEdit) return;
    this.send("sv", { sv: toB64(Y.encodeStateVector(this.ydoc)) });
    this.send("aw", { d: toB64(encodeAwarenessUpdate(this.awareness, [this.ydoc.clientID])) });
    // Anything typed while disconnected was saved (or is waiting) but never broadcast.
    if (again) this.broadcastUpdate(Y.encodeStateAsUpdate(this.ydoc));
  }

  private send(event: string, payload: Record<string, unknown>) {
    if (!this.channel || !this.canEdit) return;
    void this.channel.send({ type: "broadcast", event, payload });
  }

  private broadcastUpdate(update: Uint8Array) {
    const d = toB64(update);
    if (d.length > MAX_BROADCAST) this.pokeAfterSave = true;
    else this.send("u", { d });
  }

  /** Title, icon and privacy changes, for the header of everyone else's copy. */
  sendMeta(meta: DocMeta) {
    this.send("meta", meta);
  }
  onMeta(fn: (meta: DocMeta) => void) {
    this.metaListeners.add(fn);
    return () => {
      this.metaListeners.delete(fn);
    };
  }

  // ---------- Local edits ----------
  private onLocalUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE || !this.canEdit) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.broadcastUpdate(update);
    this.pending.push(update);
    this.set({ status: this.snapshot.status === "offline" ? "offline" : "saving" });
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => void this.flush(), 400);
  };

  private onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin === REMOTE) return;
    const changed = [...added, ...updated, ...removed];
    if (changed.length) this.send("aw", { d: toB64(encodeAwarenessUpdate(this.awareness, changed)) });
  };

  /** Saves pending edits as one row. Retries with backoff while offline. */
  private async flush(): Promise<void> {
    if (this.flushing || this.pending.length === 0) return;
    this.flushing = true;
    const batch = this.pending;
    this.pending = [];
    const merged = batch.length === 1 ? batch[0] : Y.mergeUpdates(batch);
    const { data, error } = await this.supabase.rpc("push_doc_update", { p_doc: this.docId, p_data: toB64(merged) });
    this.flushing = false;
    if (error) {
      this.pending.unshift(merged);
      if (error.message.includes("not_allowed")) {
        // Lost edit rights (made view-only, or the doc was deleted or made private).
        this.canEdit = false;
        this.set({ status: "error" });
        return;
      }
      this.set({ status: "offline" });
      if (!this.destroyed) {
        this.flushTimer = setTimeout(() => void this.flush(), this.retryDelay);
        this.retryDelay = Math.min(this.retryDelay * 2, 30_000);
      }
      return;
    }
    this.retryDelay = 1000;
    this.rows.add(data);
    this.dirty = true;
    if (this.pokeAfterSave) {
      this.pokeAfterSave = false;
      this.send("poke", {});
    }
    if (this.pending.length) return this.flush();
    this.set({ status: "saved" });
    void this.maybeCompact();
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (!this.destroyed) {
      this.idleTimer = setTimeout(() => {
        if (!this.unsaved) void this.maybeCompact(true);
      }, COMPACT_IDLE);
    }
  }

  /**
   * Merges the saved rows into the doc's state. Re-reads them first, so the merged
   * state holds every row it names (Yjs ignores the parts we already have).
   */
  private async maybeCompact(leaving = false) {
    if (!this.canEdit || this.compacting) return;
    const many = this.rows.size >= COMPACT_ROWS && Date.now() - this.lastCompact > 10_000;
    const due = this.dirty && (leaving || Date.now() - this.lastCompact > COMPACT_EVERY);
    if (!many && !due) return;
    this.compacting = true;
    try {
      const loaded = await this.load();
      this.apply(loaded, REMOTE);
      const ids = loaded.updates.map(([id]) => id).slice(0, 5000);
      const { error } = await this.supabase.rpc("compact_doc", {
        p_doc: this.docId,
        p_state: toB64(Y.encodeStateAsUpdate(this.ydoc)),
        p_ids: ids,
        p_text: this.getText(),
      });
      if (!error) {
        for (const id of ids) this.rows.delete(id);
        this.dirty = false;
      }
    } catch {
      // Try again later.
    } finally {
      this.lastCompact = Date.now();
      this.compacting = false;
    }
  }

  private onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (this.unsaved) e.preventDefault();
  };

  private onVisibility = () => {
    if (document.visibilityState === "hidden") void this.flush().then(() => this.maybeCompact(true));
  };
}

export function toB64(u: Uint8Array) {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b: string) {
  // Postgres' encode(…, 'base64') wraps lines.
  const s = atob(b.replace(/\s/g, ""));
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
