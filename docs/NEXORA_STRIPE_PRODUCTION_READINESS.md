# Nexora Stripe Production Readiness

## Scope

This document records the local Stripe/Supabase readiness pass for Nexora
0.1.9. The pass preserved the existing Sandbox checkout and subscription
architecture, added local migration coverage for the deployed webhook
idempotency boundary, removed confirmed token-prefix logging, and added a
server-side Customer Portal path. It did not enable Live mode, create live
billing objects, or charge a customer.

## Local Checkout path

The packaged desktop app calls the non-secret runtime-configured endpoint:

`https://nexora-player.xyz/api/public/payments/create-checkout-session`

The Electron main process accepts only the UI plan IDs `weekly`, `monthly`, and
`annual`, maps them to `premium_weekly`, `premium_monthly`, and
`premium_annual`, and forwards only the authenticated Supabase access token and
validated plan ID. The renderer cannot supply a raw Stripe price, customer ID,
subscription ID, account, or environment.

The remote Checkout function owns the Stripe price mapping, requires an
authenticated Supabase user, creates a recurring Checkout Session, and stores
the Nexora user identity in Checkout/subscription metadata. The local package
contains no Stripe secret.

## Webhook lifecycle

The local `supabase/functions/stripe-webhook/index.ts` now matches the deployed
TEST lifecycle implementation. It:

- accepts POST only;
- reads the raw body and verifies the Stripe signature;
- derives `sandbox` versus `live` from the signed event;
- supports Checkout completion, subscription create/update/delete/paused/resumed,
  invoice paid, and invoice payment failure events;
- accepts current `user_id` and legacy `userId` subscription metadata;
- validates the Nexora user, customer, price, and environment;
- writes through `process_stripe_subscription_event`;
- returns sanitized errors without logging event payloads.

The RPC boundary records one receipt per Stripe event, rejects duplicate
processing, and ignores older events that arrive after newer events for the same
subscription. Browser roles cannot execute the RPC.

## Database and RLS

The local migration
`20260827180000_stripe_subscription_lifecycle_hardening.sql` adds the same
server-managed structures already verified in the Supabase project:

- `subscriptions.last_stripe_event_created`;
- `subscriptions.last_stripe_event_id`;
- `stripe_webhook_events`;
- `process_stripe_subscription_event(...)`.

The remote project already contains the equivalent migration under
`stripe_subscription_event_ordering`, so this local migration is intended to
keep the repository reproducible rather than to create a second billing model.

`public.subscriptions` remains RLS-protected. Authenticated clients may read
only their own rows; browser INSERT/UPDATE/DELETE access remains revoked.
Webhook writes use the server-side service role and the security-definer RPC.

## Subscription entitlement rules

The app treats `active` and `trialing` as Premium while the period is current.
`past_due` is period-aware, and a canceled subscription remains Premium only
until its paid-through period ends. `unpaid`, `paused`, `incomplete`, and
`incomplete_expired` remain Free. No local-only boolean is authoritative over
the Supabase subscription row.

## Customer Portal

Customer Portal was absent from the local tree. The pass added:

- `supabase/functions/create-customer-portal-session/index.ts`;
- a verified-JWT Edge Function deployment;
- a narrow Electron/preload bridge;
- a small “Manage subscription” action shown only for an active subscription;
- exact-host HTTPS validation for `billing.stripe.com`.

The function resolves the Stripe customer from the authenticated user’s
authoritative subscription row. It does not trust a renderer-supplied customer
ID. The Stripe TEST account still needs Billing Portal configuration before the
action can succeed. No plan switching was enabled.

## Secret handling

Secret names used by the TEST functions are:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_WEEKLY`
- `STRIPE_PRICE_MONTHLY`
- `STRIPE_PRICE_ANNUAL`

No secret values are recorded here. The local packaged application only
contains the non-secret Checkout and Customer Portal endpoint URLs.

The confirmed access-token prefix/length log in
`src/components/IptvAccountModal.jsx` was removed.

## TEST/LIVE separation

The current Nexora endpoint is intentionally TEST-backed. The renderer never
selects the environment; the server-side Stripe key and signed event determine
the environment. Independent simultaneous TEST and LIVE operation still
requires a separate server-side configuration or endpoint before launch. Live
secrets, live prices, and a live webhook were not created or populated.

## Live blockers

Live billing remains blocked until Stripe account activation is complete:

- charges enabled;
- payouts enabled;
- details submitted;
- business/support/website/terms requirements complete;
- live products and prices verified;
- a dedicated live webhook and signing secret configured;
- TEST and LIVE server-side secrets isolated;
- Customer Portal configured;
- tax registrations and tax policy decided before enabling automatic tax.

The proposed live plan pricing mirrors the verified Sandbox catalog:

- €4.99 weekly;
- €9.99 monthly;
- €69.99 annual.

No live objects were created during this pass.

## Validation

Focused local Stripe tests: **11/11 passed**.

Production-scoped ESLint: **PASS** (excluding the untouched developer-handoff
archive and experimental copies).

Production build: **PASS — 2,340 modules**.

Complete active Node suite: **124/124 passed**.

`git diff --check`: **PASS**.

Unsigned macOS arm64 QA package: **PASS** in
`/private/tmp/nexora-stripe-qa-20260827/`.

Phase 11 package verifier: **PASS** for the fresh QA app bundle.

Covered:

- server-owned plan mapping;
- recurring Checkout mode;
- no unnecessary `payment_method_types`;
- webhook event coverage and RPC boundary;
- idempotency/stale-event migration contract;
- Customer Portal authentication/allowlisting;
- Premium status lifecycle;
- absence of access-token prefix logging.

The full production build, repository-wide lint, and active Node suite remain
complete. The repository-wide lint command still reports inherited errors only
inside the untouched `NEXORA_PLAYER_DEVELOPER_HANDOFF` archive and experimental
copies; production-scoped lint is clean. No Live billing action was performed.
