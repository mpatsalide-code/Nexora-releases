# Nexora Analytics Contract

Analytics is optional product telemetry and is disabled by default. It is
separate from authentication, billing, security events, audit logs, and
Support records.

## Events

`app_launch`, `sign_in`, `sign_out`, `screen_viewed`, `search_performed`,
`playback_started`, `playback_completed`, `playback_error`, `premium_viewed`,
`premium_checkout_started`, and `premium_entitlement_detected`.

## Properties

Only `platform`, `app_version`, `content_type`, `playback_type`, `screen`,
`error_category`, `duration_bucket`, `result_count_bucket`, `plan`, and
`environment` are accepted. Values are scalar and bounded.

Passwords, tokens, credentials, URLs, emails, search text, Support content,
raw errors, Stripe objects, and device fingerprints are prohibited.

## Consent and ingestion

Consent is stored locally under `nexora:analytics-consent` and defaults to off.
The Player sends events only when consent is on and a signed-in user exists.
The `analytics-ingest` Edge Function validates the bearer token, derives the
user ID server-side, enforces the allowlists, and writes to `app_events`.
Analytics failures are intentionally non-blocking.

## Admin and retention

Admin reads aggregate events server-side through `admin-read-operational-data`
for 7-, 30-, or 90-day UTC windows. The response contains counts and daily
event totals, never raw telemetry. Raw `app_events` retention is currently a
documented 90-day target; scheduled cleanup is not yet provisioned.

Analytics access is limited to roles with `analytics.read` (owner, admin, and
analyst in the current contract). Empty periods return zero/empty states.
