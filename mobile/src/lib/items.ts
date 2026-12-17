import type { Group, Person } from "./boards";
import { supabase } from "./supabase";
import type { Column, Item } from "./types";

export type ItemDetail = {
  item: Item & { parent_id: string | null };
  board: { id: string; name: string };
  group: Pick<Group, "title" | "color"> | null;
  parentName: string | null;
  columns: Column[];
  people: Person[];
  me: Person;
  canEdit: boolean;
  /** Owners and admins can delete anyone's update. */
  canModerate: boolean;
};

export type Update = {
  id: string;
  item_id: string;
  board_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  author: Person | null;
};

export const UPDATE_SELECT = "id, item_id, board_id, author_id, body, created_at, edited_at, author:profiles(id, full_name, email, avatar_color)";

/** An item with everything its screen needs. Null if it's gone or out of reach. */
export async function loadItem(itemId: string, userId: string): Promise<ItemDetail | null> {
  const item = await supabase
    .from("items")
    .select("id, board_id, group_id, parent_id, name, data, updated_at, boards(id, name), groups(title, color)")
    .eq("id", itemId)
    .maybeSingle();
  if (item.error) throw new Error(item.error.message);
  if (!item.data) return null;
  const row = item.data as unknown as Item & {
    parent_id: string | null;
    boards: { id: string; name: string } | null;
    groups: { title: string; color: string } | null;
  };
  if (!row.boards) return null;

  const [columns, people, parent] = await Promise.all([
    supabase.from("board_columns").select("id, board_id, title, type, position, settings").eq("board_id", row.board_id).order("position"),
    supabase.rpc("board_people", { p_board_id: row.board_id }),
    row.parent_id ? supabase.from("items").select("name").eq("id", row.parent_id).maybeSingle() : Promise.resolve(null),
  ]);
  if (columns.error) throw new Error(columns.error.message);
  if (people.error) throw new Error(people.error.message);

  type PersonRow = Person & { access: string | null; role: string };
  const rows = (people.data ?? []) as PersonRow[];
  const mine = rows.find((p) => p.id === userId);
  if (!mine) return null;
  const strip = ({ id, full_name, email, avatar_color }: PersonRow): Person => ({ id, full_name, email, avatar_color });

  const { boards, groups, ...rest } = row;
  return {
    item: rest,
    board: boards,
    group: groups,
    parentName: (parent?.data as { name: string } | null | undefined)?.name ?? null,
    columns: (columns.data ?? []) as Column[],
    people: rows.map(strip),
    me: strip(mine),
    canEdit: mine.access === "edit",
    canModerate: mine.role === "owner" || mine.role === "admin",
  };
}

export async function loadUpdates(itemId: string): Promise<Update[]> {
  const { data, error } = await supabase
    .from("item_updates")
    .select(UPDATE_SELECT)
    .eq("item_id", itemId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data as unknown as Update[] | null) ?? [];
}

export async function loadUpdate(id: string): Promise<Update | null> {
  const { data } = await supabase.from("item_updates").select(UPDATE_SELECT).eq("id", id).maybeSingle();
  return (data as unknown as Update | null) ?? null;
}
