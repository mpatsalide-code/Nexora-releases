# Nexora Auth Email Templates

## Password recovery

Supabase sends the six-digit recovery OTP used by `verifyOtp({ type: 'recovery' })`.
The template in `password-recovery.html` preserves the required `{{ .Token }}`
and `{{ .Email }}` variables.

To publish through the Lovable-linked Supabase project:

1. Open the project in Lovable and choose its connected Supabase project.
2. Open **Authentication > Emails > Templates > Reset password**.
3. Set the subject to `Your Nexora password reset code`.
4. Replace the message body with the contents of `password-recovery.html`.
5. Save the template and request a password reset from a test account.

The logo uses the stable public asset at
`https://nexora-player.xyz/favicon-180.png`. If the website replaces that path,
update the URL here before publishing.
