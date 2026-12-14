/**
 * The public address auth emails should link back to. Vercel's *.vercel.app
 * addresses are behind Vercel login, so links must use the custom domain
 * even when someone signs up from another address.
 */
export function siteUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  return configured || window.location.origin;
}

/** Supabase auth errors rewritten for people, not developers. */
export function friendlyAuthError(message: string) {
  const m = message.toLowerCase();
  if (m.includes("rate limit"))
    return "We've sent too many emails in the last hour. Please wait a little while and try again.";
  if (m.includes("invalid login credentials")) return "That email and password don't match. Try again, or reset your password.";
  if (m.includes("email not confirmed")) return "Please confirm your email first: open the link we sent you, then sign in.";
  if (m.includes("already registered")) return "There's already an account with that email. Try signing in instead.";
  return message;
}
