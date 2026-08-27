/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');
const checkoutSource = fs.readFileSync(path.join(__dirname, 'create-checkout-session', 'index.ts'), 'utf8');
const webhookSource = fs.readFileSync(path.join(__dirname, 'stripe-webhook', 'index.ts'), 'utf8');
const portalSource = fs.readFileSync(path.join(__dirname, 'create-customer-portal-session', 'index.ts'), 'utf8');
const migrationSource = fs.readFileSync(
  path.join(root, 'supabase', 'migrations', '20260827180000_stripe_subscription_lifecycle_hardening.sql'),
  'utf8',
);
const accountSource = fs.readFileSync(path.join(root, 'src', 'components', 'IptvAccountModal.jsx'), 'utf8');
const settingsSource = fs.readFileSync(path.join(root, 'src', 'components', 'SettingsSection.jsx'), 'utf8');

test('Checkout keeps plan-to-price mapping server-owned', () => {
  assert.match(checkoutSource, /premium_weekly:\s*"STRIPE_PRICE_WEEKLY"/);
  assert.match(checkoutSource, /premium_monthly:\s*"STRIPE_PRICE_MONTHLY"/);
  assert.match(checkoutSource, /premium_annual:\s*"STRIPE_PRICE_ANNUAL"/);
  assert.match(checkoutSource, /mode:\s*"subscription"/);
  assert.doesNotMatch(checkoutSource, /payment_method_types/);
  assert.doesNotMatch(checkoutSource, /STRIPE_SECRET_KEY.*renderer/i);
});

test('webhook covers the supported subscription lifecycle and uses the RPC boundary', () => {
  for (const eventName of [
    'checkout.session.completed',
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
    'customer.subscription.paused',
    'customer.subscription.resumed',
    'invoice.paid',
    'invoice.payment_failed',
  ]) {
    assert.match(webhookSource, new RegExp(eventName.replaceAll('.', '\\.')));
  }
  assert.match(webhookSource, /constructEventAsync/);
  assert.match(webhookSource, /process_stripe_subscription_event_v2/);
  assert.match(webhookSource, /event\.livemode/);
  assert.match(webhookSource, /p_plan_id:\s*planId/);
  assert.doesNotMatch(webhookSource, /\.from\("subscriptions"\)\.upsert/);
});

test('portal path authenticates server-side and constrains output to Stripe Billing Portal', () => {
  assert.match(portalSource, /auth\.getUser/);
  assert.match(portalSource, /billingPortal\.sessions\.create/);
  assert.match(portalSource, /stripe_customer_id/);
  assert.doesNotMatch(portalSource, /customer.*request|body.*customer/i);
  assert.match(root && fs.readFileSync(path.join(root, 'electron', 'stripe-portal.cjs'), 'utf8'), /billing\.stripe\.com/);
});

test('local migration contains idempotency receipt and stale-event protection', () => {
  assert.match(migrationSource, /create table if not exists public\.stripe_webhook_events/);
  assert.match(migrationSource, /last_stripe_event_created bigint/);
  assert.match(migrationSource, /process_stripe_subscription_event/);
  assert.match(migrationSource, /security definer/);
  assert.match(migrationSource, /grant execute on function/);
});

test('production UI does not log access-token prefixes', () => {
  assert.doesNotMatch(accountSource, /access token before request/i);
  assert.doesNotMatch(accountSource, /accessToken\.slice|accessToken\.length/);
});

test('Premium UI maps plans and routes active management to the Portal', () => {
  assert.match(settingsSource, /getPremiumPlanDisplayName/);
  assert.match(settingsSource, /handleManageSubscription/);
  assert.match(settingsSource, /onClick=\{premiumEnabled \? handleManageSubscription : onOpenPremium\}/);
  assert.match(settingsSource, /getFreshAccessToken/);
  assert.doesNotMatch(settingsSource, /planId\.slice/);
  assert.doesNotMatch(settingsSource, /price_\.\.\.|price_\.\.\./i);
});
