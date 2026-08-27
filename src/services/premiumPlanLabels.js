const PREMIUM_PLAN_LABELS = {
  premium_weekly: 'Premium Weekly',
  premium_monthly: 'Premium Monthly',
  premium_annual: 'Premium Annual',
  weekly: 'Premium Weekly',
  monthly: 'Premium Monthly',
  annual: 'Premium Annual',
};

export function normalizePremiumPlanId(value) {
  const planId = String(value || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PREMIUM_PLAN_LABELS, planId)
    ? (planId.startsWith('premium_') ? planId : `premium_${planId}`)
    : '';
}

export function getPremiumPlanDisplayName(value) {
  return PREMIUM_PLAN_LABELS[normalizePremiumPlanId(value)] || 'Premium';
}
