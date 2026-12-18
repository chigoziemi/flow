import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "API and webhooks",
  description: "Read and change Flow boards from your own code, and get a signed webhook for every change.",
};

const BASE = "https://flow.regwell.co.uk/api/v1";

const ENDPOINTS: { method: string; path: string; text: string }[] = [
  { method: "GET", path: "/me", text: "The person the token belongs to." },
  { method: "GET", path: "/boards", text: "Every board you can open, with your access (edit or view)." },
  { method: "GET", path: "/boards/{board_id}", text: "A board with its columns (ids, titles, types, status labels) and groups." },
  {
    method: "GET",
    path: "/boards/{board_id}/items",
    text: "Items in board order. Query: group_id, updated_since (ISO 8601), limit (up to 500, default 100), offset.",
  },
  { method: "POST", path: "/boards/{board_id}/items", text: "Add an item: name, and optionally group_id, parent_id (a subitem) and values." },
  { method: "GET", path: "/items/{item_id}", text: "One item." },
  { method: "PATCH", path: "/items/{item_id}", text: "Change name, group_id or values. Only what you send changes." },
  { method: "DELETE", path: "/items/{item_id}", text: "Move an item and its subitems to the trash (restorable for 30 days)." },
  { method: "GET", path: "/items/{item_id}/updates", text: "The newest 100 updates on an item." },
  { method: "POST", path: "/items/{item_id}/updates", text: "Post an update as yourself: body. @mentions work as in the app." },
];

const VALUES: [string, string][] = [
  ["Status", `"Done" (a label's text, any case) or the label's id`],
  ["People", `["ana@example.com", "<user id>"]: people on the board`],
  ["Date", `"2027-01-31"`],
  ["Timeline", `{"from": "2027-01-01", "to": "2027-01-31"}`],
  ["Text, Email, Link", `"any text", "a@b.com", "https://…"`],
  ["Number", "42.5"],
  ["Checkbox", "true or false"],
  ["Connect boards", `["<item id on the connected board>"]`],
  ["Time tracking", `{"total": 5400} (seconds)`],
  ["Files, Formula, Mirror", "read only through the API"],
];

function Code({ children }: { children: string }) {
  return (
    <pre className="scroll-quiet overflow-x-auto rounded-lg border border-line bg-paper px-4 py-3 font-mono text-[13px] leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-6 pt-6 font-serif text-3xl">
      {children}
    </h2>
  );
}

export default function Developers() {
  return (
    <div className="min-h-dvh px-safe pb-safe bg-cream text-ink">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="no-underline" aria-label="Flow home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2" aria-label="Main">
          <a href="#api" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
            API
          </a>
          <a href="#webhooks" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
            Webhooks
          </a>
          <a href="#slack" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
            Slack
          </a>
          <Link href="/settings" className="rounded-md bg-black px-3.5 py-1.5 font-medium text-cream hover:opacity-90">
            Get a token
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-5 pb-20 sm:px-8">
        <div className="pt-6">
          <h1 className="font-serif text-5xl leading-tight">API and webhooks</h1>
          <p className="mt-3 max-w-2xl text-lg text-grey">
            Connect Flow to the rest of your tools. Read and change boards from your own code, post changes to Slack, and
            get a signed webhook every time something happens.
          </p>
        </div>

        <H2 id="api">The API</H2>
        <p>
          Make a token in <Link href="/settings" className="underline underline-offset-2">Account settings</Link> and send it
          with every request. A token acts as you: it can open the boards you can open and change the ones you can edit.
          Keep it secret, and revoke it from the same page if it leaks.
        </p>
        <p>
          The API, webhooks and Slack work on boards in workspaces on the{" "}
          <strong>Business plan</strong>. Boards elsewhere are left out of lists, and asking for one directly answers
          402 (plan required).
        </p>
        <Code>{`curl ${BASE}/boards \\
  -H "Authorization: Bearer flow_…"`}</Code>
        <p>
          Responses are JSON. Successful ones look like <code className="font-mono text-sm">{`{"data": …}`}</code>; errors
          look like <code className="font-mono text-sm">{`{"error": {"code": "…", "message": "…"}}`}</code> with status
          400 (invalid input), 401 (missing or revoked token), 402 (the workspace isn&apos;t on Business), 403 (view-only access), 404 (not found or no access) or 429
          (more than 120 requests a minute for one token).
        </p>

        <div className="overflow-hidden rounded-lg border border-line bg-paper">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-wash text-xs uppercase tracking-wide text-grey">
              <tr>
                <th className="px-4 py-2 font-medium">Request</th>
                <th className="px-4 py-2 font-medium">What it does</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ENDPOINTS.map((e) => (
                <tr key={e.method + e.path}>
                  <td className="whitespace-nowrap px-4 py-2 align-top font-mono text-[13px]">
                    <span className="mr-2 font-semibold">{e.method}</span>
                    {e.path}
                  </td>
                  <td className="px-4 py-2 align-top">{e.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="pt-2 font-serif text-2xl">Setting values</h3>
        <p>
          <code className="font-mono text-sm">values</code> is an object keyed by column id or column title. Send{" "}
          <code className="font-mono text-sm">null</code> to clear a cell.
        </p>
        <Code>{`curl -X POST ${BASE}/boards/{board_id}/items \\
  -H "Authorization: Bearer flow_…" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "Renew the insurance", "values": {"Status": "Working on it", "Owner": ["ana@example.com"], "Due date": "2027-01-31"}}'`}</Code>
        <div className="overflow-hidden rounded-lg border border-line bg-paper">
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-line">
              {VALUES.map(([type, shape]) => (
                <tr key={type}>
                  <td className="whitespace-nowrap px-4 py-2 align-top font-medium">{type}</td>
                  <td className="px-4 py-2 align-top font-mono text-[13px]">{shape}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-grey">
          Items come back with <code className="font-mono">values</code> keyed by column id, in the same shapes (People as
          user ids, Status as label ids). Fetch the board to match ids to titles and labels.
        </p>

        <H2 id="webhooks">Webhooks</H2>
        <p>
          Board owners, admins and the board&apos;s creator can add webhooks from the board&apos;s menu → Integrations. Flow
          sends an HTTPS POST with a JSON body for each change you pick:
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <code className="font-mono text-sm">item.created</code>, <code className="font-mono text-sm">item.updated</code>{" "}
            (with a <code className="font-mono text-sm">changes</code> object: name, group, and each column&apos;s old and new
            value)
          </li>
          <li>
            <code className="font-mono text-sm">item.deleted</code> (moved to the trash),{" "}
            <code className="font-mono text-sm">item.restored</code>
          </li>
          <li>
            <code className="font-mono text-sm">update.created</code> (someone posted an update)
          </li>
          <li>
            <code className="font-mono text-sm">ping</code>, when you press Send a test
          </li>
        </ul>
        <Code>{`{
  "event": "item.updated",
  "delivery_id": "…",
  "occurred_at": "2027-01-05T09:30:00Z",
  "board": {"id": "…", "name": "Launch plan"},
  "actor": {"id": "…", "name": "Ana"},
  "automated": false,
  "item": {"id": "…", "name": "Write the press release", "group": "This week", "values": {…}, "url": "…"},
  "changes": {"values": [{"column": "Status", "old_text": "Working on it", "new_text": "Done", …}]}
}`}</Code>
        <p>
          Answer with any 2xx status within 5 seconds. Anything else is retried after 1, 5, 30, 120 and 360 minutes (six
          attempts in all). After 15 deliveries in a row fail completely, the webhook switches itself off; fix the receiver
          and turn it back on. Each webhook keeps 14 days of delivery history, with a Resend button.
        </p>

        <h3 className="pt-2 font-serif text-2xl">Checking the signature</h3>
        <p>
          Every request carries <code className="font-mono text-sm">X-Flow-Timestamp</code> and{" "}
          <code className="font-mono text-sm">X-Flow-Signature: sha256=&lt;hex&gt;</code>, an HMAC-SHA256 of{" "}
          <code className="font-mono text-sm">&lt;timestamp&gt;.&lt;raw body&gt;</code> using the webhook&apos;s signing
          secret. Check it against the raw body before parsing, and ignore requests older than five minutes.
        </p>
        <Code>{`import { createHmac, timingSafeEqual } from "node:crypto";

export function isFromFlow(rawBody: string, headers: Headers, secret: string) {
  const ts = headers.get("x-flow-timestamp") ?? "";
  const sig = headers.get("x-flow-signature") ?? "";
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(\`\${ts}.\${rawBody}\`).digest("hex");
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}`}</Code>
        <p className="text-sm text-grey">
          Webhooks go to public HTTPS addresses only: no IP addresses, ports or local host names.
        </p>

        <H2 id="slack">Slack</H2>
        <ol className="list-decimal space-y-1 pl-6">
          <li>In Slack, add the Incoming Webhooks app to the channel you want, and copy the webhook URL it gives you.</li>
          <li>In Flow, open the board&apos;s menu → Integrations → Add an integration → A Slack channel.</li>
          <li>Paste the URL, choose what to send, and press Connect channel. Send a test to check it.</li>
        </ol>
        <p>
          Messages read like “Ana updated <u>Write the press release</u> on Launch plan: Status: Working on it → Done”, with
          a link back to the item.
        </p>
      </main>

      <footer className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-grey sm:px-8">
        <span className="inline-flex items-center gap-3">
          <Logo className="text-ink" /> <span>by Regwell</span>
        </span>
        <Link href="/" className="hover:text-ink">
          flow.regwell.co.uk
        </Link>
      </footer>
    </div>
  );
}
