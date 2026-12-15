"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { nextColor } from "@/lib/colors";
import type { BoardData } from "@/lib/data";
import { byPosition, positionBetween } from "@/lib/position";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/live";
import { removeStoredFiles } from "@/lib/files";
import { asFiles } from "@/lib/values";
import type { Json } from "@/lib/supabase/database.types";
import {
  DEFAULT_WIDTH,
  type Board,
  type Column,
  type ColumnType,
  type Dependency,
  type Group,
  type Item,
  type ItemData,
  type Member,
} from "@/lib/types";
import { useToast } from "../ui/toast";

type JsonValue = NonNullable<Json>;

/** The columns of an item that are written on insert. */
function itemRow(i: Item) {
  return {
    id: i.id,
    board_id: i.board_id,
    group_id: i.group_id,
    parent_id: i.parent_id,
    name: i.name,
    position: i.position,
    data: i.data as JsonValue,
    created_at: i.created_at,
  };
}

type State = Pick<BoardData, "board" | "columns" | "groups" | "items" | "dependencies">;
type PgResult = PromiseLike<{ error: { message: string } | null }>;

/**
 * Board state with optimistic updates: the screen changes at once, the write
 * goes to Supabase, and if it fails the change is rolled back with a toast.
 */
export function useBoard(initial: BoardData) {
  const [state, setState] = useState<State>({
    board: initial.board,
    columns: [...initial.columns].sort(byPosition),
    groups: [...initial.groups].sort(byPosition),
    items: initial.items,
    dependencies: initial.dependencies,
  });
  // Latest committed state, for event handlers that run between renders.
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const toast = useToast();
  const router = useRouter();
  const supabase = createClient();
  /** Viewers, view-only guests and archived boards: nothing is saved. */
  // Archiving arrives live (realtime) before the page refreshes, so follow the board row too.
  const readOnly = initial.access !== "edit" || Boolean(state.board.archived_at);
  const readOnlyRef = useRef(readOnly);
  useLayoutEffect(() => {
    readOnlyRef.current = readOnly;
  });
  const refuse = useCallback(() => {
    toast(
      stateRef.current.board.archived_at
        ? "This board is archived. Restore it to make changes."
        : "You can view this board but not change it.",
    );
  }, [toast]);

  // update id -> item id, for the speech-bubble counters on each row
  const [updateIndex, setUpdateIndex] = useState(() => new Map(initial.updateIndex));
  const updateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const itemId of updateIndex.values()) counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
    return counts;
  }, [updateIndex]);
  const trackUpdate = useCallback((id: string, itemId: string | null) => {
    setUpdateIndex((m) => {
      if (itemId ? m.get(id) === itemId : !m.has(id)) return m;
      const next = new Map(m);
      if (itemId) next.set(id, itemId);
      else next.delete(id);
      return next;
    });
  }, []);

  // Writes still in flight. Leaving the page now would drop them, so the
  // browser is asked to confirm until they finish.
  const pending = useRef(0);
  const viewers = useLiveBoard(initial.board.id, initial.me, setState, setUpdateIndex, trackUpdate, pending);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const mutate = useCallback(
    async (update: (s: State) => State, request: () => PgResult | Promise<unknown>) => {
      if (readOnlyRef.current) {
        refuse();
        return false;
      }
      const before = stateRef.current;
      setState(update);
      pending.current++;
      let res: { error?: { message: string } | null } | undefined;
      try {
        res = (await request()) as typeof res;
      } catch (e) {
        res = { error: { message: e instanceof Error ? e.message : "network error" } };
      } finally {
        pending.current--;
      }
      if (res?.error) {
        setState(before);
        toast(`Couldn't save: ${res.error.message}`);
        return false;
      }
      return true;
    },
    [toast, refuse],
  );

  const boardId = state.board.id;

  const itemsByGroup = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const g of state.groups) map.set(g.id, []);
    for (const it of state.items) if (!it.parent_id) map.get(it.group_id)?.push(it);
    for (const list of map.values()) list.sort(byPosition);
    return map;
  }, [state.groups, state.items]);

  /** Subitems of each item, in order. Subitems are one level deep and never in itemsByGroup. */
  const subitemsByParent = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const it of state.items) {
      if (!it.parent_id) continue;
      const list = map.get(it.parent_id);
      if (list) list.push(it);
      else map.set(it.parent_id, [it]);
    }
    for (const list of map.values()) list.sort(byPosition);
    return map;
  }, [state.items]);

  // ---------- Board ----------
  const updateBoard = (patch: Partial<Pick<Board, "name" | "description" | "item_label" | "view_settings">>) =>
    mutate(
      (s) => ({ ...s, board: { ...s.board, ...patch } }),
      async () => {
        const { view_settings, ...rest } = patch;
        const res = await supabase
          .from("boards")
          .update(view_settings ? { ...rest, view_settings: view_settings as JsonValue } : rest)
          .eq("id", boardId);
        if (!res.error && patch.name) router.refresh(); // sidebar shows the name
        return res;
      },
    );

  // ---------- Groups ----------
  const addGroup = (atTop = true) => {
    const groups = stateRef.current.groups;
    const group: Group = {
      id: crypto.randomUUID(),
      board_id: boardId,
      title: "New group",
      color: nextColor(groups.map((g) => g.color)),
      position: atTop ? positionBetween(undefined, groups[0]?.position) : positionBetween(groups.at(-1)?.position, undefined),
      collapsed: false,
      created_at: new Date().toISOString(),
    };
    void mutate(
      (s) => ({ ...s, groups: [...s.groups, group].sort(byPosition) }),
      () => supabase.from("groups").insert(group),
    );
    return group.id;
  };

  const updateGroup = (id: string, patch: Partial<Pick<Group, "title" | "color" | "collapsed">>) => {
    // Someone who can only view still folds groups away, just without saving it.
    if (readOnlyRef.current && Object.keys(patch).every((k) => k === "collapsed")) {
      setState((s) => ({ ...s, groups: s.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
      return Promise.resolve(true);
    }
    return mutate(
      (s) => ({ ...s, groups: s.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }),
      () => supabase.from("groups").update(patch).eq("id", id),
    );
  };

  /** Moves a group and its items to the trash, with Undo on the toast. */
  const deleteGroup = async (id: string) => {
    const before = stateRef.current;
    const group = before.groups.find((g) => g.id === id);
    let trashId: string | null = null;
    const ok = await mutate(
      (s) => {
        const gone = new Set(s.items.filter((i) => i.group_id === id).map((i) => i.id));
        return {
          ...s,
          groups: s.groups.filter((g) => g.id !== id),
          items: s.items.filter((i) => !gone.has(i.id)),
          dependencies: s.dependencies.filter((d) => !gone.has(d.item_id) && !gone.has(d.depends_on)),
        };
      },
      async () => {
        const res = await supabase.rpc("trash_group", { p_group: id });
        trashId = res.data;
        return res;
      },
    );
    if (ok && trashId && group) {
      const id2 = trashId;
      toast(`Moved "${group.title}" to the trash`, {
        label: "Undo",
        run: () =>
          void mutate(
            (s) => ({
              ...s,
              groups: [...s.groups.filter((g) => g.id !== group.id), group].sort(byPosition),
              items: [...s.items.filter((i) => i.group_id !== group.id), ...before.items.filter((i) => i.group_id === group.id)],
              dependencies: before.dependencies,
            }),
            () => supabase.rpc("restore_trash", { p_id: id2 }),
          ),
      });
    }
    return ok;
  };

  const moveGroup = (id: string, dir: -1 | 1) => {
    const groups = stateRef.current.groups;
    const i = groups.findIndex((g) => g.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= groups.length) return;
    const a = dir === -1 ? groups[j - 1]?.position : groups[j].position;
    const b = dir === -1 ? groups[j].position : groups[j + 1]?.position;
    const position = positionBetween(a, b);
    return mutate(
      (s) => ({
        ...s,
        groups: s.groups.map((g) => (g.id === id ? { ...g, position } : g)).sort(byPosition),
      }),
      () => supabase.from("groups").update({ position }).eq("id", id),
    );
  };

  // ---------- Items ----------
  const addItem = (groupId: string, name: string, where: "top" | "bottom" = "bottom", data: ItemData = {}) => {
    const list = itemsByGroup.get(groupId) ?? [];
    const item: Item = {
      id: crypto.randomUUID(),
      board_id: boardId,
      group_id: groupId,
      name,
      position:
        where === "top"
          ? positionBetween(undefined, list[0]?.position)
          : positionBetween(list.at(-1)?.position, undefined),
      data,
      parent_id: null,
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    void mutate(
      (s) => ({ ...s, items: [...s.items, item] }),
      () => supabase.from("items").insert(itemRow(item)),
    );
    return item.id;
  };

  const addSubitem = (parentId: string, name: string) => {
    const parent = stateRef.current.items.find((i) => i.id === parentId);
    if (!parent || parent.parent_id) return null;
    const list = subitemsByParent.get(parentId) ?? [];
    const item: Item = {
      id: crypto.randomUUID(),
      board_id: boardId,
      group_id: parent.group_id,
      parent_id: parentId,
      name,
      position: positionBetween(list.at(-1)?.position, undefined),
      data: {},
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    void mutate(
      (s) => ({ ...s, items: [...s.items, item] }),
      () => supabase.from("items").insert(itemRow(item)),
    );
    return item.id;
  };

  const renameItem = (id: string, name: string) =>
    mutate(
      (s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, name } : i)) }),
      () => supabase.from("items").update({ name }).eq("id", id),
    );

  const setValue = (itemId: string, columnId: string, value: ItemData[string]) =>
    mutate(
      (s) => ({
        ...s,
        items: s.items.map((i) => {
          if (i.id !== itemId) return i;
          const data = { ...i.data };
          if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) delete data[columnId];
          else data[columnId] = value;
          return { ...i, data };
        }),
      }),
      () =>
        supabase.rpc("set_item_value", {
          p_item_id: itemId,
          p_column_id: columnId,
          p_value: (value === "" || (Array.isArray(value) && value.length === 0) ? null : value) as Json,
        }),
    );

  // Files of trashed items stay until the trash is emptied; a deleted column's go at once.
  const filePaths = (items: Item[], columnId?: string) => {
    const cols = stateRef.current.columns.filter((c) => c.type === "file" && (!columnId || c.id === columnId));
    return items.flatMap((i) => cols.flatMap((c) => asFiles(i.data[c.id]).map((f) => f.path)));
  };

  /** The items plus their subitems (deleting a parent deletes its subitems too). */
  const withSubitems = (ids: string[]) => {
    const set = new Set(ids);
    return stateRef.current.items.filter((i) => set.has(i.id) || (i.parent_id !== null && set.has(i.parent_id)));
  };

  /** Moves items (and their subitems) to the trash. Resolves to the trash entry, for Undo. */
  const deleteItems = async (ids: string[]): Promise<string | null> => {
    const removed = withSubitems(ids);
    const gone = new Set(removed.map((i) => i.id));
    let trashId: string | null = null;
    const ok = await mutate(
      (s) => ({
        ...s,
        items: s.items.filter((i) => !gone.has(i.id)),
        dependencies: s.dependencies.filter((d) => !gone.has(d.item_id) && !gone.has(d.depends_on)),
      }),
      async () => {
        const res = await supabase.rpc("trash_items", { p_ids: ids });
        trashId = res.data;
        return res;
      },
    );
    return ok ? trashId : null;
  };

  const duplicateItems = (ids: string[]) => {
    const copies: Item[] = [];
    for (const id of ids) {
      const it = stateRef.current.items.find((i) => i.id === id);
      if (!it) continue;
      const list = (it.parent_id ? subitemsByParent.get(it.parent_id) : itemsByGroup.get(it.group_id)) ?? [];
      const idx = list.findIndex((x) => x.id === id);
      copies.push({
        ...it,
        id: crypto.randomUUID(),
        name: `${it.name} (copy)`.slice(0, 255),
        position: positionBetween(it.position, list[idx + 1]?.position),
        created_at: new Date().toISOString(),
      });
    }
    return mutate(
      (s) => ({ ...s, items: [...s.items, ...copies] }),
      () =>
        supabase.from("items").insert(copies.map(itemRow)),
    );
  };

  const moveItemsToGroup = (ids: string[], groupId: string) => {
    const list = itemsByGroup.get(groupId) ?? [];
    let last = list.at(-1)?.position ?? 0;
    const positions = new Map(ids.map((id) => [id, (last = last + 1)]));
    return mutate(
      (s) => ({
        ...s,
        // Subitems follow their parent (the database does the same).
        items: s.items.map((i) =>
          positions.has(i.id)
            ? { ...i, group_id: groupId, position: positions.get(i.id)! }
            : i.parent_id && positions.has(i.parent_id)
              ? { ...i, group_id: groupId }
              : i,
        ),
      }),
      async () => {
        const results = await Promise.all(
          ids.map((id) =>
            supabase.from("items").update({ group_id: groupId, position: positions.get(id)! }).eq("id", id),
          ),
        );
        return results.find((r) => r.error) ?? { error: null };
      },
    );
  };

  /** Local-only move used while dragging; persistItemPosition saves the result. */
  const placeItemLocally = (id: string, groupId: string, position: number) =>
    setState((s) => ({
      ...s,
      items: s.items.map((i) =>
        i.id === id ? { ...i, group_id: groupId, position } : i.parent_id === id ? { ...i, group_id: groupId } : i,
      ),
    }));

  const persistItemPosition = (
    id: string,
    original: { group_id: string; position: number },
    final: { group_id: string; position: number },
  ) => {
    if (readOnlyRef.current) {
      placeItemLocally(id, original.group_id, original.position);
      refuse();
      return;
    }
    placeItemLocally(id, final.group_id, final.position);
    if (final.group_id === original.group_id && final.position === original.position) return;
    void supabase
      .from("items")
      .update({ group_id: final.group_id, position: final.position })
      .eq("id", id)
      .then(({ error }) => {
        if (error) {
          placeItemLocally(id, original.group_id, original.position);
          toast(`Couldn't move item: ${error.message}`);
        }
      });
  };

  /** Puts trashed items back (the toast's Undo). */
  const restoreItems = (trashId: string, items: Item[], dependencies: Dependency[] = []) =>
    mutate(
      (s) => {
        const known = new Set(s.items.map((i) => i.id));
        return {
          ...s,
          items: [...s.items, ...items.filter((i) => !known.has(i.id))],
          dependencies: [...s.dependencies, ...dependencies],
        };
      },
      () => supabase.rpc("restore_trash", { p_id: trashId }),
    );

  // ---------- Import ----------
  /**
   * Adds imported rows: an optional new group, any new columns, then the items in
   * batches. Saved step by step (not optimistically) so a failure part-way is reported
   * with how far it got. Returns the number of items added.
   */
  const importData = async (opts: {
    group: { id: string } | { title: string };
    columns: { id: string; type: ColumnType; title: string; settings: Column["settings"] }[];
    rows: { name: string; data: ItemData }[];
  }): Promise<{ added: number; error?: string }> => {
    if (readOnlyRef.current) return { added: 0, error: "You can view this board but not change it." };
    const now = new Date().toISOString();
    pending.current++;
    try {
      let groupId: string;
      if ("id" in opts.group) groupId = opts.group.id;
      else {
        const groups = stateRef.current.groups;
        const group: Group = {
          id: crypto.randomUUID(),
          board_id: boardId,
          title: opts.group.title.slice(0, 120) || "Imported",
          color: nextColor(groups.map((g) => g.color)),
          position: positionBetween(groups.at(-1)?.position, undefined),
          collapsed: false,
          created_at: now,
        };
        const res = await supabase.from("groups").insert(group);
        if (res.error) return { added: 0, error: res.error.message };
        setState((s) => ({ ...s, groups: [...s.groups, group].sort(byPosition) }));
        groupId = group.id;
      }

      let lastPos = stateRef.current.columns.at(-1)?.position;
      const columns: Column[] = opts.columns.map((c) => ({
        ...c,
        board_id: boardId,
        width: DEFAULT_WIDTH[c.type],
        position: (lastPos = positionBetween(lastPos, undefined)),
        created_at: now,
      }));
      if (columns.length) {
        const res = await supabase
          .from("board_columns")
          .insert(columns.map((c) => ({ ...c, settings: c.settings as JsonValue })));
        if (res.error) return { added: 0, error: res.error.message };
        setState((s) => ({ ...s, columns: [...s.columns, ...columns] }));
      }

      const existing = stateRef.current.items.filter((i) => i.group_id === groupId && !i.parent_id);
      let pos = existing.reduce((m, i) => Math.max(m, i.position), 0);
      const items: Item[] = opts.rows.map((r) => ({
        id: crypto.randomUUID(),
        board_id: boardId,
        group_id: groupId,
        parent_id: null,
        name: r.name,
        position: (pos += 1),
        data: r.data,
        created_by: null,
        created_at: now,
        updated_at: now,
      }));
      let added = 0;
      for (let i = 0; i < items.length; i += 500) {
        const batch = items.slice(i, i + 500);
        const res = await supabase.from("items").insert(batch.map(itemRow));
        if (res.error) return { added, error: res.error.message };
        added += batch.length;
        setState((s) => ({ ...s, items: [...s.items, ...batch] }));
      }
      return { added };
    } catch (e) {
      return { added: 0, error: e instanceof Error ? e.message : "network error" };
    } finally {
      pending.current--;
    }
  };

  // ---------- Dependencies ----------
  /** `itemId` can't really start until `dependsOn` is finished. */
  const addDependency = (itemId: string, dependsOn: string) => {
    const dep: Dependency = {
      board_id: boardId,
      item_id: itemId,
      depends_on: dependsOn,
      created_by: null,
      created_at: new Date().toISOString(),
    };
    return mutate(
      (s) => ({ ...s, dependencies: [...s.dependencies, dep] }),
      async () => {
        const res = await supabase
          .from("item_dependencies")
          .insert({ board_id: boardId, item_id: itemId, depends_on: dependsOn });
        if (res.error?.message.includes("dependency_loop"))
          return { error: { message: "that would make a loop of items waiting on each other" } };
        return res;
      },
    );
  };

  const removeDependency = (itemId: string, dependsOn: string) =>
    mutate(
      (s) => ({
        ...s,
        dependencies: s.dependencies.filter((d) => !(d.item_id === itemId && d.depends_on === dependsOn)),
      }),
      () => supabase.from("item_dependencies").delete().eq("item_id", itemId).eq("depends_on", dependsOn),
    );

  // ---------- Columns ----------
  const addColumn = (type: ColumnType, title: string, settings?: Column["settings"]) => {
    const cols = stateRef.current.columns;
    const column: Column = {
      id: crypto.randomUUID(),
      board_id: boardId,
      title,
      type,
      width: DEFAULT_WIDTH[type],
      position: positionBetween(cols.at(-1)?.position, undefined),
      settings: settings ?? (
        type === "status"
          ? {
              labels: [
                { id: crypto.randomUUID().slice(0, 8), text: "Working on it", color: "ochre" },
                { id: crypto.randomUUID().slice(0, 8), text: "Stuck", color: "oxblood" },
                { id: crypto.randomUUID().slice(0, 8), text: "Done", color: "sage" },
              ],
            }
          : {}),
      created_at: new Date().toISOString(),
    };
    void mutate(
      (s) => ({ ...s, columns: [...s.columns, column] }),
      () => supabase.from("board_columns").insert({ ...column, settings: column.settings as JsonValue }),
    );
    return column.id;
  };

  const updateColumn = (id: string, patch: Partial<Pick<Column, "title" | "width" | "settings">>) =>
    mutate(
      (s) => ({ ...s, columns: s.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) }),
      () =>
        supabase
          .from("board_columns")
          .update({ ...patch, settings: patch.settings as JsonValue | undefined })
          .eq("id", id),
    );

  /** Width changes while dragging the resize handle; saved once on release. */
  const resizeColumnLocally = (id: string, width: number) =>
    setState((s) => ({ ...s, columns: s.columns.map((c) => (c.id === id ? { ...c, width } : c)) }));

  const deleteColumn = async (id: string) => {
    const paths = filePaths(stateRef.current.items, id);
    const ok = await mutate(
      (s) => ({
        ...s,
        columns: s.columns.filter((c) => c.id !== id),
        items: s.items.map((i) => {
          if (!(id in i.data)) return i;
          const data = { ...i.data };
          delete data[id];
          return { ...i, data };
        }),
      }),
      () => supabase.rpc("delete_column", { p_column_id: id }),
    );
    if (ok) void removeStoredFiles(paths);
    return ok;
  };

  const moveColumn = (id: string, dir: -1 | 1) => {
    const cols = stateRef.current.columns;
    const i = cols.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= cols.length) return;
    const a = dir === -1 ? cols[j - 1]?.position : cols[j].position;
    const b = dir === -1 ? cols[j].position : cols[j + 1]?.position;
    const position = positionBetween(a, b);
    return mutate(
      (s) => ({
        ...s,
        columns: s.columns.map((c) => (c.id === id ? { ...c, position } : c)).sort(byPosition),
      }),
      () => supabase.from("board_columns").update({ position }).eq("id", id),
    );
  };

  return {
    ...state,
    readOnly,
    itemsByGroup,
    subitemsByParent,
    withSubitems,
    updateCounts,
    trackUpdate,
    viewers,
    updateBoard,
    addGroup,
    updateGroup,
    deleteGroup,
    moveGroup,
    addItem,
    addSubitem,
    renameItem,
    setValue,
    deleteItems,
    duplicateItems,
    moveItemsToGroup,
    placeItemLocally,
    persistItemPosition,
    restoreItems,
    addDependency,
    removeDependency,
    importData,
    addColumn,
    updateColumn,
    resizeColumnLocally,
    deleteColumn,
    moveColumn,
  };
}

export type BoardApi = ReturnType<typeof useBoard>;

// ---------------- Realtime ----------------

type Row = Record<string, unknown> & { id: string };

function upsert<T extends { id: string }>(list: T[], row: T, sort?: (a: T, b: T) => number) {
  const i = list.findIndex((x) => x.id === row.id);
  const next = i >= 0 ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row];
  return sort ? next.sort(sort) : next;
}

/**
 * Keeps the board in step with everyone else's edits (Supabase Realtime, which
 * applies the same RLS as normal reads) and reports who else has it open.
 * Our own writes echo back too; applying them again is harmless.
 */
function useLiveBoard(
  boardId: string,
  me: Member,
  setState: React.Dispatch<React.SetStateAction<State>>,
  setUpdateIndex: React.Dispatch<React.SetStateAction<Map<string, string>>>,
  trackUpdate: (id: string, itemId: string | null) => void,
  pending: React.RefObject<number>,
) {
  const [viewers, setViewers] = useState<Member[]>([]);

  useEffect(() => {
    const byBoard = `board_id=eq.${boardId}`;

    const setup = (channel: RealtimeChannel) => {
      const onRow =
        <K extends "items" | "groups" | "columns">(key: K, sort?: (a: Row, b: Row) => number) =>
        (payload: { new: Row }) =>
          setState((s) => ({ ...s, [key]: upsert(s[key] as unknown as Row[], payload.new, sort) }));
      const onDelete = (key: "items" | "groups" | "columns") => (payload: { old: Partial<Row> }) => {
        const id = payload.old.id;
        if (!id) return;
        setState((s) => {
          const list = s[key] as unknown as Row[];
          if (!list.some((x) => x.id === id)) return s;
          return { ...s, [key]: list.filter((x) => x.id !== id) };
        });
      };

      for (const [table, key, sort] of [
        ["items", "items", undefined],
        ["groups", "groups", byPosition],
        ["board_columns", "columns", byPosition],
      ] as const) {
        channel
          .on("postgres_changes", { event: "INSERT", schema: "public", table, filter: byBoard }, onRow(key, sort as never))
          .on("postgres_changes", { event: "UPDATE", schema: "public", table, filter: byBoard }, onRow(key, sort as never))
          // Deletes can't be filtered by column; they only carry the id, so unknown ids are ignored.
          .on("postgres_changes", { event: "DELETE", schema: "public", table }, onDelete(key));
      }

      const sameDep = (a: Pick<Dependency, "item_id" | "depends_on">, b: Partial<Dependency>) =>
        a.item_id === b.item_id && a.depends_on === b.depends_on;
      channel
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "item_dependencies", filter: byBoard }, (p) =>
          setState((s) => {
            const dep = p.new as Dependency;
            return s.dependencies.some((d) => sameDep(d, dep)) ? s : { ...s, dependencies: [...s.dependencies, dep] };
          }),
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "item_dependencies" }, (p) =>
          setState((s) => {
            const old = p.old as Partial<Dependency>;
            return s.dependencies.some((d) => sameDep(d, old))
              ? { ...s, dependencies: s.dependencies.filter((d) => !sameDep(d, old)) }
              : s;
          }),
        )
        // Trashed rows are hidden from everyone, so their own UPDATE events never arrive;
        // the trash entry says what went. (Restores arrive as ordinary UPDATEs.)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "trash", filter: byBoard }, (p) => {
          const entry = p.new as { item_ids?: string[]; group_id?: string | null };
          const gone = new Set(entry.item_ids ?? []);
          setState((s) => ({
            ...s,
            groups: entry.group_id ? s.groups.filter((g) => g.id !== entry.group_id) : s.groups,
            items: s.items.filter((i) => !gone.has(i.id) && i.group_id !== entry.group_id),
            dependencies: s.dependencies.filter((d) => !gone.has(d.item_id) && !gone.has(d.depends_on)),
          }));
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "boards", filter: `id=eq.${boardId}` }, (p) =>
          setState((s) => ({ ...s, board: { ...s.board, ...(p.new as Partial<Board>) } })),
        )
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "item_updates", filter: byBoard }, (p) =>
          trackUpdate(p.new.id as string, p.new.item_id as string),
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "item_updates" }, (p) => {
          if (p.old.id) trackUpdate(p.old.id as string, null);
        })
        .on("presence", { event: "sync" }, () => {
          const seen = new Map<string, Member>();
          for (const metas of Object.values(channel.presenceState<Member>())) {
            for (const m of metas) if (m.id !== me.id) seen.set(m.id, m);
          }
          setViewers([...seen.values()]);
        });
    };

    // Changes made while the channel was closed (the page was in the background, or the
    // connection dropped) never arrive as events, so reload once it's listening again.
    const resync = async () => {
      const supabase = createClient();
      const [board, columns, groups, items, updates, dependencies] = await Promise.all([
        supabase.from("boards").select("*").eq("id", boardId).maybeSingle(),
        supabase.from("board_columns").select("*").eq("board_id", boardId),
        supabase.from("groups").select("*").eq("board_id", boardId),
        supabase.from("items").select("*").eq("board_id", boardId).order("position"),
        supabase.from("item_updates").select("id, item_id").eq("board_id", boardId),
        supabase.from("item_dependencies").select("*").eq("board_id", boardId),
      ]);
      // An edit still saving would be overwritten by the older copy; its own events follow.
      if (pending.current > 0 || !board.data || columns.error || groups.error || items.error || dependencies.error) return;
      const liveItems = (items.data ?? []) as Item[];
      const live = new Set(liveItems.map((i) => i.id));
      setState({
        board: board.data as Board,
        columns: ([...(columns.data ?? [])] as Column[]).sort(byPosition),
        groups: [...(groups.data ?? [])].sort(byPosition),
        items: liveItems,
        dependencies: (dependencies.data ?? []).filter((d) => live.has(d.item_id) && live.has(d.depends_on)),
      });
      if (!updates.error) setUpdateIndex(new Map((updates.data ?? []).map((u) => [u.id, u.item_id])));
    };

    return openChannel(`board:${boardId}`, { config: { presence: { key: me.id } } }, setup, (channel) => {
      void channel.track({ id: me.id, full_name: me.full_name, email: me.email, avatar_color: me.avatar_color });
      void resync();
    });
  }, [boardId, me, setState, setUpdateIndex, trackUpdate, pending]);

  return viewers;
}
