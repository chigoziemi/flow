import { NextResponse, type NextRequest } from "next/server";
import { markMustSetPassword } from "@/lib/set-password";
import { createClient } from "@/lib/supabase/server";

/** Lands here from the confirmation email; swaps the one-time code for a session. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");
  const next = nextParam?.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/home";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (next === "/reset-password") {
        const { data } = await supabase.auth.getClaims();
        const sessionId = data?.claims?.session_id;
        if (typeof sessionId === "string") await markMustSetPassword(sessionId);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  const message = "That link has expired or was already used. Sign in to continue.";
  return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
}
