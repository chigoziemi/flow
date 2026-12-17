import { isIsoDate } from "./dates";
import { supabase } from "./supabase";
import type { Column, Item, Json, Profile } from "./types";

export type HomeBoard = { id: string; name: string; private: boolean };
export type HomeWorkspace = { id: string; name: string; color: string; boards: HomeBoard[] };
export type HomeData = { firstName: string | null; workspaces: HomeWorkspace[]; shared: HomeBoard[] };

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

/** The signed-in person's workspaces and their boards, plus boards shared with them, as on the web's Home. */
export async function loadHome(userId: string): Promise<HomeData> {
  const [profile, workspaces, guestRows] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    supabase
      .from("workspaces")
      .select("id, name, color, boards(id, name, position, private, archived_at), workspace_members(user_id)")
      .order("created_at"),
    supabase.from("board_guests").select("created_at, boards(id, name, archived_at)").eq("user_id", userId).order("created_at"),
  ]);
  if (workspaces.error) throw new Error(workspaces.error.message);

  type WsRow = {
    id: string;
    name: string;
    color: string;
    boards: { id: string; name: string; position: number; private: boolean; archived_at: string | null }[];
    workspace_members: { user_id: string }[];
  };
  const mine = ((workspaces.data ?? []) as unknown as WsRow[])
    .filter((w) => w.workspace_members.some((m) => m.user_id === userId))
    .map((w) => ({
      id: w.id,
      name: w.name,
      color: w.color,
      boards: w.boards
        .filter((b) => !b.archived_at)
        .sort(byPosition)
        .map((b) => ({ id: b.id, name: b.name, private: b.private })),
    }));
  const inMine = new Set(mine.flatMap((w) => w.boards.map((b) => b.id)));

  type GuestRow = { boards: { id: string; name: string; archived_at: string | null } | null };
  const shared = ((guestRows.data ?? []) as unknown as GuestRow[])
    .flatMap((g) => (g.boards && !g.boards.archived_at ? [{ id: g.boards.id, name: g.boards.name, private: false }] : []))
    .filter((b) => !inMine.has(b.id));

  const fullName = (profile.data as { full_name: string | null } | null)?.full_name;
  return { firstName: fullName?.split(" ")[0] || null, workspaces: mine, shared };
}

export type Group = { id: string; title: string; color: string; position: number; collapsed: boolean };
export type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_color">;

export type BoardData = {
  board: { id: string; name: string; description: string | null };
  workspaceName: string | null;
  groups: Group[];
  /** Top-level items, in board order. Subitems are only counted. */
  items: (Item & { position: number })[];
  subitemCount: Map<string, number>;
  people: Person[];
  canEdit: boolean;
  /** The first column of each kind the list shows. */
  status?: Column;
  person?: Column;
  date?: Column;
};

export async function loadBoard(boardId: string, userId: string): Promise<BoardData | null> {
  const board = await supabase
    .from("boards")
    .select("id, name, description, workspaces(name)")
    .eq("id", boardId)
    .maybeSingle();
  if (board.error) throw new Error(board.error.message);
  if (!board.data) return null;

  const [columns, groups, items, people] = await Promise.all([
    supabase.from("board_columns").select("id, board_id, title, type, position, settings").eq("board_id", boardId).order("position"),
    supabase.from("groups").select("id, title, color, position, collapsed").eq("board_id", boardId).order("position"),
    supabase.from("items").select("id, board_id, group_id, parent_id, name, data, position, updated_at").eq("board_id", boardId),
    supabase.rpc("board_people", { p_board_id: boardId }),
  ]);
  for (const r of [columns, groups, items, people]) if (r.error) throw new Error(r.error.message);

  type PersonRow = Person & { access: string | null; role: string };
  const peopleRows = (people.data ?? []) as PersonRow[];
  const me = peopleRows.find((p) => p.id === userId);
  if (!me) return null;

  const cols = (columns.data ?? []) as Column[];
  type ItemRow = Item & { parent_id: string | null; position: number };
  const all = (items.data ?? []) as ItemRow[];
  const subitemCount = new Map<string, number>();
  for (const it of all) if (it.parent_id) subitemCount.set(it.parent_id, (subitemCount.get(it.parent_id) ?? 0) + 1);

  const ws = board.data.workspaces as unknown as { name: string } | { name: string }[] | null;
  return {
    board: { id: board.data.id, name: board.data.name, description: board.data.description },
    // Guests can't see the workspace.
    workspaceName: me.role === "guest" ? null : Array.isArray(ws) ? (ws[0]?.name ?? null) : (ws?.name ?? null),
    groups: (groups.data ?? []) as Group[],
    items: all.filter((i) => !i.parent_id).sort(byPosition),
    subitemCount,
    people: peopleRows.map(({ id, full_name, email, avatar_color }) => ({ id, full_name, email, avatar_color })),
    canEdit: me.access === "edit",
    status: cols.find((c) => c.type === "status"),
    person: cols.find((c) => c.type === "person"),
    date: cols.find((c) => c.type === "date") ?? cols.find((c) => c.type === "timeline"),
  };
}

export function personIds(v: Json | undefined): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** A Date column's day, or a Timeline column's range. */
export function dateValue(column: Column, v: Json | undefined): { from?: string; to: string } | null {
  if (column.type === "timeline") {
    const r = v && typeof v === "object" && !Array.isArray(v) ? (v as { from?: unknown; to?: unknown }) : null;
    return r && isIsoDate(r.to) ? { from: isIsoDate(r.from) ? r.from : undefined, to: r.to } : null;
  }
  return isIsoDate(v) ? { to: v } : null;
}

/** Empty values are stored as no value at all, as on the web. */
export function normalise(value: Json): Json {
  return value === "" || (Array.isArray(value) && value.length === 0) ? null : value;
}

/**
 * Saves one cell. Resolves to an error message, or null once it's stored.
 * Without edit access the update quietly changes nothing, so it checks what was stored.
 */
export async function saveValue(itemId: string, columnId: string, value: Json): Promise<string | null> {
  const v = normalise(value);
  const { error } = await supabase.rpc("set_item_value", { p_item_id: itemId, p_column_id: columnId, p_value: v });
  if (error) return `Couldn't save: ${error.message}`;
  const { data } = await supabase.from("items").select("data").eq("id", itemId).maybeSingle();
  const stored = (data?.data as Item["data"] | undefined)?.[columnId] ?? null;
  if (JSON.stringify(stored) !== JSON.stringify(v)) return "You can only view this board, so nothing was changed.";
  return null;
}
