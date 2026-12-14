"use server";

import { redirect } from "next/navigation";
import { markMustSetPassword } from "@/lib/set-password";
import { friendlyAuthError } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

const TYPES = ["email", "signup", "recovery", "email_change", "invite", "magiclink"] as const;
type LinkType = (typeof TYPES)[number];

/** Where each kind of email link should land once verified. */
const DESTINATION: Record<LinkType, string> = {
  email: "/home",
  signup: "/home",
  magiclink: "/home",
  email_change: "/home",
  invite: "/reset-password?welcome=1", // invited people choose a name and password first
  recovery: "/reset-password",
};

/**
 * Runs only when the person presses the button on /verify (a POST), so email
 * link scanners that open the page can't use up the one-time token.
 */
export async function verifyEmailLink(_prev: { error: string } | null, form: FormData) {
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "") as LinkType;
  if (!tokenHash || !TYPES.includes(type)) {
    return { error: "This link is incomplete. Open it again from the email, or request a new one." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    const expired = /expired|invalid/i.test(error.message);
    return {
      error: expired
        ? "This link has expired or was already used. Request a new one and try again."
        : friendlyAuthError(error.message),
    };
  }
  if (type === "recovery" || type === "invite") {
    const { data } = await supabase.auth.getClaims();
    const sessionId = data?.claims?.session_id;
    if (typeof sessionId === "string") await markMustSetPassword(sessionId);
  }
  redirect(DESTINATION[type]);
}
