# Nexora Feature Flags Contract

Feature flags are a small operational kill-switch system, not experimentation or remote configuration. The allowlist is `premium_checkout_enabled` and `analytics_enabled`; values are booleans only.

The Player reads only the current build environment (`sandbox` in development, `production` in packaged builds), with a five-minute cache and a 2.5-second bounded fetch. Unknown, malformed, unavailable, or timed-out data falls back to the existing safe behavior (both flags enabled). A read failure never blocks startup or playback.

`premium_checkout_enabled=false` blocks creation of a new checkout session with a clear temporary-unavailability message; existing Premium entitlements and subscriptions are unchanged. `analytics_enabled` can disable optional analytics, but it can never override user consent: transmission requires both remote enabled and consent enabled.

Admin reads are role-gated. Owner may mutate an allowlisted flag through the `feature-flags-mutate` Edge Function; mutation requires an active Owner membership, a boolean value, and a valid environment. Successful changes are recorded in the sanitized admin audit log and the client reloads canonical state. No flag grants Premium, bypasses authentication, changes billing, or disables security/audit controls.

Current production rows are managed through the existing `feature_flags` table. The legacy primary key is key-only, so environment separation is read-only compatible and currently constrained by that schema; this phase does not rewrite the production primary key. Additional environment-keyed storage should be introduced only through an explicitly reviewed migration.

Emergency procedure: Owner opens Feature Flags, disables `premium_checkout_enabled`, confirms the persisted state, verifies Player refresh behavior, investigates, then re-enables it after resolution.

Deferred: downloads and whole-player switches, because disabling them safely requires lifecycle/data-integrity work.
