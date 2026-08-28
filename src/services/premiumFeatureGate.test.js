import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPremiumFeatureContext,
  isPremiumFeatureEnabled,
  isPremiumOnlySection,
} from './premiumFeatureGate.js';

test('Premium-only sections map to one contextual upgrade experience', () => {
  assert.equal(isPremiumOnlySection('search'), true);
  assert.equal(isPremiumOnlySection('favorites'), true);
  assert.equal(isPremiumOnlySection('downloads'), true);
  assert.equal(isPremiumOnlySection('movie'), false);
  assert.equal(getPremiumFeatureContext('favorites'), 'watchlist');
  assert.equal(getPremiumFeatureContext('search'), 'search');
  assert.equal(getPremiumFeatureContext('unknown'), '');
});

test('active and trialing entitlement states unlock Premium features', () => {
  assert.equal(isPremiumFeatureEnabled({ subscriptionStatus: 'active' }), true);
  assert.equal(isPremiumFeatureEnabled({ subscriptionStatus: 'trialing' }), true);
  assert.equal(isPremiumFeatureEnabled({ plusActive: true }), true);
  assert.equal(isPremiumFeatureEnabled({ subscriptionStatus: 'expired' }), false);
  assert.equal(isPremiumFeatureEnabled({ subscriptionStatus: 'unpaid' }), false);
  assert.equal(isPremiumFeatureEnabled({}, true), true);
});
