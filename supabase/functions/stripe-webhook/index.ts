import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@18.5.0";

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function toIso(timestamp?: number | null) {
  return timestamp ? new Date(timestamp * 1000).toISOString() : null;
}

function subscriptionIdFromInvoice(invoice: any): string | null {
  const direct = invoice?.subscription;
  if (typeof direct === "string") return direct;
  if (direct?.id) return direct.id;
  const nested = invoice?.parent?.subscription_details?.subscription;
  if (typeof nested === "string") return nested;
  if (nested?.id) return nested.id;
  return null;
}

async function subscriptionFromEvent(event: Stripe.Event, stripe: Stripe): Promise<Stripe.Subscription | null> {
  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted" ||
    event.type === "customer.subscription.paused" ||
    event.type === "customer.subscription.resumed"
  ) {
    return event.data.object as Stripe.Subscription;
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const subscription = session.subscription;
    const id = typeof subscription === "string" ? subscription : subscription?.id;
    return id ? await stripe.subscriptions.retrieve(id) : null;
  }

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const id = subscriptionIdFromInvoice(event.data.object);
    return id ? await stripe.subscriptions.retrieve(id) : null;
  }

  return null;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return response(405, { error: "Method not allowed." });

  const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!stripeSecretKey || !webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return response(503, { error: "Webhook is not configured." });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return response(400, { error: "Missing Stripe signature." });

  const rawBody = await request.text();
  const stripe = new Stripe(stripeSecretKey, { maxNetworkRetries: 2 });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
  } catch {
    return response(400, { error: "Invalid Stripe signature." });
  }

  const supportedEvents = new Set([
    "checkout.session.completed",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "customer.subscription.paused",
    "customer.subscription.resumed",
    "invoice.paid",
    "invoice.payment_failed",
  ]);
  if (!supportedEvents.has(event.type)) return response(200, { received: true });

  let subscription: Stripe.Subscription | null;
  try {
    subscription = await subscriptionFromEvent(event, stripe);
  } catch {
    return response(502, { error: "Subscription state could not be retrieved." });
  }
  if (!subscription) return response(200, { received: true });

  const metadata = subscription.metadata || {};
  const userId = metadata.user_id || metadata.userId;
  if (!userId) return response(400, { error: "Subscription is missing its Nexora user identifier." });

  const planId = metadata.plan_id || null;
  if (planId && !["premium_weekly", "premium_monthly", "premium_annual"].includes(planId)) {
    return response(400, { error: "Subscription contains an unsupported Nexora plan." });
  }

  const environment = event.livemode ? "live" : "sandbox";
  const metadataEnvironment = metadata.environment;
  if (metadataEnvironment && metadataEnvironment !== environment) {
    return response(400, { error: "Subscription environment does not match the Stripe event." });
  }

  const firstItem = subscription.items.data[0];
  if (!firstItem?.price?.id) return response(400, { error: "Subscription is missing its price." });

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (userError || !userData.user?.id) {
    return response(400, { error: "Subscription references an unknown Nexora user." });
  }

  const customerId = typeof subscription.customer === "string"
    ? subscription.customer
    : subscription.customer?.id;
  if (!customerId) return response(400, { error: "Subscription is missing its customer." });

  const productId = typeof firstItem.price.product === "string"
    ? firstItem.price.product
    : firstItem.price.product?.id || null;

  const { data: processResult, error: processError } = await supabaseAdmin.rpc(
    "process_stripe_subscription_event_v2",
    {
      p_event_id: event.id,
      p_event_type: event.type,
      p_event_created: event.created,
      p_livemode: event.livemode,
      p_user_id: userId,
      p_plan_id: planId,
      p_status: subscription.status,
      p_price_id: firstItem.price.id,
      p_product_id: productId,
      p_environment: environment,
      p_stripe_customer_id: customerId,
      p_stripe_subscription_id: subscription.id,
      p_current_period_start: toIso((firstItem as any).current_period_start),
      p_current_period_end: toIso((firstItem as any).current_period_end),
      p_cancel_at_period_end: subscription.cancel_at_period_end,
    },
  );

  if (processError) return response(500, { error: "Subscription state could not be stored." });
  return response(200, { received: true, result: processResult?.result || "processed" });
});
