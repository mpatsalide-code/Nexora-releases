const test = require('node:test');
const assert = require('node:assert/strict');
const { isAllowedStripePortalUrl } = require('./stripe-portal.cjs');

test('allows only HTTPS Stripe Billing Portal URLs', () => {
  assert.equal(
    isAllowedStripePortalUrl('https://billing.stripe.com/p/session/test_123'),
    true,
  );
});

test('rejects non-HTTPS and non-Stripe portal URLs', () => {
  assert.equal(isAllowedStripePortalUrl('http://billing.stripe.com/p/session/test_123'), false);
  assert.equal(isAllowedStripePortalUrl('https://stripe.com/'), false);
  assert.equal(isAllowedStripePortalUrl('https://evil.example/p/session/test_123'), false);
  assert.equal(isAllowedStripePortalUrl('javascript:alert(1)'), false);
});
