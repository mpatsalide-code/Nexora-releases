import { isSupabaseConfigured, supabase } from '../auth/supabaseClient.js';
import { normalizePremiumPlanId } from './premiumPlanLabels.js';
import { isSubscriptionRowActive } from './subscriptionStatus.js';

// Mirrors Lovable's isPremium spec exactly: active/trialing/past_due count as
// premium as long as the current period hasn't lapsed, and a canceled
// subscription still counts until its paid-through date passes.
async function fetchLatestSubscriptionRow(userId, environment) {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('status, plan_id, price_id, product_id, environment, current_period_end, cancel_at_period_end, stripe_subscription_id')
    .eq('user_id', userId)
    .eq('environment', environment)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Prefers a real 'live' subscription row over a 'sandbox' one. Stripe live
// mode is now active, so real users get environment='live' rows; sandbox
// rows still resolve correctly too (manually-granted/admin-panel test
// subscriptions, or anything left over from pre-launch testing).
async function fetchBestSubscriptionRow(userId) {
  const liveRow = await fetchLatestSubscriptionRow(userId, 'live');
  if (isSubscriptionRowActive(liveRow)) return liveRow;
  const sandboxRow = await fetchLatestSubscriptionRow(userId, 'sandbox');
  if (isSubscriptionRowActive(sandboxRow)) return sandboxRow;
  const paidRow = liveRow || sandboxRow || null;
  const { data: manualRows, error } = await supabase
    .from('manual_premium_entitlements')
    .select('id, plan_id, starts_at, expires_at, status')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(10);
  if (error && error.code !== '42P01') throw error;
  const now = Date.now();
  const manualRow = (manualRows || []).find((row) => Date.parse(row.starts_at) <= now && (!row.expires_at || Date.parse(row.expires_at) > now));
  if (!paidRow && manualRow) return { ...manualRow, environment: 'manual', current_period_end: manualRow.expires_at, manual: true };
  return paidRow || (manualRow ? { ...manualRow, environment: 'manual', current_period_end: manualRow.expires_at, manual: true } : null);
}

const MIN_SYNC_INTERVAL_MS = 30_000;
let lastSyncAttemptAt = 0;

// Fetches this user's current Stripe subscription status from Supabase and
// writes it into local settings so hasActiveNexoraPlusPackage() picks it up.
// `plusActive` (a plain boolean) is what actually drives that check — the
// raw status string is intentionally not routed through
// nexoraPlusPackage.status's ACTIVE_NEXORA_PLUS_STATES matching in
// userDataService.js, since that set doesn't include 'past_due' or
// 'canceled', both of which isRowActive() above can still correctly count as
// premium (period-end aware). Call this on app/account load and whenever the
// Upgrade to Premium modal opens (including right after a checkout attempt),
// since nothing else tells the app a browser-based Stripe payment finished.
// Stamps lastSyncAttemptAt so syncSubscriptionStatusThrottled (below) knows
// a sync just happened here and skips a redundant one.
export async function syncSubscriptionStatus(userId, updateSettings) {
  if (!isSupabaseConfigured || !supabase || !userId) return;
  lastSyncAttemptAt = Date.now();

  let row = null;
  try {
    row = await fetchBestSubscriptionRow(userId);
  } catch (error) {
    console.error('Nexora subscription sync: failed to fetch subscription status:', error);
    return;
  }

  const isPremium = isSubscriptionRowActive(row);
  updateSettings({
    plusActive: isPremium,
    nexoraPlusPackage: row ? {
      status: row.status,
      environment: row.environment,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: row.cancel_at_period_end ?? null,
      stripeSubscriptionId: row.stripe_subscription_id || null,
    } : null,
    nexoraPlusPlanId: normalizePremiumPlanId(row?.plan_id),
  });
}

// For call sites that can fire frequently/redundantly — currently just the
// window-focus listener in HomeDashboard, which fires on every alt-tab back
// into the app, not just the "returned from a Stripe checkout tab" case this
// exists for. Skips the query entirely if any sync (throttled or not) ran
// anywhere in the last MIN_SYNC_INTERVAL_MS, so rapid refocusing can't
// hammer Supabase, while still catching a real post-checkout return within a
// reasonable window. Call sites that are already infrequent and intentional
// (app load, Account mount, Upgrade modal open) should keep calling
// syncSubscriptionStatus directly, unthrottled — in particular the modal-open
// site is the most likely "just paid" moment and shouldn't risk being
// silently skipped here.
export async function syncSubscriptionStatusThrottled(userId, updateSettings) {
  if (Date.now() - lastSyncAttemptAt < MIN_SYNC_INTERVAL_MS) return;
  await syncSubscriptionStatus(userId, updateSettings);
}
