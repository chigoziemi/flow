import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { WorkspaceUsage } from "@/lib/plans";
import { billingReady } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";
import { BillingView } from "./billing-view";

export const metadata: Metadata = { title: "Plan and billing" };

export default function BillingPage({ params }: PageProps<"/workspaces/[workspaceId]/billing">) {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-paper" />}>
          <BillingLoader params={params} />
        </Suspense>
      </div>
    </div>
  );
}

async function BillingLoader({ params }: { params: PageProps<"/workspaces/[workspaceId]/billing">["params"] }) {
  const { workspaceId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) notFound();

  const [{ data: membership }, { data: usage, error }] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role, workspaces(name)")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.rpc("workspace_usage", { p_workspace: workspaceId }),
  ]);
  if (!membership || error || !usage) notFound();

  return (
    <BillingView
      workspaceId={workspaceId}
      workspaceName={membership.workspaces?.name ?? "Workspace"}
      canManage={membership.role === "owner" || membership.role === "admin"}
      usage={usage as unknown as WorkspaceUsage}
      ready={billingReady()}
    />
  );
}
