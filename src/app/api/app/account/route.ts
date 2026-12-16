import { createClient } from "@supabase/supabase-js";
import { deleteAccount } from "@/lib/account";
import { apiError, readBody } from "@/lib/api";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Endpoints for the Flow mobile app. The app signs in with Supabase directly and
 * sends its access token as `Authorization: Bearer <token>`; most of its reads and
 * writes go straight to Supabase, so only work that needs the server lives here.
 */

/** DELETE /api/app/account  { "password": "…" }: deletes the signed-in person's account. */
export async function DELETE(request: Request) {
  const match = /^Bearer\s+(\S+)$/i.exec((request.headers.get("authorization") ?? "").trim());
  if (!match) return apiError(401, "unauthorized", "Send the session's access token as `Authorization: Bearer <token>`.");

  const supabase = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data.user?.email) return apiError(401, "unauthorized", "Your session has expired. Sign in again.");

  const body = await readBody(request);
  if (body instanceof Response) return body;
  const password = typeof body.password === "string" ? body.password : "";

  const result = await deleteAccount(data.user.id, data.user.email, password);
  if ("error" in result) {
    const status = result.code === "account_blocked" ? 409 : result.code === "failed" ? 500 : 400;
    return Response.json(
      { error: { code: result.code, message: result.error, ...(result.check ? { blockers: result.check.blockers } : {}) } },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json({ data: { deleted: true } }, { headers: { "Cache-Control": "no-store" } });
}
