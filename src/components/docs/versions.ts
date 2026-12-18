import type { VersionError, VersionResult, VersionSnapshot, VersionStorage } from "@blocknote/core/extensions";
import { prosemirrorToYXmlFragment, yXmlFragmentToProseMirrorRootNode } from "y-prosemirror";
import * as Y from "yjs";
import { fromB64, toB64, type DocSync } from "@/lib/docs/sync";
import { createClient } from "@/lib/supabase/client";
import type { AnyEditor } from "./doc-context";

const PAGE = 30;

type Row = {
  id: string;
  name: string | null;
  editors: string[];
  startedAt: string;
  savedAt: string;
  restoredFrom: { id: string; savedAt: string } | null;
};

function toSnapshot(r: Row): VersionSnapshot {
  return {
    id: r.id,
    createdAt: Date.parse(r.savedAt),
    name: r.name ?? undefined,
    by: r.editors,
    restoredFrom: r.restoredFrom ? { id: r.restoredFrom.id, createdAt: Date.parse(r.restoredFrom.savedAt) } : undefined,
  };
}

function toError(error: { message?: string; code?: string }): VersionError {
  const m = error.message ?? "";
  if (m.includes("not_found")) return { type: "not-found" };
  if (m.includes("not_allowed")) return { type: "forbidden" };
  if (/fetch|network|abort/i.test(m) || !error.code) return { type: "network" };
  return { type: "server", status: 500 };
}

function fail<T>(error: { message?: string; code?: string }): VersionResult<T> {
  return { ok: false, error: toError(error) };
}

/**
 * The doc's version history, kept in Supabase (see doc_versions). Versions are saved by
 * compact_doc as people write; here they're listed, opened, named and restored.
 * People who can only view the doc can look through versions but not change them.
 */
export function docVersionStorage(opts: {
  sync: DocSync;
  editable: boolean;
  /** The live editor, for its schema; set once it exists. */
  getEditor: () => AnyEditor | null;
  /** After a restore: back to the live doc. */
  onRestored: () => void;
}): VersionStorage<Uint8Array> {
  const { sync, editable, getEditor, onRestored } = opts;
  const supabase = createClient();

  const storage: VersionStorage<Uint8Array> = {
    showCurrentVersion: true,
    historyIncludesBeginning: false,

    async list(signal, cursor) {
      const { data, error } = await supabase
        .rpc("list_doc_versions", { p_doc: sync.docId, p_before: cursor ? Number(cursor) : undefined })
        .abortSignal(signal);
      if (error) return fail(error);
      const rows = (data ?? []) as unknown as Row[];
      return {
        ok: true,
        value: {
          snapshots: rows.map(toSnapshot),
          nextCursor: rows.length === PAGE ? rows[rows.length - 1].id : undefined,
        },
      };
    },

    async getContent(id, signal) {
      const { data, error } = await supabase.rpc("get_doc_version", { p_version: Number(id) }).abortSignal(signal);
      if (error) return fail(error);
      return { ok: true, value: fromB64(data as string) };
    },
  };

  if (!editable) return storage;

  storage.create = async (content, name) => {
    const { data, error } = await supabase.rpc("save_doc_version", {
      p_doc: sync.docId,
      p_state: toB64(content),
      p_name: name,
    });
    if (error) return fail(error);
    return { ok: true, value: toSnapshot(data as unknown as Row) };
  };

  storage.rename = async (id, name) => {
    const { error } = await supabase.rpc("rename_doc_version", { p_version: Number(id), p_name: name ?? "" });
    return error ? fail(error) : { ok: true, value: undefined };
  };

  // Restoring writes the old text into the live doc as an ordinary edit, so everyone
  // in the doc sees it at once, and keeps the result as a version of its own.
  storage.restore = async (id) => {
    const editor = getEditor();
    if (!editor) return { ok: false, error: { type: "network" } };
    // Edits made just before stay in the history as the previous version.
    await sync.saveNow();
    const { data, error } = await supabase.rpc("get_doc_version", { p_version: Number(id) });
    if (error) return fail(error);
    const old = new Y.Doc();
    try {
      Y.applyUpdate(old, fromB64(data as string));
      const node = yXmlFragmentToProseMirrorRootNode(old.getXmlFragment("document-store"), editor.pmSchema);
      prosemirrorToYXmlFragment(node, sync.fragment);
    } finally {
      old.destroy();
    }
    const saved = await supabase.rpc("save_doc_version", {
      p_doc: sync.docId,
      p_state: toB64(Y.encodeStateAsUpdate(sync.ydoc)),
      p_restored_from: Number(id),
    });
    // The doc is restored either way; only its entry in the history is missing.
    if (saved.error) console.warn("Couldn't record the restore", saved.error);
    // Once the sidebar has left the preview.
    setTimeout(onRestored, 0);
    return { ok: true, value: undefined };
  };

  return storage;
}
