# Phase 6 Whole-App Performance — Baseline

Date: 2026-08-24
Environment: real Electron development app, authenticated real provider/catalog, 1536 × 960 initial viewport
Playback architecture: Chromium/native first, FFmpeg-HLS fallback where required

This document freezes the pre-optimization baseline. `scripts/phase6-performance.cjs` is a measurement-only Chrome DevTools Protocol harness; no production behavior had been changed when these measurements were recorded.

## Catalog and startup

| Measure | Fresh baseline |
| --- | ---: |
| Raw provider records | 284,334 |
| Live channels | 57,083 |
| Raw movie records | 179,812 |
| Grouped movie titles | 131,971 |
| Raw series records | 47,439 |
| Grouped series titles | 37,237 |
| Normalized episode arrays resident in the library | 0 (episode detail is lazy) |
| Home shell mounted | 22.4 s |
| Worker grouping complete/useful catalog | 41.8 s |
| Forced-GC renderer heap after grouping | 979.8 MB CDP / 992.2 MB `performance.memory` |
| Fresh quiet renderer RSS | 852.0 MB |
| Fresh quiet Electron main RSS | 122.5 MB |
| Fresh quiet renderer/main CPU | 0.9% / 0.4% |
| Workers | 1 after grouping; 2 after first Search (grouping + persistent Search) |

Fresh startup consumed about 52.9 renderer CPU-seconds before settling. The Electron main process consumed about 5.9 CPU-seconds. One clean forced-GC reading is not being used as leak evidence.

At 16.5 minutes, after navigation and Player testing, both main and renderer were idle at 0.0% CPU and no FFmpeg helper remained. macOS had compressed/reclaimed the renderer working set to 114.8 MB RSS; that OS working-set figure is not interchangeable with retained JavaScript heap.

## Required route transitions

Times are input to the first observable visual/route feedback. “Settled” requires a quiet DOM window and therefore includes existing transition duration. React timings are development Fiber timings where a commit was measurable.

| Transition | First feedback / route visible | Settled | Long task | Representative React commit |
| --- | ---: | ---: | ---: | ---: |
| Home → Live TV | 88.8 ms | 314.5 ms | 58 ms | 6.6 ms |
| Live TV → Movies | 61.1 ms | 497.3 ms | none | tree base 23.3 ms; commit not captured |
| Movies → Series | 49.4 ms | 376.7 ms | 67 ms | 5.4 ms |
| Series → Search | 33.8 ms | n/a on cold index pass | none | 0.1 ms warm |
| Search → Watchlist | 38.0 ms | 478.1 ms | none | 6.8 ms AppShell / 4.0 ms section |
| Watchlist → Downloads | 54.9 ms | 478.7 ms | none | 1.4 ms |
| Downloads → Settings | 31.6 ms | 244.8 ms | none | 1.2 ms |
| Settings → Home | 74.3 ms | 293.5 ms | none | 6.8 ms |

Three warm route cycles kept first feedback between 16.6 ms and 76.2 ms. Forced-GC heap after each cycle was 986.42 MB, 986.81 MB, and 986.95 MB; DOM nodes/listeners remained 464/223. This simple loop stabilized and did not show continuous retention.

## Scrolling and images

| Area | Frames | Average frame | Worst frame | >20 ms | >33 ms | >50 ms | Long tasks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Live virtualized list | 118 | 21.24 ms | 61.2 ms | 54 | 13 | 4 | 0 |
| Movies bounded grid | 149 | 16.85 ms | 39.5 ms | 3 | 2 | 0 | 0 |
| Series bounded grid | 151 | 16.59 ms | 18.0 ms | 0 | 0 | 0 | 0 |

Live virtualization remained bounded at 26–27 rows. Movies and Series used bounded rendering. Runtime images in Live, Movies, Series, Search, Watchlist, and Downloads had lazy loading, async decoding, fixed-aspect containers, and no failures in the measured passes. The asset layer has a bounded persisted URL cache (500), bounded failure cache (800), and six-hour failure TTL.

## Search

The worker-backed Search index is persistent so navigating away/back does not rebuild it.

| Action | Baseline |
| --- | ---: |
| First query while index was cold | >5 s to settle (10 correct results later appeared) |
| Warm query, including 220 ms debounce | 250.4 ms |
| Rapid typing final input → results | 187.7 ms |
| Clear → cleared UI | 16.9 ms |
| Forced-GC retained heap added by Search | about 43.3 MB |

The Search worker remains resident after first use. This is intentional reuse, but its memory is separately accounted for.

## Detail and Player

| Interaction | UI/route feedback | Useful/media completion |
| --- | ---: | ---: |
| Cold Movie Detail | 14.7 ms first feedback | 328.2 ms useful / 568.6 ms settled |
| Warm Movie Detail | 21.2 ms visible | — |
| Movie Play → Player | 15.2 ms feedback / 19.4 ms route | 356.4 ms controls / 587.5 ms settled |
| Pause / Play | 10.0 / 15.5 ms | immediate media state |
| Mute / Unmute | 17.5 / 25.2 ms | immediate media state |
| Settings open / close | 44.6 / 14.2 ms | — |
| Fullscreen enter / exit | 70.5 / 852.4 ms | macOS fullscreen transition |
| Timeline pointer preview | 0.5 ms | — |
| FFmpeg-HLS 75% seek | 65.7 ms timeline feedback | 8,631.3 ms media completion |
| Native 75% seek | 73.4 ms timeline feedback | >25 s timeout in this provider/network session |
| Player sidebar navigation | 6.3 ms first feedback | 2.5–4.35 s teardown/underlying route reveal |

FFmpeg seek time is not classified as UI latency. Native seek completion was provider/range/network dependent in this run; the control remained responsive. Fullscreen remained stable during active FFmpeg-HLS playback.

After Search and multiple Player sessions, forced-GC heap was about 1.034 GB, only about 4 MB above the post-Search retained heap. Player video nodes, FFmpeg helpers, and event-listener counts returned to baseline ranges, so there is no retention evidence for a Player leak in this pass.

## Pre-optimization findings

1. The dominant retained cost is the simultaneous hydrated raw catalog, grouped catalog output, category reference arrays, and (after Search) reusable index. Reducing this safely requires care because stable identities and worker architecture are contractual.
2. `prepareStartupExperience` performs a second full `flatMap`/dedupe, three full filters, movie/series/live grouping, category grouping, and sorting on the renderer solely for opportunistic thumbnail preload. The real catalog worker independently performs the production grouping. This duplicate renderer work is on the startup critical period and is not needed to render the dashboard.
3. Live scrolling is the only measured list with repeated >33 ms frames. Virtualization itself is working and must remain.
4. Warm React commits are small; blanket memoization is not justified.
5. Route feedback normally meets the ~100 ms target. Longer “settled” values include existing route motion/quiet-window accounting rather than an unresponsive click.
6. All audited renderer-to-main calls are asynchronous. Listener APIs expose cleanup closures. No synchronous IPC or catalog-sized high-frequency payload was found.
7. Temporary DOM/allocation spikes returned after forced GC. The measured navigation loop and Player lifecycle stabilized; neither is currently proven to leak.
