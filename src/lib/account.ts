import "server-only";
import { createClient } from "@supabase/supabase-js";
import { removeBoardFiles } from "./board-files";
import { syncSeats } from "./stripe";
import { createAdminClient } from "./supabase/admin";
import type { Database } from "./supabase/database.types";

/** What `account_deletion_check()` returns. */
export type DeletionCheck = {
  /** Must be sorted out first: shared workspaces they own, and paid plans that would keep charging. */
  blockers: { workspace_id: string; name: string; reason: "shared" | "paid" }[];
  /** Workspaces only they use, which are deleted with the account. */
  deletes: { workspace_id: string; name: string }[];
};

export type DeleteResult = { ok: true } | { error: string; code: string; check?: DeletionCheck };

/** A client with no cookies and no stored session: it only holds the session it signs in with. */
function freshClient() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** One sentence for each blocker, as shown on the settings page and in the app. */
export function describeBlocker(b: DeletionCheck["blockers"][number]) {
  return b.reason === "shared"
    ? `You own “${b.name}”, which other people use. Make one of them the owner first.`
    : `“${b.name}” has a paid plan. Cancel it in the workspace's billing page first.`;
}

/**
 * Deletes a person's account after checking their password again. The database
 * only accepts the deletion from a session that signed in with the password in the
 * last few minutes, so the password check here is what makes it allowed.
 */
export async function deleteAccount(userId: string, email: string, password: string): Promise<DeleteResult> {
  if (!password) return { error: "Enter your password to confirm.", code: "password_required" };

  const supabase = freshClient();
  const { data: signIn, error: wrong } = await supabase.auth.signInWithPassword({ email, password });
  if (wrong || !signIn.user) return { error: "That password isn't right.", code: "wrong_password" };
  if (signIn.user.id !== userId) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "That password isn't right.", code: "wrong_password" };
  }

  const { data: raw, error: checkError } = await supabase.rpc("account_deletion_check");
  if (checkError) return { error: checkError.message, code: "failed" };
  const check = raw as unknown as DeletionCheck;
  if (check.blockers.length) {
    return { error: describeBlocker(check.blockers[0]), code: "account_blocked", check };
  }

  // Files live in Storage, not the database, so remove the ones on boards being deleted.
  // Trashed boards are hidden from the person's own session; use the service key when there is one.
  const ids = check.deletes.map((d) => d.workspace_id);
  if (ids.length) {
    const reader = createAdminClient() ?? supabase;
    const { data: boards } = await reader.from("boards").select("id").in("workspace_id", ids);
    for (const b of boards ?? []) await removeBoardFiles(reader, b.id);
  }

  const { data: left, error } = await supabase.rpc("delete_my_account");
  if (error) {
    if (error.message === "account_blocked") return { error: "Something changed in your workspaces. Reload and try again.", code: "account_blocked" };
    if (error.message === "password_required") return { error: "Enter your password to confirm.", code: "password_required" };
    return { error: error.message, code: "failed" };
  }

  // Paid seats follow the member count; a Stripe hiccup doesn't undo the deletion.
  for (const workspaceId of left ?? []) {
    try {
      await syncSeats(workspaceId);
    } catch (e) {
      console.error("Couldn't update paid seats", e);
    }
  }
  return { ok: true };
}
