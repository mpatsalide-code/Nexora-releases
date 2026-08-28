# Nexora Offline Download Encryption

## Scope

This pass hardens Nexora's existing offline-download path without changing the
Downloads UI or playback engines. Completed Movie and Series downloads are
stored in application-owned `.nexora` containers and are decrypted only by the
Nexora main-process local proxy during authorized playback.

## Before the hardening pass

The existing implementation already used chunked AES-256-GCM for most new
downloads and supported range reads for seeking. The audit found four gaps:

1. A device-wide key was stored in `download-key-local.bin` outside the
   credential vault.
2. If key creation failed, download code fell back to writing plaintext.
3. The local proxy accepted `/local?path=...` and served legacy plaintext files.
4. Persisted download records included provider source URLs and request headers.

## Current storage and key ownership

- Every new download gets a unique random 256-bit key.
- The key is wrapped with Nexora's existing safeStorage-backed credential-vault
  master key.
- Wrapped keys and encrypted retry metadata live in
  `database/download-keys.json`, outside the Downloads directory.
- The record binds the key to the Nexora authenticated user ID.
- A different account receives a safe unavailable result and cannot unwrap the
  key.
- Provider URLs and headers needed for retry are encrypted metadata, not
  download-record fields.

The encrypted media itself has an application-owned `NEXENC01` container header
and independently authenticated AES-GCM chunks. IVs and authentication tags are
part of the encrypted container format; keys are never stored beside media.

## Playback path

The renderer requests playback by download ID and authenticated owner ID. The
main process resolves the stored record, unwraps the key, validates the
authenticated container, and returns only a short-lived opaque local playback
grant. The renderer never receives an absolute media path or decryption key.

The local proxy:

- rejects direct `/local?path=...` access;
- requires a capability grant;
- validates the grant's item-directory boundary;
- rejects plaintext or malformed containers;
- streams decrypted ranges in memory;
- rewrites encrypted HLS manifests to token-scoped segment URLs.

## Cleanup and migration

On startup, Nexora scans managed download records and item directories. Legacy
plaintext files and encrypted files without a matching vault key are moved to
Trash (or removed where Trash is unavailable), removed from the download list,
and reported through the existing one-shot security notice. New downloads fail
closed if secure storage is unavailable; there is no plaintext fallback.
The retired device-wide key artifacts (`download-key-local.bin`,
`download-key.enc`, and `download-key-scheme.json`) are removed after this
purge. This migration removes generated legacy key material only; it does not
remove catalog, history, settings, credentials, or source records.

Cancel, failed-write cleanup, removal, app quit, and crash/startup recovery do
not create a persistent plaintext media file. Download retry uses the encrypted
metadata sidecar and the same per-download key.

## Validation

Focused Download/security suite: **11/11 passed**.

Coverage includes:

- unique per-download keys;
- vault-wrapped key metadata;
- wrong-account rejection;
- tampered key metadata rejection;
- AES-GCM round trip;
- wrong-key rejection;
- modified ciphertext/tag rejection;
- truncated/resumable container behavior;
- opaque local playback grants;
- rejection of direct local paths and plaintext fallback.

The complete active Node suite passed **143/143**. The fresh unsigned arm64
package at `/private/tmp/nexora-download-security-20260827-final/` passed the
Phase 11 package verifier (`forbiddenEntries=0`) and loaded the packaged
renderer successfully. The final package scan found no owned-production
secret-like values or plaintext playback fallback. Real provider download QA
was **DATA-DEPENDENT** because the authenticated installed account had no
remaining managed download after the security purge; no large test download was
created solely to populate the screen.

## Security boundary

Encrypted offline storage protects media at rest from ordinary file copying and
direct VLC/QuickTime opening. It does not prevent screen recording, memory
inspection by a determined local attacker, or capture of frames while Nexora is
authorized to play the content. This is not a replacement for provider-level
DRM such as Widevine or FairPlay.
