import type Stripe from "stripe";
import { getStripe, syncCustomer, syncSeats } from "@/lib/stripe";

/**
 * Stripe's webhook. Every event we listen for just re-reads the customer's subscription from
 * Stripe and copies it over, so events arriving late, twice or out of order do no harm.
 * Endpoint events: checkout.session.completed, customer.subscription.created / updated / deleted.
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return new Response("Billing isn't configured.", { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature.", { status: 400 });
  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return new Response("Invalid signature.", { status: 400 });
  }

  let customer: string | null = null;
  switch (event.type) {
    case "checkout.session.completed": {
      const c = event.data.object.customer;
      customer = typeof c === "string" ? c : (c?.id ?? null);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const c = event.data.object.customer;
      customer = typeof c === "string" ? c : c.id;
      break;
    }
    default:
      return Response.json({ received: true, ignored: event.type });
  }

  if (customer) {
    try {
      const row = await syncCustomer(stripe, customer);
      // A new subscription is charged for the members at checkout; catch up if people joined since.
      if (row && event.type === "customer.subscription.created") await syncSeats(row.workspace_id);
    } catch (e) {
      console.error("Stripe webhook sync failed", e);
      return new Response("Sync failed.", { status: 500 }); // Stripe retries
    }
  }
  return Response.json({ received: true });
}
