# Nexora Phase 9 Release QA

Date: 2026-08-25
Classification: **DEVELOPMENT READY — RELEASE BLOCKED**

Phase 9 used the authenticated Electron development app and the real provider catalog. It did not change playback engines, Series/Watchlist identity, Sources/EPG architecture, authentication, credentials, branding assets, signing, packaging, or dormant experimental code.

## Initial and final user state

| State | Initial | Final |
| --- | ---: | ---: |
| Connected sources | 1 | 1 |
| Raw catalog | 284,364 | 284,423 after an intentional real refresh |
| Live | 57,083 | 57,089 |
| Movies | 179,830 | 179,872 |
| Series records | 47,451 | 47,462 |
| Grouped Movies | 131,991 | 131,982 |
| Grouped Series | 37,246 sampled | 37,246 sampled |
| Watchlist | 0 | 0 |
| History | 2 | exact two-entry pre-QA backup restored |
| Downloads | 0 | 0 |
| Theme | Classic | Classic; settings file restored byte-for-byte |
| Avatar | Initials fallback | Initials fallback; temporary photo removed |

Credentials and complete provider URLs were excluded from screenshots and this report. The refreshed provider counts are legitimate provider changes and were intentionally retained; local Watchlist/history/theme/avatar state was restored.

## Method

For every suspected issue the order was: reproduce in the real app, capture logs/runtime evidence, identify the root cause, classify it, apply the smallest local fix, run focused tests, repeat the Electron flow, and then run the complete suite. Synthetic CDP input was used only to drive the real Electron UI and collect timing/heap evidence; provider, media, EPG, artwork, and cast data remained real.

## Area results

| Area | Result | Issues Found | Fix | Evidence |
| --- | --- | --- | --- | --- |
| Login/session | PASS | No form remount during slide changes; isolated invalid login returned the real safe error. Successful credential re-entry was intentionally not attempted. | None | `login-1536x960.png`; authenticated restarts; four slides, Previous/Next, Pause/Resume, password visibility, Remember checkbox, and reduced-motion no-rotation check passed. |
| Home | PASS | No fictional content. Arabic history was readable after exact UTF-8 state restore. | None | `home-1536x960.png`, `home-900x760.png`. |
| Live TV | PASS | Tested category switching, search/clear, large virtualized scrolling, channel selection/favorite, and multiple real working streams. Sampled channels lacked usable NOW/NEXT despite 8,283 mapped channels. | None | `live-1536x960.png`, `live-player-working-1536x960.png`. EPG result is DATA-DEPENDENT. |
| Live failure recovery | DATA-DEPENDENT | No naturally stable failing Live channel was available in the sampled set. | None | No failed-Live screenshot was fabricated. A real VOD/transcode failure exercised the same modern recovery card. |
| Movies | PASS | Filters, scrolling, artwork fallback, multiple details, Watchlist, cast, RTL-safe content, and bounded 42-card rendering passed. | None | `movies-1536x960.png`. |
| Movie Detail | PASS | Single-version Movie correctly had no selector; 34 real cast records; no companies/networks shown as actors. | None | `movie-detail-1536x960.png`. |
| Native Movie Player | PASS | MP4 first frame, transport, keyboard, volume/mute, menus, details, progress, Back, sidebar, and repeated fullscreen passed. | None | `native-movie-player-1536x960.png`; real seek completion 4.36–7.95 s while UI feedback remained immediate. |
| FFmpeg-HLS Movie Player | FIXED | Reproduced two main-process SIGABRT crashes caused by overlapping 226 MB catalog rewrites on 5-second progress saves. | History-only queued sidecar, dead atomic-temp cleanup, and authoritative-sidecar protection during full saves. Playback/fullscreen callbacks were not changed. | Two macOS crash reports; post-fix >60 s playback, two real seeks, five synchronized fullscreen cycles, `ffmpeg-hls-movie-player-1536x960.png`; no crash/orphan/temp residue after normal exit. |
| Player failure card | FIXED | Single-source failure falsely offered “Try another source” and Fullscreen. | Recovery model now offers Retry for one source, alternate only when one exists, and never Fullscreen. | Real 404/zero-frame failure plus focused Player model test. The intermittent provider failure did not recur after the final patch. |
| Series library | PASS | Multi/single-season records, Arabic identity, real episode metadata, grouped counts, and no fake episode-as-Series behavior passed. | None | `series-1536x960.png`; normalization suite passed. |
| Series Detail | PASS | Real 15-episode Arabic Series, season order, progress, cast, loading hierarchy, and RTL passed. | None | `series-detail-1536x960.png`. |
| Series Player | PASS | Episode identity/switching, Up Next, watched/selected state, transport, fullscreen, Back, and sidebar passed. Center feedback horizontal delta was 0.004 px relative to the video viewport. | None | `series-player-1536x960.png`. |
| Search | PASS | Cmd+K, Escape clear, rapid typing, RTL, Live/Movie/Series results, and navigation passed. One search worker resource was created and reused. | None | `search-arabic-1536x960.png`; rapid typing produced no long task. |
| Watchlist | PASS | Temporary Movie/Series/Live population, tabs, metadata, Resume/Watch, Edit/Remove, and restart persistence passed. | None | `watchlist-populated-1536x960.png`, `watchlist-restored-1536x960.png`; final count 0. |
| Downloads | DATA-DEPENDENT | Account has zero downloads; populated/offline states could not be honestly exercised. | None | `downloads-empty-1536x960.png`; encryption tests retained and passed. |
| Settings | FIXED | Sidebar Premium reset Settings → About to General; malformed avatar error remained after Remove. | Preserved active Settings tab while opening Premium; cleared stale avatar validation on Remove. | `settings-1536x960.png`, `about-1536x960.png`, `premium-1536x960.png`, `profile-photo-test-1536x960.png`. |
| Sources | PASS | Real refresh completed with updated counts and preserved the sentinel Watchlist item and authoritative history. Removing the only source was intentionally not attempted. | Sidecar-authority fix prevents stale full saves from erasing progress. | `sources-1536x960.png`; source remained one after restart. |
| Premium | FIXED | Origin page was not restored from sidebar entry. | Removed the Settings reset from modal open; About remained selected before and after Escape close. | `premium-1536x960.png`; focused `aria-selected` retest. No purchase attempted. |
| Themes | PASS | Classic/Ocean/Forest/Midnight propagated through all eight primary sections. | None | Runtime accents `#3157FF`, `#00B7FF`, `#2FA36B`, `#8FA3BF`; Classic restored. |
| Profile picture | FIXED | Crop/save/replace/restart/remove passed; stale malformed-input error was the only defect. | Clear the error when removing the avatar. | 320×320 JPEG crop, malformed JSON safely rejected, exact settings backup restored. |
| Responsive/window | FIXED | Actual 900×760 was impossible because BrowserWindow clamped to 1024 px. | Lowered only `minWidth` from 1024 to 900. | Real `innerWidth=900`, zero horizontal overflow across eight routes; `home-900x760.png`. |
| Branding regression | BLOCKED BY ASSET | No legacy IPTV PLAYER lockup appeared. Official compact X/platform icons/startup remain unavailable. | None; no unofficial asset created. | Phase 8 map plus current runtime screenshots. |
| Legacy reachability | PASS | No old Settings, Premium, account, Sources, Player error, Angular UI, or IPTV PLAYER branding appeared on production routes. | None | Full navigation/history torture path and runtime screenshots. |
| Resource cleanup | PASS | A development-only Vite page reload during active FFmpeg playback left one child and a later final sweep found its inactive 39 MB HLS directory; ordinary Player exits did not reproduce either condition. | Existing startup cleanup reclaimed the child in 229 ms; the exact inactive QA directory was removed after confirming it had no owner. No production code change was made from HMR-only behavior. | Final normal Live Player exit: zero video and zero FFmpeg child; final temp sweep: zero `nexora-transcode-*` directories. |

## Bugs

| ID | Severity | Reproduction | Root Cause | Files | Fix | Regression Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P9-001 | CRITICAL | Play the real MKV Movie long enough for repeated autosaves; main RSS rose to ~707 MB, multiple 200+ MB temp writes accumulated, then Electron SIGABRTed. Reproduced twice. | `cache:set-history` read and atomically rewrote the full 226 MB cache every five seconds; writes overlapped. | `electron/main.cjs`, `electron/credential-vault.cjs`, `electron/cache-slice-store.cjs` | Queue and protect only `history.json`; remove only dead-owner atomic temps at startup. | 20 focused cache/credential/transcode tests; real >60 s MKV; no catalog mtime change; zero temp files. | FIXED |
| P9-002 | CRITICAL | A full source save with a stale history array replaced the new sidecar with `[]`. | First P9-001 implementation allowed full-cache writes to re-own sidecar history. | `electron/main.cjs`, `electron/cache-slice-store.cjs`, test | Existing sidecar is authoritative; reads wait for earlier queued writes; full saves seed but do not overwrite an existing sidecar. | Intentional stale `cacheSet({history: []})` left both original entries intact; source refresh and restart preserved them. | FIXED |
| P9-003 | MEDIUM | Real single-source failure displayed alternate-source and Fullscreen recovery actions. | Recovery UI assumed every error had another source and always accepted fullscreen. | `src/player/HlsPlayer.jsx`, `src/player/playerShellModel.js`, test | Source-count-aware Retry/alternate model; fullscreen is never a failure action. | Player model test plus real failure evidence. | FIXED |
| P9-004 | MEDIUM | Settings → About → sidebar Premium → Escape returned to General. | Premium open incremented the Settings reset token. | `src/pages/HomeDashboard.jsx` | Preserve the existing Settings tab while modal history owns close/back. | About stayed `aria-selected=true` through open and Escape close. | FIXED |
| P9-005 | MEDIUM | `window.resizeTo(900,760)` produced 1024×760. | BrowserWindow minimum width was 1024. | `electron/main.cjs` | Set approved minimum width to 900. | Actual 900×760 and eight-route overflow matrix passed. | FIXED |
| P9-006 | LOW | Select malformed avatar file, then Remove a valid temporary avatar; error remained. | Remove updated the photo but did not clear `avatarError`. | `src/components/SettingsSection.jsx` | Clear the existing validation state in Remove. | Valid → malformed → Remove returned to clean initials/Choose state. | FIXED |
| P9-007 | MEDIUM | Refresh the 284k catalog: renderer peaked at 392% CPU / 3.38 GB RSS and retained ~2.84 GB used heap after GC until restart. | Real catalog, structured worker clones, grouped results, and prior React generation coexist during/after refresh. | Inspected `useUserData`, `HomeDashboard`, grouping worker; unchanged | No low-risk Phase 9 change. Ordinary loops stabilize; proving/fixing repeated-refresh growth requires the future catalog-memory architecture work explicitly excluded from this phase. | Clean restart returned to ~274 MB; three route loops stabilized at 274.35/274.78/274.91 MB. | OPEN — FUTURE ARCHITECTURAL WORK |

## Performance and long session

- Clean-loop visible feedback (three cycles): Live 28.7–57.3 ms, Movies 24.4–34.2 ms, Series 26.6–28.5 ms, Search 23.4–34.0 ms, Watchlist 22.3–36.1 ms, Downloads 18.5–35.6 ms, Settings 36.4–45.3 ms, Home 37.6–43.1 ms.
- All were below the normal ~100 ms feedback target. The first temporary-populated Watchlist visit had one 222 ms resolver long task; later visits had none and final Watchlist is empty.
- Forced-GC heap after three ordinary cycles: 274.35 MB → 274.78 MB → 274.91 MB. DOM nodes stayed 204 and listeners stayed 189; no continuous growth was found.
- Source refresh is the exception described as P9-007. It is not called a leak because repeated unbounded growth was not proven, but the retained catalog-sized generation is real and documented.
- Search worker was created once and reused; rapid typing had no long tasks.
- Live scroll averaged 16.7 ms/frame (p95 17.4 ms); Movies scroll averaged 16.61 ms/frame. No scroll long task was observed.

## Playback/fullscreen/EPG/source persistence

- Production remained Chromium/native → FFmpeg-HLS fallback. No mpv/libmpv/IOSurface production path ran.
- Native and FFmpeg-HLS control feedback remained generally 2–73 ms. Media seek completion was measured separately and never reported as UI latency.
- FFmpeg-HLS completed five properly spaced playing fullscreen enter/exit cycles plus paused and post-seek cycles without Electron/renderer crash or SIGABRT. Final Live fullscreen enter/exit measured 58/48.8 ms and is captured in `fullscreen-live-player.png`.
- Source refresh changed provider counts but kept exactly one source, real source type/status, 8,283 EPG mappings, temporary Watchlist sentinel, and sidecar history across restart.
- Sampled channels did not yield usable current/next programme data, so detailed EPG presentation remains DATA-DEPENDENT and no guide was fabricated.

## Screenshots

Evidence is under `screenshots/post-qa-phase-9/`. It includes Login, Home, actual 900×760 Home, Live, working Live Player, Movies, Movie Detail, native Player, FFmpeg-HLS Player, Series, Series Detail, Series Player, Search, populated/restored Watchlist, Downloads, Settings, Sources, About, Premium, profile-photo QA, and fullscreen Live Player. A failing Live screenshot is absent because that state was not naturally available.

## Validation

- Production-scoped ESLint (`src electron backend vite.config.js`): **PASS**.
- Production build: **PASS**, 2,337 modules.
- Full active Node suite with loopback permission: **151/151 PASS**.
- Player: **23/23 PASS**.
- Playback/Electron: **24/24 PASS**.
- Watchlist + Series normalization + Phase 2.1 + Phase 3.1: **28/28 PASS**.
- Sources: **4/4 PASS**.
- Security: **7/7 PASS**.
- Credentials: **5/5 PASS**.
- Diagnostics: **6/6 PASS**.
- `git diff --check`: **PASS**.
- Repository-wide `npm run lint`: **43 inherited errors exclusively under `NEXORA_PLAYER_DEVELOPER_HANDOFF/`**. Active production source is clean; the archive was not modified to hide them.

## Remaining blockers

1. Signing/notarization credentials and unsigned distribution preparation are outside Phase 9.
2. Official standalone blue-X, compact monochrome symbol, X-first startup animation, final Windows ICO, and final macOS icon remain **BLOCKED BY ASSET**.
3. P9-007 source-refresh/catalog-generation memory requires future architectural work; ordinary navigation memory is stable.
4. Populated Downloads, naturally failing Live, and sampled NOW/NEXT EPG remain DATA-DEPENDENT.

## Final decision

**DEVELOPMENT READY — RELEASE BLOCKED**

The real application survived the authenticated regression matrix after the confirmed fixes. It is not classified release-ready: final official platform assets, signing/notarization, unsigned distribution preparation, and the documented source-refresh memory debt remain outside this phase.
