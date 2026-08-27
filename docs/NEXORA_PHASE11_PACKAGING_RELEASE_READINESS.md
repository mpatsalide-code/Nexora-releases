# Nexora Post-QA Phase 11 — Packaging, Signing & Distribution Readiness

Date: 2026-08-25

## Executive Summary

**Final classification: PACKAGING READY — RELEASE BLOCKED BY EXTERNAL REQUIREMENTS.**

The current production build can be packaged into unsigned/ad-hoc macOS QA artifacts. A fresh macOS directory, ZIP and DMG were built from the current source. Clean-profile startup, local `file://` renderer loading, preload exposure, package identity, FFmpeg binary resolution, package-content verification and updater failure containment passed.

Public release remains blocked by missing official branding assets, macOS signing/notarization credentials, Windows signing, real Windows runtime verification, and a target-correct Windows FFmpeg dependency build. No package was published, uploaded, signed, notarized or distributed.

## Packaging Architecture

| Setting | Current value | Expected production value | Status | Action |
| --- | --- | --- | --- | --- |
| Packaging system | electron-builder 26.15.3 | pinned reproducible builder | PASS | preserved |
| App ID | `com.nexora.desktop` | stable platform identity | PASS | preserved |
| Product name | `Nexora` | `Nexora` | PASS | preserved |
| Version | `0.1.9` | single authoritative package version | PASS | preserved |
| macOS target | arm64 DMG/ZIP | signed target matching supported Mac architecture | QA PASS | signing/asset work remains |
| Windows target | x64 NSIS/portable configuration, dir cross-build | target-correct Windows build | CONFIG PASS / ARTIFACT BLOCKED | build dependencies on Windows/CI |
| ASAR | enabled | enabled with targeted FFmpeg unpacking | PASS | preserved |
| FFmpeg | `ffmpeg-static`, unpacked | target-native executable outside ASAR | macOS PASS / Windows BLOCKED | target-specific dependency build |
| Native AirPlay | extra resource helper | executable helper outside ASAR | macOS PASS | Windows/other platform behavior remains unverified |
| Updater | `electron-updater`, GitHub provider | published signed feed | CONFIGURED / NOT PUBLISHED | human release authorization required |

## Package Contents

The first fresh baseline app was 498 MB and contained 134 MB of dependency source maps, Electron test files, backend API/auth material, database schema, and experimental overlay dist files. The package allowlist was tightened based on that evidence.

The final macOS QA app is 368 MB. Its ASAR contains the production renderer, Electron runtime files, the required local proxy, and package metadata. It excludes:

- `database/`
- `backend/api/`
- Electron test files
- the native AirPlay Swift source
- libmpv overlay renderer files
- dependency source maps
- the identified Stripe test/test-utils sources

The package verifier passed with zero forbidden entries. Screenshots, reports, scripts, `.env`, local catalogs, credential vault data, history, Watchlist and Downloads are not included by the production allowlist.

## Production Security

Verified:

- `nodeIntegration: false`
- `contextIsolation: true`
- `webSecurity: true`
- `allowRunningInsecureContent: false`
- packaged renderer ran with Electron sandbox enabled
- preload bridge is exposed through `contextBridge`
- no broad Node API was exposed
- managed download path checks remain enforced
- credential storage continues to use safeStorage plus AES-256-GCM envelopes
- updater failures no longer expose remote URLs, response headers or stack traces

The repository/package secret audit found no private key, Stripe secret, provider credential or signing value in the production package. Supabase public client configuration remains intentionally public client configuration, not a secret. Environment files are excluded.

## macOS

Fresh unsigned/ad-hoc Apple Silicon QA artifacts:

| Artifact | Size | Hash | Signed? | QA status |
| --- | ---: | --- | --- | --- |
| `Nexora-0.1.9-mac-arm64.zip` | 141 MB | `5da5e2bc75ee93e4c42d62515eee28b8d66daae3701e799460562ec76238c345` | No Developer ID signature | PASS as QA artifact |
| `Nexora-0.1.9-mac-arm64.dmg` | 142 MB | `5d08663f3d1e8a6b819b4a463f0b5e8f94233eda89a01d3519e353758dba331c` | No Developer ID signature | PASS as QA artifact |
| unpacked `Nexora.app` | 368 MB | N/A | ad-hoc/linker-signed only | PASS as QA artifact |

The app identity is `Nexora`, bundle ID `com.nexora.desktop`, version `0.1.9`, arm64. The final official ICNS remains blocked because the available icon derives from the temporary TV/play mark.

The ZIP contains `app-update.yml`, `app.asar`, unpacked FFmpeg and the native AirPlay helper. The DMG is a valid UDZO disk image.

## Windows

The configured Windows target is x64 NSIS plus portable, with `Nexora.exe`, `Nexora` shortcuts, per-user installer behavior and `deleteAppDataOnUninstall: false`.

An unsigned Windows x64 unpacked directory was generated for configuration inspection. The executable is PE32+ x86-64, but the packaged `ffmpeg-static` binary is Mach-O arm64 because this build ran on macOS. The Phase 11 verifier correctly rejects it. This is a release-critical target-build blocker, not a playback-engine issue.

No Windows runtime QA was claimed. A Windows-target build must be produced on Windows or a target-correct CI environment before installer or playback readiness can be assessed.

## Signing

No Developer ID Application identity was found in the local keychain. No Windows signing environment was configured. No signing credential was printed, created, purchased or fabricated.

Status:

- macOS signing: **SIGNING BLOCKED — CERTIFICATE REQUIRED**
- Windows signing: **WINDOWS SIGNING BLOCKED — CERTIFICATE REQUIRED**

## Notarization

`package.json` contains the intended hardened-runtime/notarization configuration and the minimum currently declared entitlement set, but no Apple credential method is configured. No notarization submission was attempted.

Status: **BLOCKED BY SIGNING IDENTITY / APPLE CREDENTIALS**.

## Updater

The updater uses `electron-updater` with a GitHub provider targeting `mpatsalide-code/Nexora-releases`, release type `release`, and manual download/install flow.

- A directory QA build without `app-update.yml` now reports a controlled disabled state.
- A ZIP artifact with `app-update.yml` launched correctly.
- Its offline/unavailable feed test returned `Update check failed. The update service is unavailable right now.` without exposing the GitHub URL, headers or stack trace.
- The configured feed currently returned 404 for the requested `latest-mac.yml`; no update was downloaded or installed.

No feed was changed or published.

## Clean Install

PASS. A fresh isolated profile launched the packaged app from `file://`, rendered Login, exposed no existing source/history/Watchlist/downloads, had empty credential inputs, and contained only the theme key in local storage.

## Upgrade

A destructive upgrade was not performed against the only existing user profile. No safe prior compatible packaged baseline with an independently restorable user-data profile was available. Upgrade behavior is therefore **DATA-DEPENDENT / REQUIRES FUTURE QA**.

## User Data Preservation

An isolated copy of the existing app-data directory preserved:

- one source
- 284,448 raw cached records
- zero Watchlist records
- three history records
- zero downloads
- Classic theme

The copied Supabase session was invalid/expired in the isolated profile. No credentials were changed, refreshed or exposed, and the original user profile was not modified.

## Playback from Packaged Build

The packaged FFmpeg arm64 executable exists outside ASAR, has execute permission, and responds to `-version`. The native AirPlay helper is also an executable arm64 resource.

Real native Movie, FFmpeg-HLS Movie, Series and Live playback could not be honestly completed because the available authenticated session was invalid in the isolated profile. These are **DATA-DEPENDENT**. No playback engine, fallback routing, fullscreen lifecycle or FFmpeg callback code was changed.

## FFmpeg-HLS Regression

Packaged binary resolution and process launch prerequisites passed. The actual provider-media FFmpeg-HLS play/seek/fullscreen regression remains DATA-DEPENDENT for this run because no valid packaged authenticated session was available. Windows FFmpeg packaging is separately blocked by the wrong-host binary finding.

## Large Catalog Regression

The packaged copied profile loaded the real cached catalog and reported 284,448 records, one source, three history records, zero Watchlist and zero Downloads. A sanitized post-GC renderer snapshot measured approximately 553 MB heap with 425 DOM nodes and 229 listeners. Full authenticated route/refresh soak was not claimed because the session was invalid.

## Memory Regression

The Phase 10 real-provider plateau remains the authoritative long-session baseline. Phase 11 packaged cached-profile evidence did not show a startup failure or catalog corruption, but the required five navigation cycles and two provider refreshes were **DATA-DEPENDENT** without a valid session. No monotonic packaged growth was inferred from one snapshot.

## Cleanup

The packaged QA runs were monitored for renderer/main startup errors. No FFmpeg, mpv or libmpv process was started by the tested Login/metadata flows. Temporary QA profiles and copied app-data directories are isolated under `/private/tmp`; the original profile was not changed. Final cleanup will remove these exact temporary directories after the final app is left running.

## Third-Party Runtime Components

The package includes Electron runtime notices, FFmpeg license files, and runtime JavaScript dependencies including HLS.js, dash.js, mpegts.js, FlexSearch, Supabase client, React and Stripe client code. Existing Electron/Chromium notices and FFmpeg notices are present. License sufficiency and public distribution obligations require human/legal review; no unsupported legal conclusion is made.

## Data Storage Map

| Data | Location | Encrypted? | Persistence | Cleanup |
| --- | --- | --- | --- | --- |
| Credentials | `app.getPath('userData')/database` credential vault | safeStorage-wrapped key plus AES-256-GCM envelope | durable | explicit vault lifecycle |
| Catalog/cache | `userData/database/local-cache.json` | credential-vault transformed provider fields | durable | refresh/atomic replacement |
| Settings | `userData/database/settings.json` | local settings file | durable | settings lifecycle |
| History | `userData/database/history.json` | protected sidecar | durable | history operations |
| Watchlist | `userData/database/favorites.json` | protected sidecar | durable | Watchlist operations |
| Downloads | `userData/downloads` | AES-256-GCM media/chunks | durable | managed deletion/purge |
| Logs | `userData/logs/nexora.log` | redacted text, OS filesystem permissions | bounded | 2 MB rotation |
| Transcodes | OS temporary directory | temporary provider media | transient | Player teardown/startup stale cleanup |
| Chromium cache | Electron-managed user data | OS/browser-managed | transient | browser lifecycle |

## Branding Status

The canonical wordmark is preserved. The standalone blue-X, compact monochrome symbol, final Windows ICO, final macOS ICNS and X-first startup identity remain blocked by the official asset requirement. No unofficial X was generated.

## Remaining Blockers

See [NEXORA_PHASE11_RELEASE_BLOCKERS.md](NEXORA_PHASE11_RELEASE_BLOCKERS.md). The primary technical blocker is target-correct Windows FFmpeg packaging; external blockers are signing, notarization, official branding, publication authorization and real Windows/runtime QA.

## Readiness Decision

**PACKAGING READY — RELEASE BLOCKED BY EXTERNAL REQUIREMENTS**

This classification reflects successful unsigned macOS QA packaging and hardening, while explicitly excluding public distribution, signing, notarization, Windows runtime claims, provider-dependent playback claims and official-brand completion.
