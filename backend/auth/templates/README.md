# Nexora Auth Email Templates

These email-safe templates use the public Nexora identity and Supabase Auth
template variables. They must be pasted into Supabase Authentication email
templates; SMTP credentials remain dashboard-only and are never stored here.

- `verify-email.html`: Confirm signup / email OTP (`{{ .Token }}`)
- `reset-password.html`: Forgot Password recovery OTP (`{{ .Token }}`)
- `password-recovery.html`: Legacy/alternate recovery OTP template retained for compatibility (`{{ .Token }}`)
- `password-changed.html`: Password changed notification
- `email-changed.html`: Email changed notification
- `change-email.html`: Confirm email change (`{{ .ConfirmationURL }}`)
- `reauthentication.html`: Reauthentication code (`{{ .Token }}`)

Public logo URL: https://nexora-player.xyz/email/nexora-logo.png
Sender: Nexora <support@nexora-player.xyz>
Reply-To: support@nexora-player.xyz

## Password recovery

The current Nexora recovery flow is:

`resetPasswordForEmail(email)` → Supabase sends a recovery OTP email →
`{{ .Token }}` → Nexora recovery OTP screen →
`verifyOtp({ type: 'recovery' })` → recovery session →
`updateUser({ password })`.

Use `reset-password.html` for the active Reset password template. The retained
`password-recovery.html` is a legacy/alternate OTP template and is not required
by the current renderer flow.

To publish through the Lovable-linked Supabase project:

1. Open the project in Lovable and choose its connected Supabase project.
2. Open **Authentication > Emails > Templates > Reset password**.
3. Set the subject to `Reset your Nexora password`.
4. Replace the message body with the contents of `reset-password.html`.
5. Save the template and request a password reset from a test account.

All templates use the stable public logo asset at
`https://nexora-player.xyz/email/nexora-logo.png`.
