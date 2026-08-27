# Nexora Release Workflow

## Source of truth

The local repository at `/Users/michael.patsalides/Documents/New project/nexora new`
is the authoritative source for the desktop application. The private source
repository is `mpatsalide-code/Nexora`; the public artifact repository is
`mpatsalide-code/Nexora-releases`.

## Automatic versioning

When a related set of production changes is explicitly prepared for
distribution:

1. Read the current `package.json` version.
2. Inspect the latest valid published release in `Nexora-releases`.
3. Choose the next semantic version without reusing or decreasing a version.
4. Use a patch bump for backward-compatible fixes and improvements.
5. Update `package.json`, the lockfile, Electron metadata, generated metadata,
   artifact names, Git tags, and release titles together.
6. Leave historical docs, migrations, screenshots, and old release records
   unchanged.
7. Do not publish documentation-only or QA-only changes as a release.

An explicitly supplied version takes precedence over automatic selection.

## Release gates

Before committing or publishing:

- production-scoped ESLint passes;
- the production build passes;
- the complete active Node suite passes;
- focused feature tests pass;
- the package verifier passes;
- `git diff --check` passes;
- the staged source has no literal secrets;
- the final package contains the intended source.

If a release-critical gate fails, stop and report the blocker.

## Packaging and publication

Build artifacts only after the version bump. For macOS QA/release artifacts,
produce arm64 DMG and ZIP files, calculate SHA-256 digests, and verify the
bundle identifier `com.nexora.desktop`.

Push the matching source commit to `mpatsalide-code/Nexora`, then create the
corresponding published tag and release in `mpatsalide-code/Nexora-releases`.
Attach only verified artifacts. The release must not be a draft or prerelease
unless explicitly requested.

After publication, verify that the previous installed version detects the new
release through Nexora's real GitHub updater and that the new version reports
itself as current.

## Exclusions

Never commit or publish:

- `.env` or any secret/key/token value;
- Supabase service-role keys or Stripe secrets;
- passwords, provider credentials, or user data;
- screenshots, temporary builds, or local caches;
- developer-handoff archives;
- dormant Angular or experimental libmpv/IOSurface artifacts;
- unrelated generated/debug output.

## Stripe safety

Release preparation does not enable Stripe Live mode, create Live products or
subscriptions, or make real charges. Sandbox and Live credentials remain
server-side and independently managed.
