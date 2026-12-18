"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteAccount } from "@/lib/account";
import { normalize } from "@/lib/appearance";
import { LABEL_COLORS } from "@/lib/colors";
import { createClient } from "@/lib/supabase/server";

export async function updateProfile(fullName: string, avatarColor: string) {
  const name = fullName.trim();
  if (!name) return { error: "Please enter your name." };
  if (name.length > 80) return { error: "Names can be up to 80 characters." };
  if (!LABEL_COLORS.includes(avatarColor as (typeof LABEL_COLORS)[number])) return { error: "Pick one of the colours." };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { error: "Please sign in again." };

  const { error } = await supabase.from("profiles").update({ full_name: name, avatar_color: avatarColor }).eq("id", userId);
  if (error) return { error: error.message };
  // Names and avatars show everywhere: the top bar, boards, updates.
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Turns the daily email digest on or off. */
export async function setEmailDigest(on: boolean) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { error: "Please sign in again." };
  const { error } = await supabase.from("profiles").update({ email_digest: on === true }).eq("id", userId);
  if (error) return { error: error.message };
  revalidatePath("/settings");
  return { ok: true };
}

/** Changes the password after checking the current one. */
export async function changePassword(current: string, next: string) {
  if (!current || !next) return { error: "Fill in both passwords." };
  if (current === next) return { error: "The new password is the same as the current one." };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims?.email as string | undefined;
  if (!email) return { error: "Please sign in again." };

  const { error: wrong } = await supabase.auth.signInWithPassword({ email, password: current });
  if (wrong) return { error: "Your current password isn't right." };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Makes a personal API token. The token is returned once and never stored. */
export async function createApiToken(name: string) {
  const label = name.trim();
  if (!label) return { error: "Give the token a name, such as the tool that will use it." };
  if (label.length > 80) return { error: "Names can be up to 80 characters." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_api_token", { p_name: label });
  if (error) {
    if (error.message === "too_many_tokens") return { error: "You can have up to 20 tokens. Revoke one you no longer use." };
    return { error: "Couldn't make the token. Please try again." };
  }
  revalidatePath("/settings");
  return { token: data };
}

/** Revokes one of your API tokens; anything using it stops working straight away. */
export async function revokeApiToken(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("api_tokens").delete().eq("id", id);
  if (error) return { error: "Couldn't revoke the token. Please try again." };
  revalidatePath("/settings");
  return { ok: true };
}

/** Deletes the signed-in person's account after checking their password, then signs them out. */
export async function deleteMyAccount(password: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  const email = claims?.claims?.email as string | undefined;
  if (!userId || !email) return { error: "Please sign in again." };

  const result = await deleteAccount(userId, email, password);
  if ("error" in result) return { error: result.error };

  // The account is gone; clear this browser's session cookies.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?deleted=1");
}

/** Saves light/dark/device and the accent colour, so they follow the person to other devices. */
export async function setAppearance(theme: string, accent: string) {
  const a = normalize({ theme, accent });
  if (a.theme !== theme || a.accent !== accent) return { error: "Pick one of the options." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { error: "Please sign in again." };
  const { error } = await supabase.from("profiles").update({ theme: a.theme, accent: a.accent }).eq("id", userId);
  if (error) return { error: error.message };
  // The shell carries the profile; refresh it so other tabs and pages pick up the choice.
  revalidatePath("/", "layout");
  return { ok: true };
}
