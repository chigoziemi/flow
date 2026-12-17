import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/components/ui/avatar";
import type { WorkspaceUsage } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";
import type { Member } from "@/lib/types";
import { HelpLink } from "@/components/help/help-link";

export const metadata: Metadata = { title: "Audit log" };

const PAGE = 100;
const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

type Entry = {
  id: string;
  action: string;
  subject: string | null;
  board_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor: Member | null;
};

export default function AuditPage({ params, searchParams }: PageProps<"/workspaces/[workspaceId]/audit">) {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 py-10 md:px-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-paper" />}>
          <AuditLoader params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function AuditLoader({
  params,
  searchParams,
}: {
  params: PageProps<"/workspaces/[workspaceId]/audit">["params"];
  searchParams: PageProps<"/workspaces/[workspaceId]/audit">["searchParams"];
}) {
  const { workspaceId } = await params;
  const before = (await searchParams).before;
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) notFound();

  const [{ data: membership }, { data: usageData }] = await Promise.all([
    supabase.from("workspace_members").select("role, workspaces(name)").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle(),
    supabase.rpc("workspace_usage", { p_workspace: workspaceId }),
  ]);
  if (!membership) notFound();
  const usage = usageData as unknown as WorkspaceUsage;
  const name = membership.workspaces?.name ?? "Workspace";
  const manager = membership.role === "owner" || membership.role === "admin";

  const heading = (
    <>
      <p className="text-sm text-grey">{name}</p>
      <h1 className="font-serif text-4xl">Audit log</h1>
      <p className="mt-1 text-grey">Who changed members, access, boards, integrations and billing, and when. Kept for a year.{" "}
        <HelpLink article="audit-log" />
      </p>
    </>
  );

  if (!manager) {
    return (
      <>
        {heading}
        <p className="mt-8 text-grey">Only workspace owners and admins can see the audit log.</p>
      </>
    );
  }
  if (usage.plan !== "business") {
    return (
      <>
        {heading}
        <div className="mt-8 rounded-lg border border-line bg-paper px-6 py-8 text-center">
          <p className="font-serif text-2xl">The audit log is part of Business</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-grey">
            Flow is already recording changes in this workspace. Upgrade to Business to see who did what, going back a year.
          </p>
          <Link
            href={`/workspaces/${workspaceId}/billing`}
            className="mt-5 inline-block rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90"
          >
            See plans
          </Link>
        </div>
      </>
    );
  }

  let query = supabase
    .from("workspace_audit")
    .select("id, action, subject, board_id, details, created_at, actor:profiles(id, full_name, email, avatar_color)")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(PAGE + 1);
  if (typeof before === "string" && !Number.isNaN(Date.parse(before))) query = query.lt("created_at", before);
  const { data } = await query;
  const rows = (data ?? []) as unknown as Entry[];
  const more = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);

  return (
    <>
      {heading}
      {shown.length === 0 ? (
        <p className="mt-8 text-grey">Nothing recorded yet.</p>
      ) : (
        <ol className="mt-8 divide-y divide-line rounded-lg border border-line bg-paper" aria-label="Changes, newest first">
          {shown.map((e) => (
            <li key={e.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              {e.actor ? (
                <Avatar member={e.actor} size={28} />
              ) : (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-wash text-[10px] font-semibold text-grey">
                  F
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-medium">{e.actor ? e.actor.full_name || e.actor.email : "Flow"}</span> {describe(e)}
                </p>
                <p className="text-xs text-grey">
                  <time dateTime={e.created_at}>{WHEN.format(new Date(e.created_at))}</time>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {more && (
        <Link
          href={`/workspaces/${workspaceId}/audit?before=${encodeURIComponent(shown[shown.length - 1].created_at)}`}
          className="mt-4 inline-block rounded-md border border-line px-3 py-1.5 text-sm hover:border-ink"
        >
          Older changes
        </Link>
      )}
    </>
  );
}

const ROLE: Record<string, string> = { owner: "owner", admin: "admin", member: "member", viewer: "viewer" };

function describe(e: Entry) {
  const s = e.subject ?? "";
  const d = e.details;
  const board = typeof d.board === "string" ? d.board : "a board";
  const quoted = <q className="font-medium">{s}</q>;
  switch (e.action) {
    case "member.added":
      return <>added {s} as {ROLE[String(d.role)] ?? "a member"}</>;
    case "member.role_changed":
      return <>changed {s} from {ROLE[String(d.from)] ?? d.from as string} to {ROLE[String(d.to)] ?? d.to as string}</>;
    case "member.removed":
      return <>removed {s} from the workspace</>;
    case "guest.added":
      return <>added {s} to {board} as a guest{d.can_edit === false ? " who can only view" : ""}</>;
    case "guest.access_changed":
      return <>let {s} {d.can_edit ? "edit" : "only view"} {board}</>;
    case "guest.removed":
      return <>took {s} off {board}</>;
    case "board.created":
      return <>created the board {quoted}</>;
    case "board.renamed":
      return <>renamed {String(d.from ?? "a board")} to {quoted}</>;
    case "board.archived":
      return <>archived {quoted}</>;
    case "board.unarchived":
      return <>brought back {quoted} from the archive</>;
    case "board.made_private":
      return <>made {quoted} private</>;
    case "board.made_shared":
      return <>opened {quoted} to the whole workspace</>;
    case "board.trashed":
      return <>moved {quoted} to the trash</>;
    case "board.restored":
      return <>restored {quoted} from the trash</>;
    case "board.deleted":
      return <>deleted {quoted} for good</>;
    case "workspace.renamed":
      return <>renamed the workspace from {String(d.from ?? "")} to {quoted}</>;
    case "integration.added":
      return <>connected {s} to {board}</>;
    case "integration.removed":
      return <>disconnected {s} from {board}</>;
    case "billing.changed": {
      if (d.status === "canceled" || d.plan === "free") return <>moved the workspace to Free</>;
      if (d.cancel_at_period_end) return <>set {s} to end at the close of the billing period</>;
      const every = d.interval === "year" ? "yearly" : d.interval === "month" ? "monthly" : "";
      return <>moved the workspace to {s}{every ? `, billed ${every}` : ""}{d.status === "past_due" ? " (payment overdue)" : ""}</>;
    }
    default:
      return <>{e.action.replace(/[._]/g, " ")} {s}</>;
  }
}
