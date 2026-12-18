import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Empties trash entries older than 30 days, with their uploaded files. Run daily
 * by Vercel Cron (see vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ skipped: "disabled" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return Response.json({ skipped: "no service key" }, { status: 503 });

  const { data: paths, error } = await admin.rpc("purge_expired_trash");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const files = paths ?? [];
  // Board files come back as "<path>", doc files as "doc-files:<path>".
  const byBucket = {
    "board-files": files.filter((p) => !p.startsWith("doc-files:")),
    "doc-files": files.filter((p) => p.startsWith("doc-files:")).map((p) => p.slice("doc-files:".length)),
  };
  for (const [bucket, list] of Object.entries(byBucket)) {
    // Storage removes up to 1,000 objects per call.
    for (let i = 0; i < list.length; i += 1000) await admin.storage.from(bucket).remove(list.slice(i, i + 1000));
  }
  return Response.json({ files: files.length });
}
