import { createAdminClient } from "@/lib/supabase/admin";
import { DIGEST_FROM, renderDigest, type DigestRecipient } from "@/lib/digest";

/** Most lines shown in one email; the rest are counted ("…and 4 more"). */
const MAX_LINES = 20;

/**
 * Daily email digest, run by Vercel Cron (see vercel.json). Vercel sends
 * `Authorization: Bearer $CRON_SECRET`. Off until both CRON_SECRET and
 * RESEND_API_KEY are set.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const resendKey = process.env.RESEND_API_KEY;
  if (!secret || !resendKey) return Response.json({ skipped: "disabled" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) return Response.json({ skipped: "no service key" }, { status: 503 });

  const { data, error } = await admin.rpc("digest_batch");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://flow.regwell.co.uk").replace(/\/+$/, "");
  const day = new Date().toISOString().slice(0, 10);
  const recipients = (data ?? []) as unknown as DigestRecipient[];
  let sent = 0;
  const failures: string[] = [];

  for (const r of recipients) {
    // Reserved test domains never get real mail.
    if (!r.email || /\.(invalid|test|example|localhost)$/i.test(r.email)) continue;
    const ids = r.notifications.map((n) => n.id);
    const { subject, html, text } = renderDigest({ ...r, notifications: r.notifications.slice(0, MAX_LINES) }, site);

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        // A retried run on the same day won't send twice.
        "Idempotency-Key": `digest/${r.user_id}/${day}`,
      },
      body: JSON.stringify({
        from: DIGEST_FROM,
        to: [r.email],
        subject,
        html,
        text,
        headers: { "List-Unsubscribe": `<${site}/settings>` },
      }),
    });
    if (!res.ok) {
      failures.push(`${r.user_id}: ${res.status}`);
      continue;
    }
    const marked = await admin.rpc("mark_digest_sent", { p_ids: ids });
    if (marked.error) failures.push(`${r.user_id}: ${marked.error.message}`);
    sent++;
  }

  return Response.json({ recipients: recipients.length, sent, failures });
}
