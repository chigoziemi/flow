"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  const { error } = await supabase.from("workspaces").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/home");
}

export async function deleteBoard(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("boards").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/home");
}
