import assert from 'node:assert/strict';
import { FEATURE_FLAG_DEFAULTS, FEATURE_FLAG_ENVIRONMENT, normalizeFlags } from './featureFlags.js';

assert.equal(FEATURE_FLAG_DEFAULTS.premium_checkout_enabled, true);
assert.equal(normalizeFlags([{ key: 'premium_checkout_enabled', enabled: false }, { key: 'unknown', enabled: false }, { key: 'analytics_enabled', enabled: 'yes' }]).premium_checkout_enabled, false);
assert.equal(normalizeFlags([{ key: 'unknown', enabled: false }]).analytics_enabled, true);
assert.ok(['sandbox', 'production'].includes(FEATURE_FLAG_ENVIRONMENT));
console.log('feature flags safety tests passed');
