import { supabase } from '../auth/supabaseClient.js';
import { isFeatureEnabled } from './featureFlags.js';

export const ANALYTICS_CONSENT_KEY = 'nexora:analytics-consent';
export const ANALYTICS_EVENTS = new Set([
  'app_launch', 'sign_in', 'sign_out', 'screen_viewed', 'search_performed',
  'playback_started', 'playback_completed', 'playback_error', 'premium_viewed',
  'premium_checkout_started', 'premium_entitlement_detected',
]);
const PROPERTY_KEYS = new Set([
  'platform', 'app_version', 'content_type', 'playback_type', 'screen',
  'error_category', 'duration_bucket', 'result_count_bucket', 'plan', 'environment',
]);
const BLOCKED = /password|token|secret|credential|stream|playlist|url|email|header|query|message|stack/i;

export function analyticsConsentEnabled(storage = globalThis.localStorage) {
  try { return storage?.getItem(ANALYTICS_CONSENT_KEY) === 'on'; } catch { return false; }
}
export function setAnalyticsConsent(enabled, storage = globalThis.localStorage) {
  try { storage?.setItem(ANALYTICS_CONSENT_KEY, enabled ? 'on' : 'off'); } catch { /* privacy default remains off */ }
}
export function sanitizeAnalyticsProperties(properties = {}) {
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return {};
  return Object.fromEntries(Object.entries(properties).filter(([key, value]) => (
    PROPERTY_KEYS.has(key) && !BLOCKED.test(key) && ['string', 'number', 'boolean'].includes(typeof value)
  )).map(([key, value]) => [key, String(value).slice(0, 80)]));
}
export async function trackAnalytics(eventName, properties = {}, { userId = null, platform = 'desktop', appVersion = '' } = {}) {
  if (!analyticsConsentEnabled() || !isFeatureEnabled('analytics_enabled') || !ANALYTICS_EVENTS.has(eventName) || !supabase || !userId) return { skipped: true };
  const payload = { user_id: userId, event_name: eventName, platform: String(platform).slice(0, 30), app_version: String(appVersion).slice(0, 30), properties: sanitizeAnalyticsProperties(properties) };
  try { const { error } = await supabase.functions.invoke('analytics-ingest', { body: payload }); return error ? { skipped: true } : { sent: true }; } catch { return { skipped: true }; }
}
