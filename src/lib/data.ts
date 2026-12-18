import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type {
  Access,
  Board,
  Column,
  Dashboard,
  Dependency,
  Group,
  Item,
  Member,
  Profile,
  Role,
  TrashEntry,
  Workspace,
  WorkspaceRole,
} from "./types";
import { byPosition } from "./position";
import { colorHex } from "./colors";

export type WorkspaceWithBoards = Workspace & {
  /** Boards in the sidebar: not archived. */
  boards: Pick<Board, "id" | "name" | "position" | "private">[];
  dashboards: { id: string; name: string; position: number }[];
  /** Docs this person can open (private ones only if they're allowed). */
  docs: { id: string; title: string; icon: string | null; position: number; private: boolean }[];
  /** The signed-in person's role here. */
  role: WorkspaceRole;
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

  const [{ data: profile }, { data: workspaces }, { data: guestRows }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).single(),
    supabase
      .from("workspaces")
      .select("*, boards(id, name, position, private, archived_at), dashboards(id, name, position), docs(id, title, icon, position, private), workspace_members(user_id, role)")
      .order("created_at"),
    supabase.from("board_guests").select("created_at, boards(id, name, archived_at)").eq("user_id", userId).order("created_at"),
  ]);

  const mine = (workspaces ?? [])
    .map(({ workspace_members: members, ...w }) => ({
      ...w,
      boards: w.boards
        .filter((b) => !b.archived_at)
        .map((b) => ({ id: b.id, name: b.name, position: b.position, private: b.private }))
        .sort(byPosition),
      dashboards: [...w.dashboards].sort(byPosition),
      docs: [...w.docs].sort(byPosition),
      role: members.find((m) => m.user_id === userId)?.role,
      memberCount: members.length,
    }))
    .filter((w): w is WorkspaceWithBoards => Boolean(w.role));
  const inMine = new Set(mine.flatMap((w) => w.boards.map((b) => b.id)));

  return {
    profile: profile as Profile,
    workspaces: mine,
    /** Boards someone shared with this person as a guest (outside their own workspaces). */
    sharedBoards: (guestRows ?? [])
      .flatMap((g) => (g.boards && !g.boards.archived_at ? [{ id: g.boards.id, name: g.boards.name }] : []))
      .filter((b) => !inMine.has(b.id)),
  };
});

export type Shell = NonNullable<Awaited<ReturnType<typeof getShell>>>;
export type SharedBoard = Shell["sharedBoards"][number];

export type BoardData = {
  board: Board;
  /** Null for a guest, who can't see the workspace. */
  workspace: Pick<Workspace, "id" | "name"> | null;
  columns: Column[];
  groups: Group[];
  items: Item[];
  dependencies: Dependency[];
  /** Everyone who can open the board: the workspace's members and the board's guests. */
  members: Member[];
  /** The board's guests (also in members). */
  guestIds: string[];
  /** The signed-in person, and their role in this board's workspace ("guest" if only invited to the board). */
  me: Member;
  myRole: Role;
  /** Whether they can change the board, or only look at it. */
  access: Access;
  /** Owners, admins and the board's creator archive it, make it private, invite to it and trash it. */
  canManage: boolean;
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
  const [columns, groups, items, people, updates, dependencies] = await Promise.all([
    supabase.from("board_columns").select("*").eq("board_id", boardId).order("position"),
    supabase.from("groups").select("*").eq("board_id", boardId).order("position"),
    supabase.from("items").select("*").eq("board_id", boardId).order("position"),
    supabase.rpc("board_people", { p_board_id: boardId }),
    supabase.from("item_updates").select("id, item_id").eq("board_id", boardId),
    supabase.from("item_dependencies").select("*").eq("board_id", boardId),
  ]);

  const rows = people.data ?? [];
  const members: Member[] = rows.map(({ id, full_name, email, avatar_color }) => ({ id, full_name, email, avatar_color }));
  const me = members.find((m) => m.id === userId);
  const myRow = rows.find((m) => m.id === userId);
  const myRole = myRow?.role as Role | undefined;
  if (!me || !myRole || !myRow) return null;
  const itemsList = (items.data ?? []) as Item[];
  const live = new Set(itemsList.map((i) => i.id));

  const { workspaces, ...boardRow } = board;
  return {
    board: boardRow as Board,
    workspace: myRole === "guest" ? null : workspaces,
    columns: (columns.data ?? []) as Column[],
    groups: groups.data ?? [],
    items: itemsList,
    // Links to trashed items wait in the trash with them.
    dependencies: (dependencies.data ?? []).filter((d) => live.has(d.item_id) && live.has(d.depends_on)),
    members,
    guestIds: rows.filter((r) => r.role === "guest").map((r) => r.id),
    me,
    myRole,
    access: myRow.access === "edit" ? "edit" : "view",
    canManage:
      myRole === "owner" || myRole === "admin" || (myRole !== "viewer" && myRole !== "guest" && board.created_by === userId),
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
    ids.length
      ? supabase.from("items").select("*").in("board_id", ids).is("parent_id", null).order("position")
      : { data: [] },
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

export type DocData = {
  doc: { id: string; title: string; icon: string | null; private: boolean; createdBy: string | null; updatedAt: string };
  workspace: Pick<Workspace, "id" | "name">;
  /** Viewers read; everyone else in the workspace edits. */
  canEdit: boolean;
  /** The creator, owners and admins can make it private. */
  canSetPrivate: boolean;
  me: { id: string; name: string; color: string };
  /** Workspace members, for @mentions. */
  members: (Member & { role: WorkspaceRole })[];
  /** The workspace's boards this person can open, for board embeds and "Create items". */
  boards: { id: string; name: string }[];
};

/** A doc's details (its content is loaded in the browser, through load_doc). */
export async function getDoc(docId: string): Promise<DocData | null> {
  const shell = await getShell();
  if (!shell) return null;
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("docs")
    .select("id, title, icon, private, created_by, updated_at, workspace_id")
    .eq("id", docId)
    .maybeSingle();
  if (!doc) return null;
  const ws = shell.workspaces.find((w) => w.id === doc.workspace_id);
  if (!ws) return null;
  const me = shell.profile;
  const { data: memberRows } = await supabase.from("workspace_members").select("user_id, role").eq("workspace_id", ws.id);
  const roleOf = new Map((memberRows ?? []).map((m) => [m.user_id, m.role]));
  const { data: profiles } = roleOf.size
    ? await supabase.from("profiles").select("id, full_name, email, avatar_color").in("id", [...roleOf.keys()])
    : { data: [] };
  return {
    doc: {
      id: doc.id,
      title: doc.title,
      icon: doc.icon,
      private: doc.private,
      createdBy: doc.created_by,
      updatedAt: doc.updated_at,
    },
    workspace: { id: ws.id, name: ws.name },
    canEdit: ws.role !== "viewer",
    canSetPrivate: ws.role !== "viewer" && (doc.created_by === me.id || ws.role === "owner" || ws.role === "admin"),
    me: { id: me.id, name: me.full_name || me.email || "Someone", color: colorHex(me.avatar_color) },
    members: (profiles ?? []).map((p) => ({ ...p, role: roleOf.get(p.id) as WorkspaceRole })),
    boards: ws.boards.map((b) => ({ id: b.id, name: b.name })),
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

export type TrashRow = TrashEntry & {
  /** Whole days until it's deleted for good. */
  daysLeft: number;
  boardName: string;
  workspaceName: string;
  deletedByName: string | null;
};

/** What the signed-in person can see in the trash, newest first, and their archived boards. */
export async function getTrash(): Promise<{ trash: TrashRow[]; archived: ArchivedBoard[] }> {
  const supabase = await createClient();
  const [{ data: trash }, { data: archived }] = await Promise.all([
    supabase
      .from("trash")
      .select("*, workspaces(name)")
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("boards")
      .select("id, name, archived_at, created_by, workspace_id, workspaces(name)")
      .not("archived_at", "is", null)
      .order("archived_at", { ascending: false }),
  ]);
  // Boards of item and group entries are still readable; trashed boards are not, so use the entry's name.
  const boardIds = [
    ...new Set((trash ?? []).flatMap((t) => (t.kind !== "board" && t.board_id ? [t.board_id] : []))),
  ];
  const deleterIds = [...new Set((trash ?? []).flatMap((t) => (t.deleted_by ? [t.deleted_by] : [])))];
  const [{ data: boards }, { data: people }] = await Promise.all([
    boardIds.length ? supabase.from("boards").select("id, name").in("id", boardIds) : { data: [] },
    deleterIds.length ? supabase.from("profiles").select("id, full_name, email").in("id", deleterIds) : { data: [] },
  ]);
  const boardName = new Map((boards ?? []).map((b) => [b.id, b.name]));
  const personName = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const now = Date.now();
  return {
    trash: (trash ?? []).map(({ workspaces, ...t }) => ({
      ...(t as TrashEntry),
      daysLeft: Math.max(0, 30 - Math.floor((now - new Date(t.deleted_at).getTime()) / 86_400_000)),
      boardName: t.kind === "board" ? t.name : t.board_id ? (boardName.get(t.board_id) ?? "") : "",
      workspaceName: workspaces?.name ?? "",
      deletedByName: (t.deleted_by && personName.get(t.deleted_by)) || null,
    })),
    archived: (archived ?? []).map((b) => ({
      id: b.id,
      name: b.name,
      archivedAt: b.archived_at!,
      workspaceId: b.workspace_id,
      workspaceName: b.workspaces?.name ?? "",
      createdBy: b.created_by,
    })),
  };
}

export type ArchivedBoard = {
  id: string;
  name: string;
  archivedAt: string;
  workspaceId: string;
  workspaceName: string;
  createdBy: string | null;
};
