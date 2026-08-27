# Nexora Phase 11 Release Blockers

Date: 2026-08-25

| ID | Item | macOS | Windows | Severity | Owner/Requirement | Status |
| --- | --- | --- | --- | --- | --- | --- |
| P11-001 | Official standalone blue-X | Blocked | Blocked | Release | Official brand asset supplier | BLOCKED BY ASSET |
| P11-002 | Compact monochrome symbol | Blocked | Blocked | Release | Official brand asset supplier | BLOCKED BY ASSET |
| P11-003 | Final X-first startup identity | Blocked | Blocked | Release | Official startup asset | BLOCKED BY ASSET |
| P11-004 | Final Windows ICO | Blocked | Blocked | Release | Official standalone symbol | BLOCKED BY ASSET |
| P11-005 | Final macOS ICNS | Blocked | N/A | Release | Official standalone symbol | BLOCKED BY ASSET |
| P11-006 | macOS Developer ID Application signing | Blocked | N/A | Release | Apple Developer ID certificate in keychain | SIGNING BLOCKED |
| P11-007 | Apple notarization credentials | Blocked | N/A | Release | Apple ID/API key/keychain profile | NOTARIZATION BLOCKED |
| P11-008 | Windows Authenticode signing | N/A | Blocked | Release | Windows signing certificate/service configuration | SIGNING BLOCKED |
| P11-009 | Windows packaged FFmpeg | N/A | Blocked | Critical | Build Windows-target dependencies on Windows/CI | BLOCKED BY TARGET BUILD |
| P11-010 | Real Windows runtime QA | N/A | Blocked | Release | Windows machine/VM | DATA-DEPENDENT / NOT RUN |
| P11-011 | Real authenticated packaged playback | Blocked | Blocked | High | Valid QA session/provider state | DATA-DEPENDENT |
| P11-012 | Populated Downloads QA | Blocked | Blocked | Medium | Real downloadable provider content | DATA-DEPENDENT |
| P11-013 | Published updater feed | Blocked | Blocked | Release | Authorized release publication | NOT AUTHORIZED |
| P11-014 | Runtime license/legal review | Review | Review | Legal | Human/legal review | HUMAN ACTION REQUIRED |

The Windows blocker is evidence-based: a macOS cross-build produced a `Mach-O 64-bit executable arm64` at `resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg`, which cannot run on Windows. The artifact was not treated as distributable.
