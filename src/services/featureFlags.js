import { supabase } from '../auth/supabaseClient.js';
export const FEATURE_FLAG_KEYS = new Set(['premium_checkout_enabled','analytics_enabled']);
export const FEATURE_FLAG_DEFAULTS = { premium_checkout_enabled: true, analytics_enabled: true };
const runtimeEnv = import.meta.env || {};
export const FEATURE_FLAG_ENVIRONMENT = runtimeEnv.PROD ? 'production' : 'sandbox';
const TTL = 5 * 60 * 1000; let cache = { values: { ...FEATURE_FLAG_DEFAULTS }, expiresAt: 0, promise: null };
export function normalizeFlags(rows) { const values = { ...FEATURE_FLAG_DEFAULTS }; for (const row of Array.isArray(rows) ? rows : []) if (FEATURE_FLAG_KEYS.has(row?.key) && typeof row.enabled === 'boolean') values[row.key] = row.enabled; return values; }
export async function refreshFlags() { if (cache.promise) return cache.promise; cache.promise = (async () => { try { const result = await Promise.race([supabase?.from('feature_flags').select('key,enabled').eq('environment', FEATURE_FLAG_ENVIRONMENT), new Promise((resolve) => setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 2500))]); if (!result?.error) cache = { values: normalizeFlags(result.data), expiresAt: Date.now() + TTL, promise: null }; else cache.promise = null; } catch { cache.promise = null; } return cache.values; })(); return cache.promise; }
export function getFlags() { if (Date.now() >= cache.expiresAt) void refreshFlags(); return cache.values; }
export function isFeatureEnabled(key) { return FEATURE_FLAG_KEYS.has(key) ? getFlags()[key] !== false : false; }
