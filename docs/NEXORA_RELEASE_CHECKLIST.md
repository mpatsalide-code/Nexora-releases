# Nexora Release Checklist

Phase 11 prepared QA artifacts only. No item below is marked complete unless it was verified.

## Required before macOS public release

- [ ] Supply and validate the official standalone blue-X.
- [ ] Generate and validate final macOS ICNS from the official symbol.
- [ ] Obtain a Developer ID Application certificate.
- [ ] Configure the approved notarization credential method.
- [ ] Build a signed macOS artifact.
- [ ] Run `codesign --verify --deep --strict`.
- [ ] Run `spctl --assess`.
- [ ] Submit to Apple notarization only with explicit authorization.
- [ ] Validate stapled/notarized DMG and ZIP on a clean Mac.
- [ ] Validate real authenticated native, FFmpeg-HLS, Series, Live, fullscreen and cleanup flows.
- [ ] Validate the published updater feed and signature chain.

## Required before Windows public release

- [ ] Supply and validate the official standalone blue-X.
- [ ] Generate and validate final multi-resolution Windows ICO.
- [ ] Build with Windows-target FFmpeg and native dependencies on Windows/CI.
- [ ] Validate NSIS and portable artifacts on real Windows.
- [ ] Obtain and configure Authenticode signing.
- [ ] Verify installer, uninstaller, shortcuts, upgrade and uninstall behavior.
- [ ] Validate real authenticated playback, Downloads, Sources and persistence on Windows.
- [ ] Validate the published Windows updater feed and signatures.

## Required before every release

- [ ] Confirm version consistency across package metadata, About, bundle/installer metadata and updater manifests.
- [ ] Run production-scoped ESLint.
- [ ] Run production build.
- [ ] Run the complete active Node suite.
- [ ] Run package-content verification.
- [ ] Run secret audit without printing values.
- [ ] Inspect artifact hashes and sizes.
- [ ] Confirm no user data, credentials, local catalogs, QA screenshots or reports are packaged.
- [ ] Confirm no orphan FFmpeg/mpv process or temporary transcode state remains after QA.
- [ ] Confirm the original development user state is restored.
- [ ] Run `git diff --check`.

## Recommended post-release monitoring

- [ ] Monitor updater failures by stage without logging URLs or sensitive payloads.
- [ ] Monitor crash reports and FFmpeg abnormal exits.
- [ ] Monitor install/upgrade failures separately per platform.
- [ ] Monitor packaged catalog refresh and long-session memory telemetry only in privacy-safe aggregate form.
