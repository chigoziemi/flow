"use client";

import { Check, CircleAlert } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import {
  type BillingInterval,
  formatPrice,
  type PaidPlan,
  PLAN_ORDER,
  type PlanId,
  PLANS,
  type WorkspaceUsage,
} from "@/lib/plans";
import { choosePlan, openPortal, refreshBilling } from "./actions";
import { HelpLink } from "@/components/help/help-link";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function BillingView({
  workspaceId,
  workspaceName,
  canManage,
  usage,
  ready,
}: {
  workspaceId: string;
  workspaceName: string;
  canManage: boolean;
  usage: WorkspaceUsage;
  ready: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [interval, setPeriod] = useState<BillingInterval>(usage.interval ?? "month");
  const [pending, start] = useTransition();
  const [busyPlan, setBusyPlan] = useState<PlanId | "portal" | null>(null);
  const [finishing, setFinishing] = useState(() => Boolean(params.get("checkout")));
  const synced = useRef(false);

  // Back from Stripe: copy the new subscription over now rather than waiting for the webhook.
  useEffect(() => {
    const checkout = params.get("checkout");
    const portal = params.get("synced");
    if (synced.current || (!checkout && !portal) || !canManage) return;
    synced.current = true;
    void refreshBilling(workspaceId, checkout ?? undefined).then((res) => {
      if ("error" in res) toast(res.error);
      else if (checkout) toast("Thanks: your plan is updated.");
      setFinishing(false);
      router.replace(`/workspaces/${workspaceId}/billing`);
      router.refresh();
    });
  }, [params, workspaceId, canManage, router, toast]);

  function go(plan: PaidPlan) {
    setBusyPlan(plan);
    start(async () => {
      const res = await choosePlan(workspaceId, plan, interval);
      if ("error" in res) {
        toast(res.error);
        setBusyPlan(null);
      } else if ("url" in res) {
        window.location.assign(res.url);
      } else {
        toast(`You're now on ${PLANS[plan].name}.`);
        setBusyPlan(null);
        router.refresh();
      }
    });
  }

  function portal() {
    setBusyPlan("portal");
    start(async () => {
      const res = await openPortal(workspaceId);
      if ("error" in res) {
        toast(res.error);
        setBusyPlan(null);
      } else if ("url" in res) {
        window.location.assign(res.url);
      }
    });
  }

  const current = usage.plan;
  const currentInterval = usage.interval;

  return (
    <>
      <p className="text-sm text-grey">{workspaceName}</p>
      <h1 className="font-serif text-4xl">Plan and billing</h1>
      <p className="mt-1 text-grey">
        Plans are per workspace and charged per member. You&apos;re on <strong className="text-ink">{PLANS[current].name}</strong>
        {currentInterval && current !== "free" ? `, billed ${currentInterval === "year" ? "yearly" : "monthly"}` : ""}.{" "}
        <HelpLink article="plans-and-billing">How plans work</HelpLink>
      </p>

      {finishing && (
        <p role="status" className="mt-6 rounded-md bg-ochre-tint px-4 py-3 text-sm">
          Finishing your upgrade…
        </p>
      )}
      {!ready && canManage && (
        <p className="mt-6 flex items-start gap-2 rounded-md bg-wash px-4 py-3 text-sm text-grey">
          <CircleAlert size={16} className="mt-0.5 shrink-0" />
          Billing isn&apos;t switched on for this server yet, so plans can&apos;t be bought here.
        </p>
      )}
      {usage.status === "past_due" && (
        <p className="mt-6 flex items-start gap-2 rounded-md bg-oxblood/10 px-4 py-3 text-sm text-oxblood">
          <CircleAlert size={16} className="mt-0.5 shrink-0" />
          The last payment didn&apos;t go through. Update the card in Manage billing to keep {PLANS[current].name}.
        </p>
      )}
      {usage.cancel_at_period_end && usage.current_period_end && current !== "free" && (
        <p className="mt-6 flex items-start gap-2 rounded-md bg-wash px-4 py-3 text-sm">
          <CircleAlert size={16} className="mt-0.5 shrink-0" />
          {PLANS[current].name} ends on {DAY.format(new Date(usage.current_period_end))}, when this workspace moves to Free.
          {canManage && " You can keep it from Manage billing."}
        </p>
      )}

      <section aria-labelledby="usage-title" className="mt-8 grid gap-3 sm:grid-cols-2">
        <h2 id="usage-title" className="sr-only">
          Usage
        </h2>
        <Meter label="Members" used={usage.members} max={usage.max_members} />
        <Meter label="Boards" used={usage.boards} max={usage.max_boards} note="Boards in the trash don't count." />
      </section>

      <div className="mt-10 flex flex-wrap items-center gap-4">
        <h2 className="font-medium">Plans</h2>
        <div className="flex rounded-md border border-line p-0.5 text-sm" role="group" aria-label="Billing period">
          {(["month", "year"] as const).map((i) => (
            <button
              key={i}
              type="button"
              aria-pressed={interval === i}
              onClick={() => setPeriod(i)}
              className={`rounded px-3 py-1 ${interval === i ? "bg-ink text-paper" : "hover:bg-wash"}`}
            >
              {i === "month" ? "Monthly" : "Yearly · 2 months free"}
            </button>
          ))}
        </div>
        {canManage && usage.subscribed && (
          <button
            type="button"
            onClick={portal}
            disabled={pending}
            className="ml-auto rounded-md border border-line bg-paper px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50"
          >
            {busyPlan === "portal" ? "Opening…" : "Manage billing"}
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((id) => {
          const plan = PLANS[id];
          const isCurrent = id === current && (id === "free" || currentInterval === interval);
          const sameTierOtherInterval = id === current && id !== "free" && currentInterval !== interval;
          let action: React.ReactNode = null;
          if (isCurrent) {
            action = <p className="rounded-md bg-wash px-3 py-2 text-center text-sm font-medium">Your plan</p>;
          } else if (id === "free") {
            action = canManage && usage.subscribed ? (
              <button type="button" onClick={portal} disabled={pending} className="w-full rounded-md border border-line px-3 py-2 text-sm hover:border-ink disabled:opacity-50">
                Cancel in Manage billing
              </button>
            ) : null;
          } else if (canManage) {
            const higher = PLAN_ORDER.indexOf(id) > PLAN_ORDER.indexOf(current);
            const label = sameTierOtherInterval
              ? `Switch to ${interval === "year" ? "yearly" : "monthly"}`
              : higher
                ? `Upgrade to ${plan.name}`
                : `Switch to ${plan.name}`;
            action = (
              <button
                type="button"
                onClick={() => go(id as PaidPlan)}
                disabled={pending || !ready}
                className={`w-full rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50 ${
                  higher ? "bg-black text-cream hover:opacity-90" : "border border-line hover:border-ink"
                }`}
              >
                {busyPlan === id ? "One moment…" : label}
              </button>
            );
          }
          return (
            <article
              key={id}
              aria-label={plan.name}
              className={`flex flex-col rounded-lg border bg-paper p-5 ${id === current ? "border-ink" : "border-line"}`}
            >
              <h3 className="font-serif text-2xl">{plan.name}</h3>
              <p className="text-sm text-grey">{plan.blurb}</p>
              <p className="mt-4">
                <span className="font-serif text-4xl">{formatPrice(id, interval)}</span>
                <span className="text-sm text-grey">
                  {id === "free" ? " forever" : ` per member / ${interval === "year" ? "year" : "month"}`}
                </span>
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check size={16} className="mt-0.5 shrink-0 text-ochre" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-5 min-h-10">{action}</div>
            </article>
          );
        })}
      </div>

      {!canManage && (
        <p className="mt-6 text-sm text-grey">Ask a workspace owner or admin to change the plan.</p>
      )}
      {current !== "free" && usage.seats !== null && (
        <p className="mt-6 text-sm text-grey">
          Paying for {usage.seats} {usage.seats === 1 ? "member" : "members"}
          {usage.current_period_end && !usage.cancel_at_period_end
            ? `, renews on ${DAY.format(new Date(usage.current_period_end))}`
            : ""}
          . Seats follow your member count, and changes are prorated. Guests are free.
        </p>
      )}
    </>
  );
}

function Meter({ label, used, max, note }: { label: string; used: number; max: number | null; note?: string }) {
  const full = max !== null && used >= max;
  return (
    <div className="rounded-lg border border-line bg-paper p-4">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-grey">
          <span className="text-ink">{used}</span> {max === null ? "· unlimited" : `of ${max}`}
        </span>
      </div>
      {max !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden>
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.min(100, (used / max) * 100)}%`, background: full ? "var(--label-oxblood)" : "var(--label-sage)" }}
          />
        </div>
      )}
      {full && <p className="mt-2 text-xs text-oxblood">Limit reached on Free.</p>}
      {note && !full && <p className="mt-2 text-xs text-grey">{note}</p>}
    </div>
  );
}
