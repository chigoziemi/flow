"use client";

import { useSyncExternalStore } from "react";
import { byPosition } from "@/lib/position";
import { createClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/live";
import type { Column, Group, Item } from "@/lib/types";

/**
 * Live board data for embeds in docs (board blocks and item chips). Every embed of the
 * same board shares one load and one Realtime channel; it's all read under RLS, so
 * someone who can't open the board gets "denied" rather than its data.
 */
export type BoardSnapshot = {
  status: "loading" | "ok" | "denied";
  board: { id: string; name: string; item_label: string } | null;
  columns: Column[];
  groups: Group[];
  /** Items and subitems, not trashed. */
  items: Item[];
};

const LOADING: BoardSnapshot = { status: "loading", board: null, columns: [], groups: [], items: [] };
const MAX_ITEMS = 500;

type Entry = {
  snap: BoardSnapshot;
  listeners: Set<() => void>;
  close: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
  releaseTimer: ReturnType<typeof setTimeout> | null;
};
const entries = new Map<string, Entry>();

async function load(boardId: string): Promise<BoardSnapshot> {
  const supabase = createClient();
  const [board, columns, groups, items] = await Promise.all([
    supabase.from("boards").select("id, name, item_label").eq("id", boardId).maybeSingle(),
    supabase.from("board_columns").select("*").eq("board_id", boardId).order("position"),
    supabase.from("groups").select("*").eq("board_id", boardId).order("position"),
    supabase.from("items").select("*").eq("board_id", boardId).order("position").limit(MAX_ITEMS),
  ]);
  if (!board.data) return { ...LOADING, status: "denied" };
  return {
    status: "ok",
    board: board.data,
    columns: (columns.data ?? []) as Column[],
    groups: ((groups.data ?? []) as Group[]).sort(byPosition),
    items: (items.data ?? []) as Item[],
  };
}

function refresh(boardId: string, delay = 300) {
  const e = entries.get(boardId);
  if (!e) return;
  if (e.timer) clearTimeout(e.timer);
  e.timer = setTimeout(async () => {
    const snap = await load(boardId).catch(() => null);
    const now = entries.get(boardId);
    if (!snap || !now) return;
    now.snap = snap;
    for (const fn of now.listeners) fn();
  }, delay);
}

function acquire(boardId: string, fn: () => void) {
  let e = entries.get(boardId);
  if (!e) {
    e = { snap: LOADING, listeners: new Set(), close: null, timer: null, releaseTimer: null };
    entries.set(boardId, e);
    refresh(boardId, 0);
    const reload = () => refresh(boardId);
    const byBoard = `board_id=eq.${boardId}`;
    e.close = openChannel(`doc-embed:${boardId}`, undefined, (ch) =>
      ch
        .on("postgres_changes", { event: "*", schema: "public", table: "items", filter: byBoard }, reload)
        .on("postgres_changes", { event: "*", schema: "public", table: "groups", filter: byBoard }, reload)
        .on("postgres_changes", { event: "*", schema: "public", table: "board_columns", filter: byBoard }, reload)
        // Trashed rows stop being readable, so their UPDATE never arrives; the trash entry does.
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "trash", filter: byBoard }, reload)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "boards", filter: `id=eq.${boardId}` }, reload),
    );
  }
  if (e.releaseTimer) {
    clearTimeout(e.releaseTimer);
    e.releaseTimer = null;
  }
  e.listeners.add(fn);
  return () => {
    const cur = entries.get(boardId);
    if (!cur) return;
    cur.listeners.delete(fn);
    if (cur.listeners.size === 0) {
      // Linger a moment: blocks remount while being dragged or edited.
      cur.releaseTimer = setTimeout(() => {
        if (cur.listeners.size > 0) return;
        cur.close?.();
        if (cur.timer) clearTimeout(cur.timer);
        entries.delete(boardId);
      }, 5000);
    }
  };
}

export function useBoardSnapshot(boardId: string | null | undefined): BoardSnapshot {
  return useSyncExternalStore(
    (fn) => (boardId ? acquire(boardId, fn) : () => {}),
    () => (boardId ? (entries.get(boardId)?.snap ?? LOADING) : LOADING),
    () => LOADING,
  );
}

/** Forces a reload, e.g. right after creating items so chips don't wait for Realtime. */
export function refreshBoardSnapshot(boardId: string) {
  refresh(boardId, 0);
}
