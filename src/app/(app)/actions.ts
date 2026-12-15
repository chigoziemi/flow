"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Deletes a board's uploaded files (<board>/<item>/<file>). Rows cascade in the
 * database, but storage objects have to be removed through the Storage API.
 */
async function removeBoardFiles(supabase: Supabase, boardId: string) {
  const bucket = supabase.storage.from("board-files");
  const { data: folders } = await bucket.list(boardId, { limit: 1000 });
  for (const folder of folders ?? []) {
    const prefix = `${boardId}/${folder.name}`;
    const { data: files } = await bucket.list(prefix, { limit: 1000 });
    const paths = (files ?? []).filter((f) => f.id).map((f) => `${prefix}/${f.name}`);
    if (paths.length) await bucket.remove(paths);
  }
}

export async function createBoard(workspaceId: string, name: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_board", {
    p_workspace_id: workspaceId,
    p_name: name.trim() || "New board",
  });
  if (error) return { error: error.message };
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
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { id: data.id };
}

export async function renameWorkspace(id: string, name: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("workspaces").update({ name: name.trim() }).eq("id", id);
  if (error) return { error: error.message };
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
  const { data: boards } = await supabase.from("boards").select("id").eq("workspace_id", id);
  for (const b of boards ?? []) await removeBoardFiles(supabase, b.id);
  const { error } = await supabase.from("workspaces").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/home");
}

export async function deleteBoard(id: string) {
  const supabase = await createClient();
  await removeBoardFiles(supabase, id);
  const { error } = await supabase.from("boards").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/home");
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
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect(`/dashboards/${data.id}`);
}

export async function renameDashboard(id: string, name: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("dashboards").update({ name: name.trim().slice(0, 120) }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
}

export async function deleteDashboard(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("dashboards").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/home");
}
