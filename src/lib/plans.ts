/** Flow's plans. Shared by the server (Stripe) and the client (billing page, limit messages). */

export type PlanId = "free" | "pro" | "business";
export type PaidPlan = Exclude<PlanId, "free">;
export type BillingInterval = "month" | "year";

export const FREE_LIMITS = { members: 3, boards: 5 } as const;

export const PLANS: Record<
  PlanId,
  { name: string; blurb: string; price: Record<BillingInterval, number>; features: string[] }
> = {
  free: {
    name: "Free",
    blurb: "For trying Flow with a small team.",
    price: { month: 0, year: 0 },
    features: [`Up to ${FREE_LIMITS.members} members`, `Up to ${FREE_LIMITS.boards} boards`, "Every view, automation and column type"],
  },
  pro: {
    name: "Pro",
    blurb: "For teams running their work in Flow.",
    price: { month: 8, year: 80 },
    features: ["Unlimited members and boards", "Everything in Free", "Guests, private boards and dashboards"],
  },
  business: {
    name: "Business",
    blurb: "For teams connecting Flow to other tools.",
    price: { month: 16, year: 160 },
    features: ["Everything in Pro", "REST API, webhooks and Slack", "Workspace audit log"],
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "pro", "business"];

/** Per member, in pounds, as shown: "£8" a month or "£80" a year. */
export function formatPrice(plan: PlanId, interval: BillingInterval) {
  return `£${PLANS[plan].price[interval]}`;
}

/** The plan and usage of one workspace (public.workspace_usage). */
export type WorkspaceUsage = {
  plan: PlanId;
  members: number;
  boards: number;
  max_members: number | null;
  max_boards: number | null;
  status: string | null;
  interval: BillingInterval | null;
  seats: number | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  subscribed: boolean;
};

/** Turns the database's plan errors into sentences; other messages pass through. */
export function planMessage(message: string | undefined | null) {
  if (!message) return message ?? "";
  if (message.includes("plan_limit_boards")) {
    return `Free workspaces can have up to ${FREE_LIMITS.boards} boards. Upgrade to Pro for unlimited boards, or move one to the trash.`;
  }
  if (message.includes("plan_limit_members")) {
    return `Free workspaces can have up to ${FREE_LIMITS.members} members. Upgrade to Pro to invite more people.`;
  }
  if (message.includes("plan_required")) {
    return "This needs the Business plan for this workspace.";
  }
  return message;
}
