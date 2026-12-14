import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type { Board, Column, Group, Item, Member, Profile, Workspace } from "./types";
import { byPosition } from "./position";

export type WorkspaceWithBoards = Workspace & { boards: Pick<Board, "id" | "name" | "position">[] };

/** Everything the app shell needs. Cached per request so layout and pages share one fetch. */
export const getShell = cache(async () => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;

  // New accounts get a workspace and a starter board on first visit.
  await supabase.rpc("ensure_default_workspace");

  const [{ data: profile }, { data: workspaces }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).single(),
    supabase
      .from("workspaces")
      .select("*, boards(id, name, position)")
      .order("created_at"),
  ]);

  return {
    profile: profile as Profile,
    workspaces: (workspaces ?? []).map((w) => ({
      ...w,
      boards: [...w.boards].sort(byPosition),
    })) as WorkspaceWithBoards[],
  };
});

export type BoardData = {
  board: Board;
  workspace: Pick<Workspace, "id" | "name">;
  columns: Column[];
  groups: Group[];
  items: Item[];
  members: Member[];
};

export async function getBoard(boardId: string): Promise<BoardData | null> {
  const supabase = await createClient();
  const { data: board } = await supabase
    .from("boards")
    .select("*, workspaces(id, name)")
    .eq("id", boardId)
    .maybeSingle();
  if (!board) return null;

  const [columns, groups, items, memberRows] = await Promise.all([
    supabase.from("board_columns").select("*").eq("board_id", boardId).order("position"),
    supabase.from("groups").select("*").eq("board_id", boardId).order("position"),
    supabase.from("items").select("*").eq("board_id", boardId).order("position"),
    supabase.from("workspace_members").select("user_id").eq("workspace_id", board.workspace_id),
  ]);

  const memberIds = (memberRows.data ?? []).map((m) => m.user_id);
  const { data: members } = memberIds.length
    ? await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_color")
        .in("id", memberIds)
    : { data: [] };

  const { workspaces, ...boardRow } = board;
  return {
    board: boardRow,
    workspace: workspaces,
    columns: (columns.data ?? []) as Column[],
    groups: groups.data ?? [],
    items: (items.data ?? []) as Item[],
    members: members ?? [],
  };
}
