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
