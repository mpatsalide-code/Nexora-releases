import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@18.5.0";

const allowedOrigins = new Set(["https://nexora-player.xyz", "https://www.nexora-player.xyz"]);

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

function isSubscriptionManageable(row: {
  status?: string | null;
  current_period_end?: string | null;
} | null) {
  if (!row) return false;
  const periodEndOk = !row.current_period_end || new Date(row.current_period_end) > new Date();
  return (
    (["active", "trialing", "past_due"].includes(row.status || "") && periodEndOk) ||
    (row.status === "canceled" && Boolean(row.current_period_end) && periodEndOk)
  );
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
  if (authError || !user?.id) return jsonResponse(origin, 401, { error: "The session is invalid or expired." });

  const environment = stripeSecretKey.startsWith("sk_live_") ? "live" : "sandbox";
  const { data: subscription, error: subscriptionError } = await supabaseAdmin
    .from("subscriptions")
    .select("stripe_customer_id, status, current_period_end")
    .eq("user_id", user.id)
    .eq("environment", environment)
    .not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (subscriptionError) return jsonResponse(origin, 500, { error: "Subscription details are unavailable." });
  if (!subscription?.stripe_customer_id || !isSubscriptionManageable(subscription)) {
    return jsonResponse(origin, 404, { error: "No active subscription is available to manage." });
  }

  const siteUrl = (Deno.env.get("NEXORA_SITE_URL") || "https://nexora-player.xyz").replace(/\/$/, "");
  const stripe = new Stripe(stripeSecretKey, { maxNetworkRetries: 2 });
  try {
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripe_customer_id,
      return_url: `${siteUrl}/pricing?portal=return`,
    });
    return portalSession.url
      ? jsonResponse(origin, 200, { url: portalSession.url })
      : jsonResponse(origin, 502, { error: "The billing portal could not be opened." });
  } catch {
    return jsonResponse(origin, 502, { error: "The billing portal could not be opened." });
  }
});
