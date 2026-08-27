# macOS Website Distribution

Public downloads that open normally with Gatekeeper enabled must be signed with
a **Developer ID Application** certificate and notarized by Apple. An Apple
Development certificate, self-signed certificate, ad-hoc signature, or unsigned
build cannot provide the same user experience.

## One-time setup

1. Join the Apple Developer Program.
2. Create and install a Developer ID Application certificate.
3. Configure one notarization credential method:
   - `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID`
   - `APPLE_API_KEY`, `APPLE_API_KEY_ID`, and `APPLE_API_ISSUER`
   - `APPLE_KEYCHAIN` and `APPLE_KEYCHAIN_PROFILE`

Never commit certificate files, passwords, or API keys.

## Build and verify

```bash
npm ci
npm run dist:mac:signed
```

The command requires a valid signing identity, builds the native AirPlay helper,
creates the application, submits it for notarization, validates Gatekeeper, and
writes `release/SHA256SUMS.txt`.

Upload both of these to the website:

- `release/Nexora-<version>-mac-arm64.dmg`
- `release/SHA256SUMS.txt`

The current bundled mpv runtime is Apple Silicon (`arm64`), so this artifact must
be labeled for Apple Silicon Macs. An Intel or universal release requires an
x86_64 mpv runtime and all matching native libraries.

For local testing only, `npm run dist:mac:unsigned` creates an unsigned artifact.
Do not present it as a warning-free public release.
