"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { FREE_LIMITS, planMessage } from "@/lib/plans";
import { syncSeats } from "@/lib/stripe";

/** Paid seats follow the member count; a Stripe hiccup never blocks the change itself. */
async function updateSeats(workspaceId: string) {
  try {
    await syncSeats(workspaceId);
  } catch (e) {
    console.error("Couldn't update paid seats", e);
  }
}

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
/** Splits and checks a list of addresses typed into the invite box. */
function parseEmails(raw: string): { error: string } | { emails: string[] } {
  const emails = [...new Set(raw.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (emails.length === 0) return { error: "Enter at least one email address." };
  if (emails.length > 20) return { error: "Invite up to 20 people at a time." };
  const bad = emails.filter((e) => !EMAIL.test(e));
  if (bad.length) return { error: `${bad.join(", ")} ${bad.length === 1 ? "isn't" : "aren't"} a valid email address.` };
  return { emails };
}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/** The account for an address: an existing one, or a new one sent the "Invite user" email. */
async function findOrInvite(
  admin: Admin,
  email: string,
  meta: Record<string, string>,
): Promise<{ userId: string; status: "added" | "invited" } | { error: string }> {
  const found = await admin.rpc("find_user_id_by_email", { p_email: email });
  if (found.error) return { error: found.error.message };
  if (found.data) return { userId: found.data, status: "added" };
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: meta });
  if (error || !data.user) return { error: error?.message ?? "Couldn't send the invite." };
  return { userId: data.user.id, status: "invited" };
}

export async function inviteMembers(
  workspaceId: string,
  rawEmails: string,
  role: "member" | "admin" | "viewer",
): Promise<{ error: string } | { results: InviteResult[] }> {
  const me = await myRole(workspaceId);
  if (!me || (me.role !== "owner" && me.role !== "admin")) return { error: "Only workspace owners and admins can invite people." };
  if (role !== "member" && role !== "admin" && role !== "viewer") return { error: "Choose a role." };

  const parsed = parseEmails(rawEmails);
  if ("error" in parsed) return parsed;

  const admin = createAdminClient();
  if (!admin) return { error: "Invites aren't set up on this server yet: SUPABASE_SECRET_KEY is missing." };

  // On Free, check there's room before anyone is sent an invite email.
  const supabase = await createClient();
  const { data: usage } = await supabase.rpc("workspace_usage", { p_workspace: workspaceId });
  const u = usage as { members: number; max_members: number | null } | null;
  if (u?.max_members != null) {
    const { data: known } = await admin.from("profiles").select("id").in("email", parsed.emails);
    const ids = (known ?? []).map((k) => k.id);
    const { count: already } = ids.length
      ? await admin
          .from("workspace_members")
          .select("user_id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .in("user_id", ids)
      : { count: 0 };
    const adding = parsed.emails.length - (already ?? 0);
    const room = Math.max(0, u.max_members - u.members);
    if (adding > room) {
      return {
        error:
          room === 0
            ? `Free workspaces can have up to ${FREE_LIMITS.members} members, and this one is full. Upgrade to Pro to invite more people.`
            : `Free workspaces can have up to ${FREE_LIMITS.members} members, so you can add ${room} more. Upgrade to Pro to invite more people.`,
      };
    }
  }

  const results: InviteResult[] = [];
  for (const email of parsed.emails) {
    const who = await findOrInvite(admin, email, { invited_to: workspaceId });
    if ("error" in who) {
      results.push({ email, status: "error", message: who.error });
      continue;
    }
    const { userId, status } = who;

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
      results.push({ email, status: "error", message: planMessage(added.error.message) });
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

  if (results.some((r) => r.status === "added" || r.status === "invited")) await updateSeats(workspaceId);
  revalidatePath("/", "layout");
  return { results };
}

/**
 * Adds people to one board. People outside the workspace become guests: they see
 * that board and nothing else (owners and admins only). On a private board,
 * workspace members can be added too, by its owners, admins or creator.
 */
export async function inviteGuests(
  boardId: string,
  rawEmails: string,
  canEdit = true,
): Promise<{ error: string } | { results: InviteResult[] }> {
  const supabase = await createClient();
  const { data: board } = await supabase
    .from("boards")
    .select("workspace_id, private, created_by")
    .eq("id", boardId)
    .maybeSingle();
  const me = board ? await myRole(board.workspace_id) : null;
  const isAdmin = me?.role === "owner" || me?.role === "admin";
  const isCreator = Boolean(me && me.role !== "viewer" && board?.created_by === me.userId);
  if (!board || !me || !(isAdmin || (board.private && isCreator))) {
    return { error: "Only workspace owners and admins can invite guests." };
  }

  const parsed = parseEmails(rawEmails);
  if ("error" in parsed) return parsed;

  const admin = createAdminClient();
  if (!admin) return { error: "Invites aren't set up on this server yet: SUPABASE_SECRET_KEY is missing." };

  const results: InviteResult[] = [];
  for (const email of parsed.emails) {
    const who = await findOrInvite(admin, email, { invited_to_board: boardId });
    if ("error" in who) {
      results.push({ email, status: "error", message: who.error });
      continue;
    }
    const { userId, status } = who;

    const [{ data: member }, { data: guest }] = await Promise.all([
      admin.from("workspace_members").select("role").eq("workspace_id", board.workspace_id).eq("user_id", userId).maybeSingle(),
      admin.from("board_guests").select("user_id").eq("board_id", boardId).eq("user_id", userId).maybeSingle(),
    ]);
    // Members already see every board that isn't private.
    if (guest || (member && !board.private)) {
      results.push({ email, status: "already" });
      continue;
    }
    if (!member && !isAdmin) {
      results.push({ email, status: "error", message: "isn't in this workspace. Ask an owner or admin to invite them." });
      continue;
    }

    const added = await admin
      .from("board_guests")
      .insert({ board_id: boardId, user_id: userId, invited_by: me.userId, can_edit: canEdit });
    if (added.error) {
      results.push({ email, status: "error", message: planMessage(added.error.message) });
      continue;
    }
    await admin.from("notifications").insert({
      user_id: userId,
      actor_id: me.userId,
      kind: "invited",
      board_id: boardId,
    });
    results.push({ email, status });
  }

  revalidatePath("/", "layout");
  return { results };
}

/** Changes a workspace member's role (owners and admins; never the owner's). */
export async function setMemberRole(workspaceId: string, userId: string, role: "admin" | "member" | "viewer") {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_role", { p_workspace: workspaceId, p_user: userId, p_role: role });
  if (error) return { error: error.message === "not_allowed" ? "Only owners and admins can change roles." : error.message };
  revalidatePath("/", "layout");
  return {};
}

/** Hands the workspace to an admin or member; the current owner becomes an admin. */
export async function transferOwnership(workspaceId: string, userId: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("transfer_workspace_ownership", { p_workspace: workspaceId, p_user: userId });
  if (error) {
    if (error.message === "not_allowed") return { error: "Only the owner can hand over the workspace." };
    if (error.message === "not_eligible") return { error: "Make them an admin or member first: viewers and guests can't own a workspace." };
    return { error: error.message };
  }
  revalidatePath("/", "layout");
  return {};
}

/** Lets someone added to a board edit it, or only view it. */
export async function setBoardAccess(boardId: string, userId: string, canEdit: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_board_access", { p_board: boardId, p_user: userId, p_can_edit: canEdit });
  if (error) return { error: error.message === "not_allowed" ? "You can't change who edits this board." : error.message };
  revalidatePath("/", "layout");
  return {};
}

/** Takes someone off a board (its managers), or lets them leave it. */
export async function removeGuest(boardId: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("board_guests")
    .delete()
    .eq("board_id", boardId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can't remove this guest." };
  revalidatePath("/", "layout");
  return {};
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
  await updateSeats(workspaceId);
  revalidatePath("/", "layout");
  return {};
}
