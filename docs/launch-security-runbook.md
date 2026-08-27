# Nexora Launch Security Runbook

## Required ownership

- Confirm the Nexora Supabase project is owned by the production organization, not a personal workspace.
- Give at least two trusted owners access and require MFA for Supabase, Stripe, GitHub, DNS, email, and Lovable.
- Store recovery codes offline and verify the billing owner and security contact.
- Create a staging Supabase project and test every migration there before production.

## Supabase deployment

1. Link the CLI to the Nexora project: `npx supabase link --project-ref <project-ref>`.
2. Take and verify a production database backup.
3. Review `supabase/migrations/20260805143913_launch_security_foundation.sql` in staging.
4. Apply migrations in staging with `npx supabase db push --dry-run`, then `npx supabase db push`.
5. Run the Supabase security and performance advisors and resolve all errors before production.
6. Repeat the dry run and deployment against production during a maintenance window.
7. Insert the initial owner membership by immutable Supabase user UUID, never by email prefix or display name.

## Auth controls

- Require email confirmation and configure a custom SMTP provider.
- Enable CAPTCHA for sign-up, sign-in, and password recovery.
- Set Auth rate limits and alert on repeated recovery, OTP, and password failures.
- Require MFA for every admin account and use short admin sessions.
- Keep the service-role key only in server functions or secret storage. Never expose it to Vite or Electron renderer code.

## Admin controls

- Keep the website admin interface, but authorize every request on the server using `admin_memberships`.
- Record every role, subscription, user, refund, password, and moderation action in `admin_audit_log`.
- Use Supabase Studio only for exceptional database maintenance, not daily support workflows.
- Never authorize an admin from local storage, user metadata, display name, or an email prefix.

## Privacy and telemetry

- Usage telemetry remains off until the website policy is corrected and the app presents an explicit opt-in.
- Never upload playlist URLs, IPTV credentials, stream URLs, access tokens, refresh tokens, titles, or viewing history as telemetry.
- Define retention periods for `app_events`, `security_events`, bug reports, contacts, and audit logs.
- Document Supabase, Stripe, Cloudflare, Lovable, GitHub, and email providers in the public privacy policy.

## Website and release

- Add a tested Content Security Policy, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, and a restrictive Permissions Policy.
- Keep `/admin` out of navigation and search indexing, but do not rely on route hiding for security.
- Sign and notarize macOS releases. Do not bypass Gatekeeper or certificate checks.
- Run `npm run test:security`, `npm run lint`, `npm run build`, and `npm run verify:mac-release` before publishing.
