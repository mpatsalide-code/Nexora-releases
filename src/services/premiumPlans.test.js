import assert from 'node:assert/strict';
import test from 'node:test';
import { PREMIUM_PLANS } from './premiumPlans.js';

test('all Premium billing intervals expose the same entitlement copy', () => {
  assert.deepEqual(PREMIUM_PLANS.map((plan) => plan.name), [
    'Premium Weekly',
    'Premium Monthly',
    'Premium Annual',
  ]);
  assert.deepEqual(PREMIUM_PLANS.map((plan) => plan.features), [
    ['Full Premium access', 'Offline downloads', 'Watchlist & Favorites', 'Universal Search', 'Cancel anytime'],
    ['Full Premium access', 'Offline downloads', 'Watchlist & Favorites', 'Universal Search', 'Cancel anytime'],
    ['Full Premium access', 'Offline downloads', 'Watchlist & Favorites', 'Universal Search', 'Cancel anytime'],
  ]);
  assert.deepEqual(PREMIUM_PLANS.map((plan) => [plan.price, plan.period]), [
    ['€4.99', '/ week'],
    ['€9.99', '/ month'],
    ['€69.99', '/ year'],
  ]);
  assert.match(PREMIUM_PLANS[2].subtitle, /€5\.83\/month equivalent/);
  assert.match(PREMIUM_PLANS[2].subtitle, /42%/);
});
