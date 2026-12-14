"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export type InviteResult = { email: string; status: "invited" | "added" | "already" | "error"; message?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The signed-in person's id and role in a workspace, checked with their own (RLS) session. */
async function myRole(workspaceId: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;
  const { data } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  return data ? { userId, role: data.role } : null;
}

/**
 * Adds people to a workspace. New people get the "Invite user" email and set a
 * password from it; people who already have an account are added straight away
 * and see a notification in Flow.
 */
export async function inviteMembers(
  workspaceId: string,
  rawEmails: string,
  role: Exclude<Role, "owner">,
): Promise<{ error: string } | { results: InviteResult[] }> {
  const me = await myRole(workspaceId);
  if (!me || me.role === "member") return { error: "Only workspace owners and admins can invite people." };
  if (role !== "member" && role !== "admin") return { error: "Choose a role." };

  const emails = [...new Set(rawEmails.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (emails.length === 0) return { error: "Enter at least one email address." };
  if (emails.length > 20) return { error: "Invite up to 20 people at a time." };
  const bad = emails.filter((e) => !EMAIL.test(e));
  if (bad.length) return { error: `${bad.join(", ")} ${bad.length === 1 ? "isn't" : "aren't"} a valid email address.` };

  const admin = createAdminClient();
  if (!admin) return { error: "Invites aren't set up on this server yet: SUPABASE_SECRET_KEY is missing." };

  const results: InviteResult[] = [];
  for (const email of emails) {
    const found = await admin.rpc("find_user_id_by_email", { p_email: email });
    if (found.error) {
      results.push({ email, status: "error", message: found.error.message });
      continue;
    }
    let userId = found.data;
    let status: InviteResult["status"] = "added";

    if (!userId) {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { invited_to: workspaceId },
      });
      if (error || !data.user) {
        results.push({ email, status: "error", message: error?.message ?? "Couldn't send the invite." });
        continue;
      }
      userId = data.user.id;
      status = "invited";
    }

    const { data: existing } = await admin
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing) {
      results.push({ email, status: "already" });
      continue;
    }

    const added = await admin.from("workspace_members").insert({ workspace_id: workspaceId, user_id: userId, role });
    if (added.error) {
      results.push({ email, status: "error", message: added.error.message });
      continue;
    }
    await admin.from("notifications").insert({
      user_id: userId,
      actor_id: me.userId,
      kind: "invited",
      workspace_id: workspaceId,
    });
    results.push({ email, status });
  }

  revalidatePath("/", "layout");
  return { results };
}

export async function removeMember(workspaceId: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can't remove this person." };
  revalidatePath("/", "layout");
  return {};
}
