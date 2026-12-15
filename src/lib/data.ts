import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type { Board, Column, Dashboard, Group, Item, Member, Profile, Role, Workspace } from "./types";
import { byPosition } from "./position";

export type WorkspaceWithBoards = Workspace & {
  boards: Pick<Board, "id" | "name" | "position">[];
  dashboards: { id: string; name: string; position: number }[];
  /** The signed-in person's role here. */
  role: Role;
  memberCount: number;
};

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
      .select("*, boards(id, name, position), dashboards(id, name, position), workspace_members(user_id, role)")
      .order("created_at"),
  ]);

  return {
    profile: profile as Profile,
    workspaces: (workspaces ?? [])
      .map(({ workspace_members: members, ...w }) => ({
        ...w,
        boards: [...w.boards].sort(byPosition),
        dashboards: [...w.dashboards].sort(byPosition),
        role: members.find((m) => m.user_id === userId)?.role,
        memberCount: members.length,
      }))
      .filter((w): w is WorkspaceWithBoards => Boolean(w.role)),
  };
});

export type BoardData = {
  board: Board;
  workspace: Pick<Workspace, "id" | "name">;
  columns: Column[];
  groups: Group[];
  items: Item[];
  members: Member[];
  /** The signed-in person, and their role in this board's workspace. */
  me: Member;
  myRole: Role;
  /** Every update on the board as [update id, item id], for the row counters. */
  updateIndex: [string, string][];
};

export async function getBoard(boardId: string): Promise<BoardData | null> {
  const supabase = await createClient();
  const { data: board } = await supabase
    .from("boards")
    .select("*, workspaces(id, name)")
    .eq("id", boardId)
    .maybeSingle();
  if (!board) return null;

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  const [columns, groups, items, memberRows, updates] = await Promise.all([
    supabase.from("board_columns").select("*").eq("board_id", boardId).order("position"),
    supabase.from("groups").select("*").eq("board_id", boardId).order("position"),
    supabase.from("items").select("*").eq("board_id", boardId).order("position"),
    supabase.from("workspace_members").select("user_id, role").eq("workspace_id", board.workspace_id),
    supabase.from("item_updates").select("id, item_id").eq("board_id", boardId),
  ]);

  const memberIds = (memberRows.data ?? []).map((m) => m.user_id);
  const { data: members } = memberIds.length
    ? await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_color")
        .in("id", memberIds)
    : { data: [] };

  const me = (members ?? []).find((m) => m.id === userId);
  const myRole = memberRows.data?.find((m) => m.user_id === userId)?.role;
  if (!me || !myRole) return null;

  const { workspaces, ...boardRow } = board;
  return {
    board: boardRow as Board,
    workspace: workspaces,
    columns: (columns.data ?? []) as Column[],
    groups: groups.data ?? [],
    items: (items.data ?? []) as Item[],
    members: members ?? [],
    me,
    myRole,
    updateIndex: (updates.data ?? []).map((u) => [u.id, u.item_id] as [string, string]),
  };
}

export type DashboardData = {
  dashboard: Dashboard;
  workspace: Pick<Workspace, "id" | "name">;
  boards: { board: Pick<Board, "id" | "name" | "item_label">; columns: Column[]; groups: Group[]; items: Item[] }[];
  members: Member[];
};

/** A dashboard plus every board of its workspace (widgets pick which ones to read). */
export async function getDashboard(dashboardId: string): Promise<DashboardData | null> {
  const supabase = await createClient();
  const { data: dashboard } = await supabase
    .from("dashboards")
    .select("*, workspaces(id, name)")
    .eq("id", dashboardId)
    .maybeSingle();
  if (!dashboard) return null;

  const wsId = dashboard.workspace_id;
  const { data: boards } = await supabase
    .from("boards")
    .select("id, name, item_label, position")
    .eq("workspace_id", wsId)
    .order("position");
  const ids = (boards ?? []).map((b) => b.id);
  const [columns, groups, items, memberRows] = await Promise.all([
    ids.length ? supabase.from("board_columns").select("*").in("board_id", ids).order("position") : { data: [] },
    ids.length ? supabase.from("groups").select("*").in("board_id", ids).order("position") : { data: [] },
    ids.length ? supabase.from("items").select("*").in("board_id", ids).order("position") : { data: [] },
    supabase.from("workspace_members").select("user_id").eq("workspace_id", wsId),
  ]);
  const memberIds = (memberRows.data ?? []).map((m) => m.user_id);
  const { data: members } = memberIds.length
    ? await supabase.from("profiles").select("id, full_name, email, avatar_color").in("id", memberIds)
    : { data: [] };

  const { workspaces, ...row } = dashboard;
  return {
    dashboard: row as Dashboard,
    workspace: workspaces,
    boards: (boards ?? []).map((b) => ({
      board: b,
      columns: ((columns.data ?? []) as Column[]).filter((c) => c.board_id === b.id),
      groups: (groups.data ?? []).filter((g) => g.board_id === b.id),
      items: ((items.data ?? []) as Item[]).filter((i) => i.board_id === b.id),
    })),
    members: members ?? [],
  };
}

export type MyWorkData = {
  items: Item[];
  boards: { id: string; name: string; workspaceName: string }[];
  columns: Column[];
  groups: Group[];
};

/** Items the signed-in person is assigned to, with what's needed to show their status and dates. */
export async function getMyWork(): Promise<MyWorkData> {
  const supabase = await createClient();
  const { data: items } = await supabase.rpc("my_work");
  const boardIds = [...new Set((items ?? []).map((i) => i.board_id))];
  if (boardIds.length === 0) return { items: [], boards: [], columns: [], groups: [] };
  const [boards, columns, groups] = await Promise.all([
    supabase.from("boards").select("id, name, workspaces(name)").in("id", boardIds),
    supabase
      .from("board_columns")
      .select("*")
      .in("board_id", boardIds)
      .in("type", ["status", "date", "timeline"])
      .order("position"),
    supabase.from("groups").select("*").in("board_id", boardIds),
  ]);
  return {
    items: (items ?? []) as Item[],
    boards: (boards.data ?? []).map((b) => ({ id: b.id, name: b.name, workspaceName: b.workspaces?.name ?? "" })),
    columns: (columns.data ?? []) as Column[],
    groups: groups.data ?? [],
  };
}
