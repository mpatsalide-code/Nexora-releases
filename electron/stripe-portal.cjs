const ALLOWED_PORTAL_HOST = 'billing.stripe.com';

function isAllowedStripePortalUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === ALLOWED_PORTAL_HOST;
  } catch {
    return false;
  }
}

module.exports = {
  ALLOWED_PORTAL_HOST,
  isAllowedStripePortalUrl,
};
