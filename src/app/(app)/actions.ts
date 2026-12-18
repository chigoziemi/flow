"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { TEMPLATES } from "@/lib/templates";
import { planMessage } from "@/lib/plans";
import { removeBoardFiles } from "@/lib/board-files";

export async function createBoard(workspaceId: string, name: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_board", {
    p_workspace_id: workspaceId,
    p_name: name.trim() || "New board",
  });
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  redirect(`/boards/${data}`);
}

export async function createWorkspace(name: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .insert({ name: name.trim() || "New workspace" })
    .select("id")
    .single();
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  return { id: data.id };
}

export async function renameWorkspace(id: string, name: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("workspaces").update({ name: name.trim() }).eq("id", id);
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
}

export async function deleteWorkspace(id: string) {
  const supabase = await createClient();
  // Only owners may delete a workspace; check before touching its files.
  const { data: claims } = await supabase.auth.getClaims();
  const { data: me } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", id)
    .eq("user_id", claims?.claims?.sub ?? "")
    .maybeSingle();
  if (me?.role !== "owner") return { error: "Only the workspace owner can delete it." };
  // Trashed boards are hidden from the owner's own session, so list files with the service key when there is one.
  const admin = createAdminClient();
  const { data: boards } = await (admin ?? supabase).from("boards").select("id").eq("workspace_id", id);
  for (const b of boards ?? []) await removeBoardFiles(admin ?? supabase, b.id);
  const { error } = await supabase.from("workspaces").delete().eq("id", id);
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  redirect("/home");
}

/** Turns the database's short error codes into sentences. */
function explain(message: string) {
  if (message === "not_allowed") return "You don't have permission to do that.";
  if (message === "not_found") return "It's already gone.";
  if (message === "last_group") return "A board needs at least one group.";
  return message;
}

/** Moves a board to the trash (owners, admins and its creator); it can be restored for 30 days. */
export async function deleteBoard(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("trash_board", { p_board: id });
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  redirect("/home");
}

export async function setBoardArchived(id: string, archived: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_board_archived", { p_board: id, p_archived: archived });
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  return {};
}

export async function setBoardPrivate(id: string, isPrivate: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_board_private", { p_board: id, p_private: isPrivate });
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  return {};
}

/** Puts a trash entry back. Returns the board it belongs to (null for a doc). */
export async function restoreTrash(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("restore_trash", { p_id: id });
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  return { boardId: data };
}

/** Removes storage objects named by purge_trash: board files as "<path>", doc files as "doc-files:<path>". */
async function removeTrashFiles(storageOf: (bucket: string) => { remove: (paths: string[]) => Promise<unknown> }, paths: string[]) {
  const docs = paths.filter((p) => p.startsWith("doc-files:")).map((p) => p.slice("doc-files:".length));
  const boards = paths.filter((p) => !p.startsWith("doc-files:"));
  for (const [bucket, files] of [["board-files", boards], ["doc-files", docs]] as const) {
    const storage = storageOf(bucket);
    for (let i = 0; i < files.length; i += 1000) await storage.remove(files.slice(i, i + 1000));
  }
}

/** Deletes a trash entry for good, with its uploaded files. */
export async function purgeTrash(id: string) {
  const supabase = await createClient();
  const { data: paths, error } = await supabase.rpc("purge_trash", { p_id: id });
  if (error) return { error: explain(error.message) };
  // The rows are gone, so the person's own session may no longer reach the files.
  const client = createAdminClient() ?? supabase;
  await removeTrashFiles((bucket) => client.storage.from(bucket), paths ?? []);
  revalidatePath("/", "layout");
  return {};
}

/** Copies a board's columns, groups, views and automations, and optionally its items (not their files). */
export async function duplicateBoard(id: string, withItems: boolean) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("duplicate_board", { p_board_id: id, p_with_items: withItems });
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  redirect(`/boards/${data}`);
}

/** New dashboards start with a useful set of widgets built from the workspace's boards. */
export async function createDashboard(workspaceId: string, name: string) {
  const supabase = await createClient();
  const { data: boards } = await supabase.from("boards").select("id").eq("workspace_id", workspaceId);
  const ids = (boards ?? []).map((b) => b.id);
  const { data: columns } = ids.length
    ? await supabase.from("board_columns").select("id, board_id, type, position").in("board_id", ids).order("position")
    : { data: [] };
  const firstOf = (types: string[]) => {
    const map: Record<string, string> = {};
    for (const c of columns ?? []) if (types.includes(c.type) && !map[c.board_id]) map[c.board_id] = c.id;
    return map;
  };
  const status = firstOf(["status"]);
  const dates = firstOf(["date", "timeline"]);
  const people = firstOf(["person"]);
  const widget = (w: Record<string, unknown>) => ({ id: crypto.randomUUID(), boards: ids, columns: {}, width: 1, ...w });
  const widgets = [
    widget({ type: "number", title: "All items", agg: "count" }),
    ...(Object.keys(status).length ? [widget({ type: "battery", title: "Overall progress", columns: status })] : []),
    ...(Object.keys(status).length ? [widget({ type: "chart", title: "Items by status", columns: status })] : []),
    ...(Object.keys(people).length ? [widget({ type: "chart", title: "Workload", columns: people })] : []),
    ...(Object.keys(dates).length ? [widget({ type: "deadlines", title: "Overdue and due soon", columns: dates, width: 2 })] : []),
  ];

  const { data: last } = await supabase
    .from("dashboards")
    .select("position")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("dashboards")
    .insert({ workspace_id: workspaceId, name: name.trim().slice(0, 120) || "Dashboard", widgets, position: (last?.position ?? 0) + 1 })
    .select("id")
    .single();
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  redirect(`/dashboards/${data.id}`);
}

export async function renameDashboard(id: string, name: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("dashboards").update({ name: name.trim().slice(0, 120) }).eq("id", id);
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
}

export async function deleteDashboard(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("dashboards").delete().eq("id", id);
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  redirect("/home");
}

/** Creates an empty doc at the end of the workspace's list and opens it. */
export async function createDoc(workspaceId: string) {
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("docs")
    .select("position")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("docs")
    .insert({ workspace_id: workspaceId, position: (last?.position ?? 0) + 1 })
    .select("id")
    .single();
  if (error) return { error: planMessage(error.message) };
  revalidatePath("/", "layout");
  redirect(`/docs/${data.id}`);
}

export async function renameDoc(id: string, title: string, icon?: string | null) {
  const supabase = await createClient();
  const patch: { title: string; icon?: string | null } = { title: title.trim().slice(0, 200) };
  if (icon !== undefined) patch.icon = icon;
  const { error } = await supabase.from("docs").update(patch).eq("id", id);
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  return {};
}

export async function setDocPrivate(id: string, isPrivate: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_doc_private", { p_doc: id, p_private: isPrivate });
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  return {};
}

/** Moves a doc to the trash; it can be restored for 30 days. */
export async function deleteDoc(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("trash_doc", { p_doc: id });
  if (error) return { error: explain(error.message) };
  revalidatePath("/", "layout");
  redirect("/home");
}

/** Creates a board from one of the templates in src/lib/templates.ts. */
export async function createBoardFromTemplate(workspaceId: string, name: string, templateId: string) {
  const template = TEMPLATES.find((t) => t.id === templateId);
  if (!template) return { error: "Unknown template" };
  if (template.id === "starter") return createBoard(workspaceId, name);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub;
  if (!me) return { error: "Please sign in again." };

  const today = new Date();
  const day = (offset: string) => {
    const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + Number(offset)));
    return d.toISOString().slice(0, 10);
  };
  const types = new Map(template.columns.map((c) => [c.key, c.type]));
  const resolve = (key: string, v: unknown): unknown => {
    const type = types.get(key);
    if (type === "date" && typeof v === "string") return day(v);
    if (type === "timeline" && v && typeof v === "object" && "from" in v && "to" in v)
      return { from: day(String(v.from)), to: day(String(v.to)) };
    if (type === "person" && Array.isArray(v)) return v.map((x) => (x === "$me" ? me : x));
    return v;
  };
  const spec = {
    item_label: template.item_label,
    columns: template.columns,
    groups: template.groups,
    items: template.items.map((i) => ({
      ...i,
      data: Object.fromEntries(Object.entries(i.data ?? {}).map(([k, v]) => [k, resolve(k, v)])),
    })),
    views: template.views ?? {},
  };

  const { data: boardId, error } = await supabase.rpc("create_board_from_spec", {
    p_workspace_id: workspaceId,
    p_name: name.trim() || template.name,
    p_spec: spec as unknown as Json,
  });
  if (error) return { error: planMessage(error.message) };

  if (template.automations?.length) {
    const [{ data: cols }, { data: groups }] = await Promise.all([
      supabase.from("board_columns").select("id, title").eq("board_id", boardId),
      supabase.from("groups").select("id, position").eq("board_id", boardId).order("position"),
    ]);
    const colId = (key: string) => {
      const title = template.columns.find((c) => c.key === key)?.title;
      return cols?.find((c) => c.title === title)?.id;
    };
    const rows = template.automations.map((a) => {
      const trigger = a.trigger.type === "item_created" ? a.trigger : { ...a.trigger, column: colId(a.trigger.column) };
      const action =
        a.action.type === "move_group"
          ? { type: "move_group", group: groups?.[a.action.group]?.id }
          : a.action.type === "assign"
            ? { type: "assign", column: colId(a.action.column), person: me }
            : { ...a.action, column: colId(a.action.column) };
      return { board_id: boardId, trigger: trigger as unknown as NonNullable<Json>, action: action as unknown as NonNullable<Json> };
    });
    await supabase.from("automations").insert(rows);
  }

  revalidatePath("/", "layout");
  redirect(`/boards/${boardId}`);
}
