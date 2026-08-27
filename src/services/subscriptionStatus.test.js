import assert from 'node:assert/strict';
import test from 'node:test';
import { isSubscriptionRowActive } from './subscriptionStatus.js';

const NOW = new Date('2026-08-27T12:00:00.000Z');

test('active and trialing subscriptions are Premium while current', () => {
  assert.equal(isSubscriptionRowActive({ status: 'active' }, NOW), true);
  assert.equal(isSubscriptionRowActive({ status: 'trialing' }, NOW), true);
});

test('past_due remains period-aware', () => {
  assert.equal(isSubscriptionRowActive({
    status: 'past_due',
    current_period_end: '2026-08-28T12:00:00.000Z',
  }, NOW), true);
  assert.equal(isSubscriptionRowActive({
    status: 'past_due',
    current_period_end: '2026-08-26T12:00:00.000Z',
  }, NOW), false);
});

test('canceled access ends at the paid-through date', () => {
  assert.equal(isSubscriptionRowActive({
    status: 'canceled',
    current_period_end: '2026-08-28T12:00:00.000Z',
  }, NOW), true);
  assert.equal(isSubscriptionRowActive({
    status: 'canceled',
    current_period_end: '2026-08-26T12:00:00.000Z',
  }, NOW), false);
});

test('non-entitled states remain Free', () => {
  for (const status of ['incomplete', 'incomplete_expired', 'unpaid', 'paused']) {
    assert.equal(isSubscriptionRowActive({ status }, NOW), false);
  }
  assert.equal(isSubscriptionRowActive(null, NOW), false);
});
