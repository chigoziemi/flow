"use server";

import { redirect } from "next/navigation";
import { clearMustSetPassword } from "@/lib/set-password";
import { friendlyAuthError } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

/**
 * Saves the new password, then swaps the reset link's session for a normal
 * password session and signs out every other session, the link's included.
 */
export async function setNewPassword(_prev: { error: string } | null, form: FormData) {
  const password = String(form.get("password") ?? "");
  const fullName = String(form.get("full_name") ?? "").trim().slice(0, 120);
  if (!password) return { error: "Enter a new password." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error || !data.user?.email) {
    return { error: friendlyAuthError(error?.message ?? "Something went wrong. Try again.") };
  }

  if (fullName) {
    await supabase.from("profiles").update({ full_name: fullName }).eq("id", data.user.id);
  }

  const signIn = await supabase.auth.signInWithPassword({ email: data.user.email, password });
  if (signIn.error) return { error: friendlyAuthError(signIn.error.message) };

  await supabase.auth.signOut({ scope: "others" });
  await clearMustSetPassword();
  redirect("/home");
}
