# Nexora Settings, Navigation, and Recovery Contract

## Settings inventory

Settings are stored in the profile-scoped user-data cache through `saveSettingsData`. Current persisted preferences include theme, display mode, playback engine selection, autoplay/Auto Next, subtitle language and size, keybinds, profiles, and parental-control PIN state. Product analytics consent is stored separately in local storage and defaults to off. Language, notifications, and TV mode are explicitly unavailable placeholders. About displays the packaged version and update status.

## Safety and persistence

Settings changes are merged into the current profile and survive navigation and normal cache reload. PIN material is stored as a salted hash, never as the PIN itself. Tokens, provider credentials, Stripe secrets, and passwords are not settings fields or analytics properties.

## Navigation

Settings subviews use an explicit local state machine with Escape/back handling and focus restoration. Account, parental controls, profiles, and Premium return to their originating Settings/player context; no legacy overlay is required. Restart restores the authenticated home flow, not transient recovery UI.

## Password recovery

Cloud recovery uses Supabase `resetPasswordForEmail`, followed by a one-time six-digit recovery OTP entered in the Login screen. `verifyOtp({ type: 'recovery' })` establishes the recovery session and `updateUser({ password })` completes the change. Passwords and recovery tokens remain in memory and are never logged or persisted by Nexora. Invalid, expired, or reused codes fail without mutation. This implementation does not require `VITE_SUPABASE_RECOVERY_REDIRECT_URL` or a custom protocol.

Local-development-only accounts use the existing security-question flow. Cloud recovery remains unavailable when cloud authentication is not configured.

## Deep links and external links

No custom `nexora://` protocol is registered because the current OTP recovery flow does not need one. Arbitrary deep-link routing is therefore not enabled. Electron opens only `http:` and `https:` external URLs; `file:`, `javascript:`, `data:`, and unexpected custom protocols are rejected.

## Privacy and feature separation

The Player exposes the user-controlled analytics consent toggle but does not expose remote operational feature flags. Consent off blocks optional analytics regardless of remote configuration.

## Manual/runtime requirements

Electron UI automation is unavailable in this workspace. Manual verification is still required for visual Settings navigation, persistence across a real restart, keyboard focus traversal, and end-to-end email recovery. No Supabase migration or Edge Function deployment is required for the existing recovery contract.
