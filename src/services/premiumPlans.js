// Single source of truth for the Nexora Plus pricing shown in the UI. Both the
// Account panel's upgrade modal and the in-player upgrade modal import this —
// previously the player kept its own separate, divergent copy (different
// tiers, different prices), which is exactly the kind of drift this module
// exists to prevent. Keep in sync with STRIPE_PLAN_CATALOG in electron/main.cjs
// (the server-side price authority for actual checkout).
export const PREMIUM_PLANS = [
  {
    id: 'weekly',
    name: 'Premium Weekly',
    price: '€4.99',
    period: '/ week',
    badge: '',
    features: ['Full Premium access', 'Offline downloads', 'Watchlist & Favorites', 'Universal Search', 'Cancel anytime'],
  },
  {
    id: 'monthly',
    name: 'Premium Monthly',
    price: '€9.99',
    period: '/ month',
    badge: '',
    features: ['Full Premium access', 'Offline downloads', 'Watchlist & Favorites', 'Universal Search', 'Cancel anytime'],
  },
  {
    id: 'annual',
    name: 'Premium Annual',
    price: '€69.99',
    period: '/ year',
    badge: 'Most Popular',
    subtitle: '€5.83/month equivalent · Save ~42%',
    recommended: true,
    features: ['Full Premium access', 'Offline downloads', 'Watchlist & Favorites', 'Universal Search', 'Cancel anytime'],
  },
];
