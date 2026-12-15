"use server";

import { revalidatePath } from "next/cache";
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
