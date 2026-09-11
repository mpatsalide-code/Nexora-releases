# Nexora Release and Updater Contract

## Source of truth

The desktop update-check path reads public, stable GitHub releases from `mpatsalide-code/Nexora-releases`. The Supabase `public.nexora_releases` table is the safe Admin/website distribution metadata source; it is not queried by the Electron updater.

## Current release metadata

The public Supabase row is version `0.1.19`, macOS arm64, stable, available and public, with a GitHub DMG URL, size, SHA-256 and release notes. Windows has a blocked historical row and no published artifact.

## Updater flow

Electron exposes check, state, download and install IPC handlers. Checking fetches the GitHub releases API, rejects drafts/prereleases/malformed tags, compares strict `major.minor.patch` versions, selects a platform/architecture-matching asset, and validates HTTPS URLs under the configured repository. Download/install uses `electron-updater` only for packaged builds with `app-update.yml`; development builds report updates as disabled.

The current installed `0.1.19` result is no update available when the latest stable release is `0.1.19`. Downgrades and malformed versions are rejected safely.

## Supported targets

The configured macOS targets are DMG and ZIP for arm64 (the verified published artifact). Windows is configured for x64 NSIS and portable installers; those targets build locally in the configuration, but no current public Windows artifact is available. macOS x64/universal and Windows arm64 are not production-published targets.

## Integrity and security

The custom check validates HTTPS, GitHub owner/repository, platform, architecture and filename extension. The current custom path does not verify SHA-256 or signatures before opening a download. Electron-updater metadata uses SHA-512 and blockmaps when generated, but the unsigned artifact cannot satisfy macOS Gatekeeper.

## Signing and platform readiness

Hardened runtime and entitlements are configured, and notarization is declared in builder configuration, but the current artifact is ad-hoc signed, not notarized or stapled, and fails independent Gatekeeper assessment. Developer ID certificates and Apple notarization credentials are not present in this environment. Signing/notarization were intentionally not performed.

## Failure behavior

Network, malformed-release, unsupported-platform, missing-asset, download and install failures return bounded user-safe states. No automatic downgrade is offered. Missing packaged updater metadata disables download rather than attempting an unsafe path.

## Publication workflow

Build artifacts, generated `latest-mac.yml`/blockmaps and checksums must be verified before a release row is made public. Publication and row mutation remain server/release-operator actions; this audit made no release-row or artifact changes.

## Known limitations

The Supabase release schema has no mandatory flag or minimum-version enforcement field beyond optional `minimum_os_version`; these are not consumed by the Electron updater. SHA-256 stored in the Supabase row is metadata only and is not currently enforced by the updater. Full production readiness requires signed/notarized macOS artifacts and a deliberate integrity-verification enhancement.
