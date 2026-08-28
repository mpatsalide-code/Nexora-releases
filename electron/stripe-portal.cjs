const ALLOWED_PORTAL_HOST = 'billing.stripe.com';
const ALLOWED_CHECKOUT_HOST = 'checkout.stripe.com';

function isAllowedStripePortalUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === ALLOWED_PORTAL_HOST;
  } catch {
    return false;
  }
}

function isAllowedStripeCheckoutUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === ALLOWED_CHECKOUT_HOST;
  } catch {
    return false;
  }
}

module.exports = {
  ALLOWED_CHECKOUT_HOST,
  ALLOWED_PORTAL_HOST,
  isAllowedStripeCheckoutUrl,
  isAllowedStripePortalUrl,
};
