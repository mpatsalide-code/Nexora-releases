import assert from 'node:assert/strict';
import test from 'node:test';
import { getPremiumPlanDisplayName, normalizePremiumPlanId } from './premiumPlanLabels.js';

test('canonical plan ids resolve to human-readable names', () => {
  assert.equal(getPremiumPlanDisplayName('premium_weekly'), 'Premium Weekly');
  assert.equal(getPremiumPlanDisplayName('premium_monthly'), 'Premium Monthly');
  assert.equal(getPremiumPlanDisplayName('premium_annual'), 'Premium Annual');
});

test('legacy UI ids normalize without changing persisted plan semantics', () => {
  assert.equal(normalizePremiumPlanId('weekly'), 'premium_weekly');
  assert.equal(normalizePremiumPlanId('monthly'), 'premium_monthly');
  assert.equal(normalizePremiumPlanId('annual'), 'premium_annual');
});

test('unknown provider price ids never leak into customer-facing labels', () => {
  assert.equal(normalizePremiumPlanId('price_1Example'), '');
  assert.equal(getPremiumPlanDisplayName('price_1Example'), 'Premium');
  assert.equal(getPremiumPlanDisplayName(''), 'Premium');
});
