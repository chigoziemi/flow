/** What `digest_batch()` returns for each person due an email. */
export type DigestNotification = {
  id: string;
  kind: string;
  message: string | null;
  actor: string | null;
  board_id: string | null;
  board: string | null;
  item_id: string | null;
  item: string | null;
  doc_id?: string | null;
  doc?: string | null;
  workspace: string | null;
  created_at: string;
};

export type DigestRecipient = {
  user_id: string;
  email: string;
  name: string | null;
  /** Unread notifications in all; `notifications` may hold only the newest of them. */
  total: number;
  notifications: DigestNotification[];
};

export const DIGEST_FROM = "Flow <no-reply@regwell.co.uk>";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** One line of the digest, as plain text. */
export function describeNotification(n: DigestNotification) {
  const who = n.actor || "Someone";
  const item = n.item ? `“${n.item}”` : "an item";
  const where = n.board ? ` on ${n.board}` : "";
  switch (n.kind) {
    case "mention":
      return `${who} mentioned you on ${item}${where}`;
    case "assigned":
      return `${who} assigned you to ${item}${where}`;
    case "invited":
      if (n.board_id) return `${who} added you to the “${n.board ?? "shared"}” board`;
      return `${who} added you to ${n.workspace ? `the “${n.workspace}” workspace` : "a workspace"}`;
    case "doc_mention":
      return `${who} mentioned you in “${n.doc || n.message || "a doc"}”`;
    case "doc_comment":
      return `${who} commented in “${n.doc || "Untitled doc"}”${n.message ? `: “${n.message}”` : ""}`;
    case "automation":
      return n.message ? `${n.message}${n.item ? ` (${item}${where})` : ""}` : `An automation flagged ${item}${where}`;
    default:
      return n.message || `Something changed on ${item}${where}`;
  }
}

function linkFor(n: DigestNotification, site: string) {
  if (n.doc_id) return `${site}/docs/${n.doc_id}`;
  if (n.board_id && n.item_id) return `${site}/boards/${n.board_id}?item=${n.item_id}`;
  if (n.board_id) return `${site}/boards/${n.board_id}`;
  return `${site}/home`;
}

/** The email for one person: subject, HTML and plain text. Everything from users is escaped. */
export function renderDigest(r: DigestRecipient, site: string) {
  const count = r.total;
  const subject = count === 1 ? "You have 1 unread notification in Flow" : `You have ${count} unread notifications in Flow`;
  const first = r.name?.trim().split(/\s+/)[0];
  const greeting = first ? `Good morning, ${first}.` : "Good morning.";
  const more = count - r.notifications.length;

  const rows = r.notifications
    .map((n) => {
      const href = escapeHtml(linkFor(n, site));
      return `<tr><td style="padding:12px 0;border-bottom:1px solid #e4dfd3;font-size:15px;line-height:1.45;color:#1d1b18">
<a href="${href}" style="color:#1d1b18;text-decoration:none">${escapeHtml(describeNotification(n))}</a>
</td></tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f6f2ea;font-family:'IBM Plex Sans',Helvetica,Arial,sans-serif;color:#1d1b18">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f2ea"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdf8;border:1px solid #e4dfd3;border-radius:12px">
<tr><td style="padding:28px 32px 8px">
<p style="margin:0 0 20px;font-size:15px;font-weight:600;letter-spacing:.02em">Flow</p>
<h1 style="margin:0;font-family:Newsreader,Georgia,serif;font-weight:400;font-size:28px;line-height:1.2">${escapeHtml(greeting)}</h1>
<p style="margin:8px 0 0;font-size:15px;color:#6f6c66">Here's what's waiting for you.</p>
</td></tr>
<tr><td style="padding:8px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
${more > 0 ? `<p style="margin:12px 0 0;font-size:14px;color:#6f6c66">…and ${more} more.</p>` : ""}
</td></tr>
<tr><td style="padding:20px 32px 28px">
<a href="${escapeHtml(`${site}/home`)}" style="display:inline-block;background:#1d1b18;color:#f6f2ea;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600;text-decoration:none">Open Flow</a>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8a867d">You get this because the daily digest is on. <a href="${escapeHtml(`${site}/settings`)}" style="color:#8a867d">Turn it off in Account settings</a>.</p>
</td></tr></table>
</body></html>`;

  const text = [
    greeting,
    "",
    "Here's what's waiting for you:",
    "",
    ...r.notifications.map((n) => `- ${describeNotification(n)}\n  ${linkFor(n, site)}`),
    ...(more > 0 ? [`…and ${more} more.`] : []),
    "",
    `Open Flow: ${site}/home`,
    `Turn off this email: ${site}/settings`,
  ].join("\n");

  return { subject, html, text };
}
