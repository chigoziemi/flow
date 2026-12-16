"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Hides the Getting started checklist on Home for good. */
export async function dismissOnboarding() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { error: "Please sign in again." };
  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_dismissed_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) return { error: error.message };
  revalidatePath("/home");
  return { ok: true };
}
