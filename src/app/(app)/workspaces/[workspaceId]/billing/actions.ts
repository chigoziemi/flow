"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { BillingInterval, PaidPlan } from "@/lib/plans";
import { billingReady, customerFor, getStripe, portalConfiguration, priceFor, syncCustomer } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result = { error: string } | { url: string } | { ok: true };

/** Owners and admins manage billing. Checked with the person's own session. */
async function manager(workspaceId: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;
  const { data } = await supabase
    .from("workspace_members")
    .select("role, workspaces(name)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data || (data.role !== "owner" && data.role !== "admin")) return null;
  const email = typeof claims.claims.email === "string" ? claims.claims.email : null;
  return { userId, email, workspaceName: data.workspaces?.name ?? "Workspace" };
}

async function origin() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

function stripeMessage(e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  console.error("Billing error:", message);
  return `Stripe couldn't do that: ${message}`;
}

const NOT_READY = "Billing isn't switched on for this server yet. Add the Stripe keys first.";

/**
 * Upgrades, or switches plan. A workspace without a live subscription goes to Stripe Checkout;
 * one that already pays is switched straight away, with the difference prorated.
 */
export async function choosePlan(workspaceId: string, plan: PaidPlan, interval: BillingInterval): Promise<Result> {
  if (plan !== "pro" && plan !== "business") return { error: "Choose a plan." };
  if (interval !== "month" && interval !== "year") return { error: "Choose monthly or yearly." };
  const me = await manager(workspaceId);
  if (!me) return { error: "Only workspace owners and admins can change the plan." };
  const stripe = getStripe();
  const admin = createAdminClient();
  if (!stripe || !admin || !billingReady()) return { error: NOT_READY };

  try {
    const price = await priceFor(stripe, plan, interval);
    const { count } = await admin
      .from("workspace_members")
      .select("user_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId);
    const seats = Math.max(1, count ?? 1);

    const { data: bill } = await admin
      .from("workspace_billing")
      .select("stripe_customer_id, stripe_subscription_id, status")
      .eq("workspace_id", workspaceId)
      .maybeSingle();

    if (bill?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(bill.status ?? "")) {
      const sub = await stripe.subscriptions.retrieve(bill.stripe_subscription_id);
      const item = sub.items.data[0];
      await stripe.subscriptions.update(sub.id, {
        items: [{ id: item.id, price, quantity: seats }],
        proration_behavior: "create_prorations",
        cancel_at_period_end: false,
        metadata: { workspace_id: workspaceId },
      });
      await syncCustomer(stripe, sub.customer as string, me.userId);
      revalidatePath("/", "layout");
      return { ok: true };
    }

    const customer = await customerFor(stripe, workspaceId, me.workspaceName, me.email, me.userId);
    const base = await origin();
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: workspaceId,
      line_items: [{ price, quantity: seats }],
      subscription_data: { metadata: { workspace_id: workspaceId } },
      metadata: { workspace_id: workspaceId },
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      customer_update: { address: "auto", name: "auto" },
      success_url: `${base}/workspaces/${workspaceId}/billing?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/workspaces/${workspaceId}/billing`,
    });
    if (!session.url) return { error: "Stripe didn't return a checkout page." };
    return { url: session.url };
  } catch (e) {
    return { error: stripeMessage(e) };
  }
}

/** Stripe's own page for cards, invoices and cancelling. */
export async function openPortal(workspaceId: string): Promise<Result> {
  const me = await manager(workspaceId);
  if (!me) return { error: "Only workspace owners and admins can manage billing." };
  const stripe = getStripe();
  const admin = createAdminClient();
  if (!stripe || !admin) return { error: NOT_READY };
  const { data: bill } = await admin
    .from("workspace_billing")
    .select("stripe_customer_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!bill?.stripe_customer_id) return { error: "This workspace hasn't been billed yet." };
  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: bill.stripe_customer_id,
      configuration: await portalConfiguration(stripe),
      return_url: `${await origin()}/workspaces/${workspaceId}/billing?synced=1`,
    });
    return { url: session.url };
  } catch (e) {
    return { error: stripeMessage(e) };
  }
}

/**
 * Brings the plan up to date from Stripe: after checkout (so the upgrade shows at once, even
 * before the webhook arrives) and on return from the billing portal.
 */
export async function refreshBilling(workspaceId: string, checkoutSession?: string): Promise<Result> {
  const me = await manager(workspaceId);
  if (!me) return { error: "Only workspace owners and admins can manage billing." };
  const stripe = getStripe();
  const admin = createAdminClient();
  if (!stripe || !admin) return { error: NOT_READY };
  try {
    let customer: string | null = null;
    if (checkoutSession) {
      const session = await stripe.checkout.sessions.retrieve(checkoutSession);
      if (session.client_reference_id !== workspaceId) return { error: "That checkout belongs to another workspace." };
      customer = typeof session.customer === "string" ? session.customer : (session.customer?.id ?? null);
    } else {
      const { data: bill } = await admin
        .from("workspace_billing")
        .select("stripe_customer_id")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      customer = bill?.stripe_customer_id ?? null;
    }
    if (customer) await syncCustomer(stripe, customer, me.userId);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { error: stripeMessage(e) };
  }
}
