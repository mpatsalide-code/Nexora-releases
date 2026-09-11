import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const EVENTS = new Set(["app_launch","sign_in","sign_out","screen_viewed","search_performed","playback_started","playback_completed","playback_error","premium_viewed","premium_checkout_started","premium_entitlement_detected"]);
const PROPS = new Set(["platform","app_version","content_type","playback_type","screen","error_category","duration_bucket","result_count_bucket","plan","environment"]);
const BLOCKED = /password|token|secret|credential|stream|playlist|url|email|header|query|message|stack/i;
const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };
const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });
  const url = Deno.env.get("SUPABASE_URL"); const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json(503, { error: "Analytics is not configured." });
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!token) return json(401, { error: "Authentication is required." });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); const identity = await admin.auth.getUser(token); if (identity.error || !identity.data.user) return json(401, { error: "Session is invalid or expired." });
  let body: any; try { body = await request.json(); } catch { return json(400, { error: "Invalid JSON." }); }
  const eventName = typeof body?.event_name === "string" ? body.event_name : ""; if (!EVENTS.has(eventName)) return json(400, { error: "Unsupported analytics event." });
  const properties = body?.properties && typeof body.properties === "object" && !Array.isArray(body.properties) ? Object.fromEntries(Object.entries(body.properties).filter(([k, v]) => PROPS.has(k) && !BLOCKED.test(k) && ["string","number","boolean"].includes(typeof v)).map(([k,v]) => [k, String(v).slice(0,80)])) : {};
  const result = await admin.from("app_events").insert({ user_id: identity.data.user.id, event_name: eventName, platform: String(body.platform || "desktop").slice(0,30), app_version: String(body.app_version || "").slice(0,30), properties });
  return result.error ? json(400, { error: "Analytics event rejected." }) : json(200, { ok: true });
});
