# Nexora Post-QA Phase 10 — Memory Architecture & Release Hardening

Date: 2026-08-25

Decision: **MEMORY STABLE — ARCHITECTURAL DEBT REMAINS**

Phase 10 used the authenticated Electron development app and the real provider catalog. No playback engine, Series identity, Watchlist identity, Sources semantics, EPG semantics, authentication, credential, download-encryption, fullscreen, or visual architecture was changed.

## Baseline

| Measurement | Before changes |
| --- | ---: |
| Source count | 1 |
| Raw catalog | 284,423 records |
| Live | 57,089 |
| Provider Movie records | 179,872 |
| Grouped Movies | 131,982 |
| Provider Series records | 47,462 |
| Grouped/normalized Series | 37,250 |
| Resident normalized episodes | 0; detail episodes remain lazy |
| Watchlist / history / downloads | 0 / 3 / 0 |
| Theme / avatar | Classic / initials |
| Cold catalog-ready post-GC renderer heap | 979 MB CDP / 991 MB `performance.memory` |
| First Search index retained cost | approximately 43 MB |
| Pre-refresh renderer heap | approximately 1.04 GB |
| Refresh peak renderer heap | 2.81 GB |
| Refresh post-GC renderer heap | 2.10 GB |
| Main RSS sampled during baseline refresh | up to approximately 663 MB |

External and ArrayBuffer memory were not separately exposed by this Electron/Chromium build. `Target.getTargets` also did not enumerate the dedicated workers, so active-worker conclusions use resource/lifecycle evidence: one persistent grouping worker and one lazily created shared Search worker. No increasing worker resource generation was observed.

## Methodology

- Cold-start measurements were taken at loading, catalog-ready, Home, route traversal, first Search and post-GC.
- A real Sources refresh was reproduced before code changes. Numeric heap sampling ran every 250–500 ms; GC was forced only through the development CDP `HeapProfiler` API.
- `Runtime.queryObjects(Array.prototype)` proved old/new large-array coexistence. Its object handle was then recognized as measurement-intrusive; later leak conclusions use snapshots taken before the census or probes that return only primitive summaries.
- React current/alternate hook ownership was traced by array identity and length without returning catalog data.
- Refresh completion required both the real persistence promise and a grouping-worker generation publish before the settle/GC snapshot.
- The final refresh soak used five consecutive real provider refreshes. The navigation soak used ten cycles and opened Movie Detail, Series Detail, and a real Series Player on every cycle.
- No provider URL, credential, token, title inventory, or decrypted vault value was recorded.

## Catalog ownership map

| Structure | Owner | Approximate size | Lifetime | Duplicate? | Needed? |
| --- | --- | ---: | --- | --- | --- |
| Persisted compact catalog | Electron database | 226 MB at baseline | durable | canonical disk copy | yes |
| Hydrated playlist items | `useUserData` / renderer | 284k records; dominant baseline owner | authenticated session/current generation | one current array after handoff | yes |
| Imported grouping input | `HomeDashboard` | 284k references | grouping request | previously a second full array for one source; now same array | yes, without the redundant copy |
| Grouped Live | renderer state/cache | about 57k objects | current catalog generation | old generation previously retained | yes |
| Grouped Movies | renderer state/cache | about 132k objects | current catalog generation | old generation previously retained | yes |
| Grouped Series | renderer state/cache | about 37k objects | current catalog generation | old generation previously retained | yes |
| Category arrays | grouping worker → renderer | largest observed 39k Live / 103k Movie references | current generation | one set after handoff | yes for bounded libraries |
| Combined Movie+Series / searchable arrays | `HomeDashboard` bounded cache | about 169k / 226k references | current generation | two legitimate current views; old generation cleared | yes |
| Grouping-worker clone | dedicated worker | one request generation | transient | old responses rejected by request ID | yes |
| Search documents/index | shared Search worker | +43 MB retained after first real query | current indexed generation | reset before catalog replacement | yes |
| Search normalized-text cache | renderer module | per indexed current item | current indexed generation | explicitly replaced before refresh | yes within a generation |
| Source summaries | `SourceManager` | one summary plus temporary counters | Sources route | no retained full duplicate found | yes |
| Favorites/history | renderer small arrays + protected sidecars | tiny relative to catalog | session/durable | no full-catalog write remains | yes |
| EPG map/cache | EPG service | data-dependent; 8,283 mappings in source summary | TTL/cache lifetime | no route duplicate found | yes |
| Artwork | Chromium cache + bounded DOM | DOM held 3 images in memory snapshots | route/browser cache | no heap retention evidence | yes |

## Root causes and implementation

1. `useUserData.updatePlaylist()` published a new catalog while generic `saveUserData()` sanitized a second renderer copy, preload JSON-cloned it, main parsed the old 226 MB cache, main cloned/compacted the new records, and IPC returned the full result to the renderer.
   - Catalog mutations now use `cacheSetPlaylists` and return only completion/counts.
   - Main catalog writes are serialized.
   - The Refresh control remains busy until persistence completes, preventing user-request overlap.

2. A one-source catalog was flattened and deduplicated into another 284k-element array.
   - One source now reuses its item array. Multi-source deduplication remains last-record-wins and no longer creates an `items.map()` tuple array.

3. WeakMap caches were keyed by React-owned playlist/group arrays. React could legitimately retain the key, indirectly retaining a whole superseded grouped generation.
   - Grouped ownership is now one explicit published generation.
   - Combined views are a bounded two-entry cache for the current generation and are cleared before refresh.
   - Two entries are required: reducing this to one reproduced a 4.88-second Search → Watchlist regression with a populated Watchlist; the bounded two-entry result restored feedback to 22 ms.

4. Publishing a replacement left old route closures/fibers alive around the handoff.
   - The worker publishes atomically to the current cache, then `App` remounts the dashboard from that already-ready generation. No loading gap or regroup is introduced.
   - Request IDs still reject stale worker responses.

5. Search ownership was released only after the replacement generation was already built. With a prewarmed real Search index, consecutive refreshes retained 2.15 GB and then 3.20 GB post-GC.
   - Search index/text/combined ownership is invalidated at refresh start, before provider fetch.
   - An idle shared Search worker is terminated; an active one receives a generation reset.
   - Search rebuilds once after a real refresh (5.26 s measured) and ordinary away/back reuse remains immediate (0.1 ms measured).

6. Watchlist persistence still read and rewrote the whole catalog in main.
   - Favorites now use the same queued, protected small-slice architecture as history.
   - Existing sidecar data is authoritative during full catalog writes.

## Before / after

| Area | Before | After | Root Cause | Fix | Result |
| --- | --- | --- | --- | --- | --- |
| Startup | about 979 MB CDP post-GC | about 1.00–1.03 GB CDP post-GC | Current 284k catalog and grouped structures | no startup tradeoff introduced | **NOT A LEAK** |
| Catalog ownership | old/new raw and grouped generations coexisted | one current large array at every hook-owned size | WeakMap keys and generation handoff | explicit current generation + cached remount | **FIXED** |
| One-source input | separate 284k imported array | same array identity as source items | unnecessary deduplication | single-source fast path | **IMPROVED** |
| Refresh peak | 2.81 GB | 2.20–2.45 GB depending on provider response/GC timing | simultaneous renderer/main/worker/persistence copies | dedicated IPC, sequencing, generation release | **IMPROVED** (about 13–22%) |
| Refresh post-GC | 2.10 GB and old/new arrays proven | 1.325 GB stable five-refresh plateau | stale catalog generations | atomic generation handoff | **FIXED** (about 37% lower) |
| Indexed refresh | 2.15 GB then 3.20 GB on the next refresh | 1.383 GB, matching ordinary refreshed-generation range | index released too late | invalidate before fetch | **FIXED** |
| Worker count | one grouping + optional Search; no increasing count proven | same architecture; idle Search generation torn down for refresh | stale index lifetime | generation reset/teardown | **FIXED** |
| Search index | +43 MB after first query | +43 MB current generation; one rebuild after refresh, reused away/back | legitimate FlexSearch index | generation-scoped lifecycle | **NOT A LEAK** |
| Series normalization | 37,250 groups, episodes lazy | unchanged | required normalized structures | semantics untouched | **NOT A LEAK** |
| Source summaries | temporary scan on Sources | unchanged ownership; no retained clone | real count derivation | no speculative change | **NOT A LEAK** |
| Watchlist persistence | full-cache main read/write | protected `favorites.json` slice | generic full-cache handler | queued sidecar | **FIXED** |
| History/progress | Phase 9 sidecar | unchanged and verified | already fixed | no change | **NOT A LEAK** |
| Route retention | Phase 9 ordinary routes stable | 10 detail/Player cycles plateaued | bounded route state/browser caches | generation handoff + existing cleanup | **FIXED** |
| Images | no renderer-heap proof | no renderer-heap proof | browser decoded/GPU cache | no blind purge | **DATA-DEPENDENT** |
| EPG | TTL-backed shared cache | unchanged | legitimate mapping cache | no change | **NOT A LEAK** |
| Player cleanup | Phase 9 clean | 10 real exits; zero final FFmpeg/mpv/temp dirs | existing lifecycle | no playback change | **NOT A LEAK** |

## Five-refresh soak

All values below are bytes except RSS (KB). The initial fully published cold post-GC heap was approximately 1.01 GB.

| Refresh | Peak heap | Post-GC heap | Renderer RSS KB | Main RSS KB | Generation |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2,100,951,212 | 1,356,149,735 | 1,619,136 | 126,640 | 2 |
| 2 | 2,448,474,583 | 1,326,219,596 | 1,650,128 | 131,376 | 3 |
| 3 | 2,428,286,669 | 1,325,173,312 | 1,670,272 | 129,648 | 4 |
| 4 | 2,419,948,741 | 1,324,912,788 | 1,704,896 | 202,784 | 5 |
| 5 | 2,422,105,726 | 1,324,920,696 | 1,687,232 | 127,808 | 6 |

Post-GC heap changed by less than 1.3 MB across refreshes 2–5. Main RSS returned near its baseline after each write. Renderer RSS fluctuated within Chromium allocator/cache behavior and did not rise monotonically.

## Ten-cycle navigation/detail/Player soak

Each cycle traversed Home → Live → Movies → Movie Detail → Back → Series → Series Detail → real episode Player → Back → Search → Watchlist → Downloads → Settings → Home.

| Cycle | Heap pre-GC | Heap post-GC | Renderer RSS KB | Main RSS KB | Player |
| ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 1,356,267,349 | 1,333,359,466 | 1,637,120 | 174,256 | opened/exited |
| 2 | 1,351,247,485 | 1,333,736,202 | 1,650,096 | 176,112 | opened/exited |
| 3 | 1,351,306,639 | 1,333,928,986 | 1,661,392 | 146,432 | opened/exited |
| 4 | 1,348,817,249 | 1,334,115,606 | 1,650,320 | 139,008 | opened/exited |
| 5 | 1,349,073,213 | 1,334,495,950 | 1,634,544 | 139,360 | opened/exited |
| 6 | 1,349,541,190 | 1,334,526,322 | 1,612,960 | 134,240 | opened/exited |
| 7 | 1,349,322,102 | 1,334,699,218 | 1,552,352 | 122,512 | opened/exited |
| 8 | 1,350,062,081 | 1,334,787,334 | 1,610,912 | 141,168 | opened/exited |
| 9 | 1,350,017,150 | 1,336,143,822 | 1,597,104 | 131,376 | opened/exited |
| 10 | 1,350,880,070 | 1,336,174,659 | 1,613,312 | 136,720 | opened/exited |

Post-GC growth was approximately 2.8 MB (0.2%) across all ten cycles: a stable plateau, not continuous route-by-route accumulation.

## Performance guardrails and Electron QA

- Warm route feedback after the final bounded cache: Live 51.3 ms, Movies 59.5 ms, Series 50.8 ms, Search 30.3 ms, Watchlist 22.1 ms, Downloads 18.2 ms, Settings 17.5 ms, Home 35.6 ms.
- Live virtualized scrolling: 16.68 ms average, 17.4 ms p95, 46.5 ms max, zero frames over 50 ms, zero long tasks, maximum 27 mounted rows.
- Live Electron renderer viewport QA at 1536×960, 1200×820 and 900×760 found exact viewport/document widths and no horizontal overflow. Route feedback was normally below 100 ms; the first 1536 Live mount was 126 ms and the compact Watchlist pass contained one 96 ms long task while first feedback remained 6.5 ms.
- Electron's remote-debug Browser target did not expose `Browser.getWindowForTarget`, and macOS accessibility did not expose the window to System Events. Actual Phase 9 window-resize/fullscreen evidence remains valid; Phase 10 changed no CSS or layout.
- Search rebuilt once after refresh in 5.26 s and returned 12 real results; away/back reuse returned the same result set in 0.1 ms.

## Crash and resource cleanup

- No Electron or renderer crash, out-of-memory event, unhandled rejection, or FFmpeg abnormal exit occurred during the final refresh/navigation soaks.
- The development diagnostics configuration attempted the existing optional mpv path for the selected MKV during the ten-cycle harness, failed with SIGABRT, and continued to the approved FFmpeg-HLS fallback. Phase 10 did not enable or modify that experimental path; packaged production routing remains unchanged. Final process cleanup found zero mpv/libmpv/FFmpeg processes.
- Final cleanup found zero stale Nexora transcode directories, atomic-write temps, or catalog-generation temp files.
- The real user state was restored exactly: one source, 284,423 raw records, zero Watchlist, three history records, zero downloads, Classic theme and initials avatar.

## Validation

- Production-scoped ESLint (`src electron backend vite.config.js`): **PASS**.
- Production build: **PASS — 2,338 modules**.
- Complete currently discoverable active Node suite: **102/102 PASS**.
- Player, Playback/Electron, Watchlist, Series normalization, Sources, Phase 2.1, Phase 3.1, Security, Credentials and Diagnostics are included in the 102-test run.
- Focused catalog Search generation-cache regression: **PASS**.
- `git diff --check`: **PASS**.
- Repository-wide `npm run lint`: **43 inherited errors exclusively under `NEXORA_PLAYER_DEVELOPER_HANDOFF/`**; active production code is clean.

## Remaining architectural debt

- A freshly fetched provider generation retains roughly 300–350 MB more than the compact disk-hydrated generation because live provider response objects carry richer transient/runtime metadata. The hook census proves one current array at each large size; this is current-generation ownership, not old-generation leakage. Converging refresh objects to the compact restart representation would require a separate metadata-compatibility audit.
- Refresh still has a bounded 2.2–2.45 GB transient peak while provider results, main-process parse/compaction, persistence JSON and worker grouping overlap. The peak no longer accumulates across generations, but splitting the catalog database or streaming/transferable worker inputs would be a future architecture project.
- Chromium renderer RSS remains above post-GC heap because V8/Chromium retain allocator pages and browser caches; it fluctuated rather than growing monotonically.

## Readiness decision

**MEMORY STABLE — ARCHITECTURAL DEBT REMAINS**

Old catalog/search generations are collectible, five real refreshes plateau, ten real detail/Player navigation cycles plateau, workers do not multiply, history/Watchlist no longer rewrite the full catalog, and performance guardrails remain acceptable. Packaging should still account for the bounded refresh peak and the documented richer refreshed-generation baseline; no claim is made that the approximately 1 GB catalog footprint has been eliminated.
