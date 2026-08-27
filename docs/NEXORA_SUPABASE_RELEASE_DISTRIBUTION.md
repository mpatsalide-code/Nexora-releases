# Nexora Supabase Release Distribution

Phase 11.7 establishes the release metadata contract for the future Nexora
website. It does not publish a stable release, sign an artifact, or change
the Electron application.

## Project and current state

- Supabase project: `Nexora`
- Project ref: `tvnwnatpkmkjpsiwaxcx`
- Region: `eu-north-1`
- Existing auth, profiles, favorites, watch history, subscriptions, bug
  reports, and checkout/webhook functions are unchanged.
- No prior release/download table or release storage bucket existed.

## Database model

Migration:

`supabase/migrations/20260826160000_nexora_release_distribution.sql`

Table:

`public.nexora_releases`

Fields:

| Field | Meaning |
| --- | --- |
| `id` | Internal UUID |
| `version` | Nexora version, for example `0.1.9` |
| `platform` | `macos` or `windows` |
| `architecture` | `arm64` or `x64` |
| `channel` | `qa`, `beta`, or `stable` |
| `status` | `available`, `blocked`, or `deprecated` |
| `file_name` | Download filename, when an artifact exists |
| `storage_path` | Private object path; never exposed by the public view |
| `download_url` | Public URL only after a release is explicitly public |
| `file_size_bytes` | Exact artifact size |
| `sha256` | Exact SHA-256; admin/server metadata only |
| `release_notes` | Optional release notes |
| `minimum_os_version` | Optional minimum supported OS |
| `is_public` | Explicit website visibility gate |
| `created_at` / `updated_at` | Audit timestamps |

The table enforces supported platform/architecture/channel/status values,
prevents duplicate assets for the same version/platform/architecture/channel,
requires size and SHA-256 for available artifacts, and prevents a blocked
or deprecated row from being marked public.

## RLS and public read path

RLS is enabled on `public.nexora_releases`.

Anonymous and authenticated clients have no write access. They can read:

1. rows where `is_public = true`; or
2. blocked rows that have no download URL, so the website can honestly show
   that a platform is unavailable.

The website-facing view is:

`public.public_nexora_downloads`

It is created with `security_invoker = true` and includes only:

- `version`
- `platform`
- `architecture`
- `channel`
- `status`
- `is_public`
- `file_name`
- `file_size_bytes`
- `release_notes`
- `minimum_os_version`
- `download_url`
- timestamps

It does not expose `storage_path`, `sha256`, local paths, credentials,
signing information, or provider data.

Example website query:

```js
const { data, error } = await supabase
  .from('public_nexora_downloads')
  .select([
    'version',
    'platform',
    'architecture',
    'channel',
    'status',
    'is_public',
    'file_name',
    'file_size_bytes',
    'release_notes',
    'minimum_os_version',
    'download_url',
  ].join(','))
  .order('version', { ascending: false });
```

The browser uses the existing publishable/anon key only. Never use the
service-role key in Lovable or any other browser bundle.

## Release storage

No release bucket existed in the project audit. The migration and phase
documentation reserve the dedicated bucket name:

`nexora-releases`

The bucket should remain private while QA artifacts are being recorded.
Suggested object paths:

```text
macos/arm64/0.1.9/Nexora-0.1.9-mac-arm64-qa.zip
windows/x64/0.1.9/Nexora-0.1.9-windows-x64.zip
```

The Windows path is currently blocked and must not be created until a real,
verified Windows artifact exists.

This Codex environment has database access but does not expose a safe
service-role Storage file-upload operation. Therefore no binary was
pretended to be uploaded. The exact local artifact metadata was prepared for
recording, while the private object upload remains an admin release-workflow
step.

## Current release states

### macOS arm64 QA artifact

Source installed app bundle:

`/Applications/Nexora.app`

It passes the Phase 11 package verifier. The QA ZIP prepared for this phase
is:

`/private/tmp/nexora-website-release-20260827/Nexora-0.1.9-mac-arm64-qa.zip`

Its exact size is `149304681` bytes and its SHA-256 is
`9d0b585c6f488f9ff534b64cc5e85cd864319dfc3861da2cab6ccc1abbe68e89`.
Those values are recorded in the matching `nexora_releases` row. The binary
itself still needs to be uploaded to the private bucket by the protected
release operator before a download URL can be assigned.

Recommended metadata:

```json
{
  "version": "0.1.9",
  "platform": "macos",
  "architecture": "arm64",
  "channel": "qa",
  "status": "available",
  "is_public": false
}
```

Until the ZIP is uploaded, `download_url` remains `null`; the row must not
be marked public.

## GitHub handoff

The configured release repository is:

`mpatsalide-code/Nexora-releases`

It currently has releases through v0.1.8. A public-safe
`release-manifest.json` was committed there for website integrations, with
Supabase `public.public_nexora_downloads` documented as the canonical source.
The manifest exposes no credentials, storage internals, or private download
URL.

The current QA ZIP was not uploaded as a GitHub release asset because the
local GitHub CLI session is unauthenticated and the available GitHub connector
does not provide binary release-asset uploads. An authorized operator should
authenticate GitHub, create a QA/prerelease asset only if desired, then update
the private Supabase row with the verified asset URL.

### Windows x64

Windows remains:

```json
{
  "version": "0.1.9",
  "platform": "windows",
  "architecture": "x64",
  "channel": "stable",
  "status": "blocked",
  "is_public": false,
  "download_url": null
}
```

Do not upload or link the current macOS-generated Windows output.

## Lovable behavior

- Query `public_nexora_downloads`.
- For `status = available` and `is_public = true`, enable Download.
- For `status = available` and `is_public = false`, show `Private QA` or
  `Coming soon` in staging/admin-only previews; do not expose the URL.
- For `status = blocked`, disable the button and show `Coming soon`.
- Never infer availability from a filename alone.
- Format `file_size_bytes` for display; do not expose SHA-256 in the public UI
  unless a future release page explicitly needs it.

## Future production release workflow

```text
build
→ verify package and platform
→ sign/notarize
→ calculate SHA-256 and exact size
→ upload artifact to private nexora-releases storage
→ insert/update nexora_releases as available + is_public=false
→ perform admin/staging verification
→ set is_public=true
→ website reads the new row without a source-code redeploy
```

Stable publication, signing, notarization, Windows packaging, and website
deployment remain outside Phase 11.7.
