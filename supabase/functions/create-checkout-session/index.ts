import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@18.5.0";

const allowedOrigins = new Set(["https://nexora-player.xyz", "https://www.nexora-player.xyz"]);
const planEnvironmentKeys: Record<string, string> = {
  premium_weekly: "STRIPE_PRICE_WEEKLY",
  premium_monthly: "STRIPE_PRICE_MONTHLY",
  premium_annual: "STRIPE_PRICE_ANNUAL",
};

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    ...(origin && allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    Vary: "Origin",
  };
}

function jsonResponse(origin: string | null, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(origin) },
  });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins.has(origin)) return jsonResponse(origin, 403, { error: "Origin is not allowed." });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "POST") return jsonResponse(origin, 405, { error: "Method not allowed." });

  const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!stripeSecretKey || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse(origin, 503, { error: "Payments are not configured." });
  }

  const authorization = request.headers.get("authorization") || "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "");
  if (!accessToken) return jsonResponse(origin, 401, { error: "Authentication is required." });

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  const user = authData.user;
  if (authError || !user?.id || !user.email) {
    return jsonResponse(origin, 401, { error: "The session is invalid or expired." });
  }

  let body: { planId?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse(origin, 400, { error: "Request body must be valid JSON." });
  }

  const priceEnvironmentKey = planEnvironmentKeys[String(body.planId || "")];
  const priceId = priceEnvironmentKey ? Deno.env.get(priceEnvironmentKey) : null;
  if (!priceEnvironmentKey) return jsonResponse(origin, 400, { error: "Unknown plan selected." });
  if (!priceId) return jsonResponse(origin, 503, { error: "The selected plan is not configured." });

  const stripe = new Stripe(stripeSecretKey, { maxNetworkRetries: 2 });
  const environment = stripeSecretKey.startsWith("sk_live_") ? "live" : "sandbox";
  const { data: existingSubscription } = await supabaseAdmin
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .eq("environment", environment)
    .not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const siteUrl = (Deno.env.get("NEXORA_SITE_URL") || "https://nexora-player.xyz").replace(/\/$/, "");
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    ...(existingSubscription?.stripe_customer_id
      ? { customer: existingSubscription.stripe_customer_id }
      : { customer_email: user.email }),
    client_reference_id: user.id,
    metadata: { user_id: user.id, plan_id: String(body.planId), environment },
    subscription_data: { metadata: { user_id: user.id, plan_id: String(body.planId), environment } },
    success_url: `${siteUrl}/pricing?checkout=success`,
    cancel_url: `${siteUrl}/pricing?checkout=cancelled`,
  });

  return jsonResponse(origin, 200, { url: session.url });
});
