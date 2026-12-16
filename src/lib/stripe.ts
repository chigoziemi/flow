import "server-only";
import Stripe from "stripe";
import { createAdminClient } from "./supabase/admin";
import type { BillingInterval, PaidPlan, PlanId } from "./plans";
import { PLANS } from "./plans";

/**
 * Stripe for workspace billing. Needs STRIPE_SECRET_KEY (and STRIPE_WEBHOOK_SECRET for the
 * webhook) plus SUPABASE_SECRET_KEY, because only the server may write a workspace's plan.
 * Products and prices are created on first use, found again by their lookup keys.
 */

let client: Stripe | null = null;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  client ??= new Stripe(key, { appInfo: { name: "Flow" } });
  return client;
}

export function billingReady() {
  return Boolean(process.env.STRIPE_SECRET_KEY && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY));
}

const lookupKey = (plan: PaidPlan, interval: BillingInterval) => `flow_${plan}_${interval}`;

/** The Stripe price for a plan, created (with its product) the first time it's needed. */
export async function priceFor(stripe: Stripe, plan: PaidPlan, interval: BillingInterval) {
  const key = lookupKey(plan, interval);
  const found = await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 });
  if (found.data[0]) return found.data[0].id;

  const productId = `flow_${plan}`;
  try {
    await stripe.products.retrieve(productId);
  } catch {
    await stripe.products.create({
      id: productId,
      name: `Flow ${PLANS[plan].name}`,
      description: `${PLANS[plan].blurb} Billed per member.`,
    });
  }
  const price = await stripe.prices.create({
    product: productId,
    currency: "gbp",
    unit_amount: PLANS[plan].price[interval] * 100,
    recurring: { interval },
    lookup_key: key,
    transfer_lookup_key: true,
    tax_behavior: "inclusive",
    metadata: { plan, interval },
  });
  return price.id;
}

/** Which plan and interval a Stripe price stands for. */
export function planOfPrice(price: Stripe.Price | null | undefined): { plan: PlanId; interval: BillingInterval | null } {
  const key = price?.lookup_key ?? "";
  const m = /^flow_(pro|business)_(month|year)$/.exec(key);
  if (m) return { plan: m[1] as PaidPlan, interval: m[2] as BillingInterval };
  const meta = price?.metadata?.plan;
  if (meta === "pro" || meta === "business") {
    return { plan: meta, interval: (price?.recurring?.interval as BillingInterval) ?? null };
  }
  return { plan: "free", interval: null };
}

/** A portal configuration that lets people change their card, see invoices and cancel. */
export async function portalConfiguration(stripe: Stripe) {
  const existing = await stripe.billingPortal.configurations.list({ active: true, limit: 10 });
  const ours = existing.data.find((c) => c.metadata?.app === "flow");
  if (ours) return ours.id;
  const created = await stripe.billingPortal.configurations.create({
    business_profile: { headline: "Manage your Flow subscription" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id", "name"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
    },
    metadata: { app: "flow" },
  });
  return created.id;
}

/** The workspace's Stripe customer, created and remembered the first time. */
export async function customerFor(stripe: Stripe, workspaceId: string, workspaceName: string, email: string | null, userId: string) {
  const admin = createAdminClient();
  if (!admin) throw new Error("Billing isn't set up on this server yet.");
  const { data: row } = await admin
    .from("workspace_billing")
    .select("stripe_customer_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (row?.stripe_customer_id) return row.stripe_customer_id;

  const customer = await stripe.customers.create(
    { name: workspaceName, email: email ?? undefined, metadata: { workspace_id: workspaceId } },
    { idempotencyKey: `flow-customer-${workspaceId}` },
  );
  const { error } = await admin
    .from("workspace_billing")
    .upsert({ workspace_id: workspaceId, stripe_customer_id: customer.id, updated_by: userId }, { onConflict: "workspace_id" });
  if (error) throw new Error(error.message);
  return customer.id;
}

/**
 * Copies a customer's subscription from Stripe into workspace_billing. Stripe is the source of
 * truth, so this is safe to run any number of times (after checkout, from the webhook, on page load).
 */
export async function syncCustomer(stripe: Stripe, customerId: string, actor: string | null = null) {
  const admin = createAdminClient();
  if (!admin) throw new Error("Billing isn't set up on this server yet.");

  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted) return null;
  const workspaceId = customer.metadata?.workspace_id;
  if (!workspaceId) return null;

  const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 10, expand: ["data.items.data.price"] });
  // The live subscription if there is one, else the most recent.
  const rank = (s: Stripe.Subscription) => (["active", "trialing", "past_due"].includes(s.status) ? 2 : s.status === "canceled" ? 0 : 1);
  const sub = [...subs.data].sort((a, b) => rank(b) - rank(a) || b.created - a.created)[0];
  const item = sub?.items.data[0];
  const { plan, interval } = planOfPrice(item?.price);
  const live = sub && ["active", "trialing", "past_due"].includes(sub.status);

  const row = {
    workspace_id: workspaceId,
    stripe_customer_id: customerId,
    stripe_subscription_id: sub?.id ?? null,
    plan: live ? plan : "free",
    billing_interval: live ? interval : null,
    status: sub?.status ?? null,
    seats: item?.quantity ?? null,
    current_period_end: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
    cancel_at_period_end: Boolean(sub?.cancel_at_period_end || sub?.cancel_at),
    updated_by: actor,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("workspace_billing").upsert(row, { onConflict: "workspace_id" });
  if (error) throw new Error(error.message);
  return row;
}

/** Keeps the number of paid seats equal to the workspace's members. */
export async function syncSeats(workspaceId: string) {
  const stripe = getStripe();
  const admin = createAdminClient();
  if (!stripe || !admin) return;
  const { data: bill } = await admin
    .from("workspace_billing")
    .select("stripe_subscription_id, status, seats")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!bill?.stripe_subscription_id || !["active", "trialing", "past_due"].includes(bill.status ?? "")) return;
  const { count } = await admin
    .from("workspace_members")
    .select("user_id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  const seats = Math.max(1, count ?? 1);
  if (seats === bill.seats) return;
  const sub = await stripe.subscriptions.retrieve(bill.stripe_subscription_id);
  const item = sub.items.data[0];
  if (!item) return;
  await stripe.subscriptions.update(sub.id, {
    items: [{ id: item.id, quantity: seats }],
    proration_behavior: "create_prorations",
  });
  await admin.from("workspace_billing").update({ seats }).eq("workspace_id", workspaceId);
}
