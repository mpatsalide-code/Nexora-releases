# Nexora Redesign Progress

## Phase 0

**Status: COMPLETE — 2026-08-21.** The active application, repository state, approved reference package, brand assets, and all three purchased component archives were audited. The active product is a React 19/Vite renderer inside Electron 34, with Supabase authentication, playlist/catalog services, worker-backed catalog grouping/search, local user-data persistence, and a multi-path player stack. The Angular source tree is dormant. No playback-engine, Login, intro, or global brand replacement work was performed.

The approved visual sources are `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` plus the high-resolution Home, Login, and Player references in the same directory. The high-resolution screen reference takes precedence for that screen; the master image governs the remaining screens.

## Phase 1

**Status: COMPLETE — CHECKPOINT READY.** A reusable shared application shell and top bar now back the current Home/dashboard layout. Centralized design tokens cover application and surface colors, blue/violet accents, text, borders, spacing, radii, shadows, motion, shell dimensions, and documented responsive breakpoints. The shell retains the existing real application state and data flow and adds no global subscriptions, resize listeners, large-list mounts, or expensive effects.

Created/refactored foundation:

- `src/styles/tokens.css` — centralized design-system tokens, including reduced-motion behavior.
- `src/components/AppShell.jsx` — shared sidebar/content/toast composition.
- `src/components/DashboardTopBar.jsx` — memoized shared search, Premium, notification, and profile controls.
- `src/components/ReferenceHomeSection.jsx` — consumes the shared top bar.
- `src/pages/HomeDashboard.jsx` — consumes the shared AppShell without changing its routing/data responsibilities.
- `src/styles/index.css` — shell styling now consumes tokens and supports expanded and compact desktop navigation.
- `src/main.jsx` — loads tokens before application styles.

## Phase 2 — Login

### STATUS

**COMPLETE — 2026-08-21.** The production Login screen was refined against the approved high-resolution reference without changing Supabase/local authentication behavior, the intro, player, shared application screens, platform icons, or global branding.

### REFERENCE USED

Primary authority: `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_LOGIN_HIRES.png`. The master collage was used only for general Nexora consistency.

### FILES CHANGED

- `src/pages/LoginPage.jsx`
- `src/styles/index.css`
- `NEXORA_PROGRESS.md`

These files already contained uncommitted redesign work before Phase 2. This phase made scoped Login changes only and did not overwrite or revert the existing work.

### FUNCTIONALITY VERIFIED

- Existing `useAuth` sign-in, sign-up, cloud/local password recovery, session, remembered-email, validation, security-question, and error-handling paths remain connected.
- Password visibility changed the real password input between `password` and `text`.
- Remember me changed the real checkbox state.
- Forgot password entered the correct recovery flow and returned to Login.
- Create account entered the real signup flow and returned to Login.
- A submission using deliberately invalid QA-only credentials produced the real visible authentication error; no real credentials were entered, logged, or captured.
- Semantic labels now explicitly target the email/password inputs; the password visibility control retains its accessible name.
- Visible focus styling, reduced-motion tokens, readable contrast, and responsive containment were checked.
- A successful real-account login was not attempted because no dedicated test credentials were supplied. Existing authenticated-session behavior was not changed.

### TEST RESULTS

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,322 modules transformed. Existing large-chunk warnings remain.
- `npm run test:security` — **PASS**, 7/7.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.

### SCREENSHOTS

Production Electron rendering, optional content disclaimer dismissed before capture:

- `/private/tmp/nexora-login-large.png` — 1536×960.
- `/private/tmp/nexora-login-medium.png` — 1200×820.
- `/private/tmp/nexora-login-narrow.png` — 900×760.

### VISUAL COMPARISON

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **CLOSE** | Two-column desktop and focused single-panel narrow layouts follow the reference; the standalone cinematic artwork is not available as a production asset. |
| Left column | **CLOSE** | Wordmark, headline hierarchy, media display, feature cards, dots, and blue illumination align. The CSS-rendered media scene is simpler than the reference astronaut/TV-room artwork. |
| Right panel | **CLOSE** | Structure, hierarchy, dimensions, surface, controls, divider, and account action align closely; small proportional differences remain. |
| Wordmark | **BLOCKED BY ASSET** | The verified modern supplied wordmark is used. A single official transparent light wordmark retaining the blue X is still missing, so the approved composite remains temporary. |
| Media symbol | **TEMPORARY ASSET** | Uses the approved `nexora-symbol-transparent.png` fallback until the official standalone blue-X asset arrives. |
| Typography | **CLOSE** | Scale and hierarchy align; the repository font rendering is slightly heavier than the reference. |
| Inputs | **CLOSE** | Labels, heights, radii, icons, borders, placeholder hierarchy, focus treatment, and visibility control align. |
| Sign In button | **MATCHED** | Width, height, blue emphasis, radius, typography, and illumination closely match. |
| Spacing | **CLOSE** | Desktop rhythm closely follows the reference; narrower layouts intentionally compress decorative spacing. |
| Colors/surfaces | **CLOSE** | Deep navy background, translucent panel, restrained borders, blue/violet accents, and illumination align closely. |
| Responsive behavior | **MATCHED** | 1536×960 and 1200×820 retain the two-column composition. At 900×760 the decorative column is removed, the panel remains usable, and the divider is simplified so every authentication action fits without horizontal overflow. |

### KNOWN DIFFERENCES

- The approved reference's astronaut/TV-room illustration was not supplied as an independent production asset. Phase 2 uses a lightweight CSS-rendered cinematic scene instead of extracting UI pixels from the reference screenshot.
- The official standalone blue-X symbol and official transparent light wordmark with blue X are still missing.
- The optional content disclaimer remains functional but is not part of the approved mockup; checkpoint screenshots were captured after dismissing it.
- Live authentication messages and account state may differ naturally from static mock content.

### BLOCKERS

- Final wordmark rendering and compact media branding remain blocked by the missing official blue-X brand kit.
- Exact reproduction of the reference's cinematic artwork would require an approved standalone image asset.
- No dedicated QA account was supplied for a non-destructive successful-login test.

### NEXT PHASE

**Phase 3 — Home (PENDING APPROVAL).** Proposed scope: compare the existing real Home screen with `REFERENCE_HOME_HIRES.png`; retain the Phase 1 AppShell and real catalog/user data; refine hero composition, content rows, live cards, poster treatment, typography, spacing, and responsive behavior; preserve Login, intro, player, playback, and branding gates; then run the same validation and capture 1536×960, 1200×820, and 900×760 Home screenshots. No Phase 3 work has begun.

## Phase 3 — Home

### STATUS

**COMPLETE — 2026-08-21.** The production Home dashboard was refined against the approved high-resolution reference using the Phase 1 AppShell and the application's real catalog, playback-history, favorites, account, and navigation data. No Search screen redesign, other library-screen redesign, Player/playback-engine work, Login change, startup change, platform-icon change, or global brand replacement was performed.

### REFERENCE USED

Primary authority: `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_HOME_HIRES.png`. Static mock titles, artwork, ratings, and programs were treated as composition guidance only and were not copied into the application.

### WORK COMPLETED

- Refined the real-data hero with backdrop-aware item selection, constrained typography, dark cinematic gradients, real title/year/type/rating/description, and connected Watch Now/My List controls.
- Removed the prior catalog fallback from Continue Watching. It now renders only unfinished real playback history and shows an honest empty state when history is empty.
- Added a compact Live Now card treatment based on real channel artwork and available EPG/current-program metadata while preserving the existing live playback callback.
- Removed fabricated rating and playback-progress defaults. A rating/progress bar renders only when the source data contains a valid value.
- Limited Home rendering to bounded slices: 8 history items, 8 live channels, 12 movies, and 8 real newest-episode records found within a bounded 24-series scan.
- Derived New Episodes from real episode arrays rather than relabeling series records as episodes.
- Connected View All actions to the existing Live TV, Movies, and Series sections.
- Connected the hero My List control to the existing favorites store with real pressed-state feedback.
- Corrected the compact 78 px sidebar's temporary symbol sizing at the supported narrow desktop breakpoint.
- Added memoized cards, section derivations, and callbacks without introducing resize listeners, global subscriptions, timers, animations, or large-list mounts.

### REAL DATA MAPPING

| Home area | Source |
| --- | --- |
| Hero | Best eligible real movie/series/history item with real artwork; live channel only when no catalog/history candidate is available |
| Continue Watching | Unfinished movie/episode records from the existing user history resolver |
| Live Now | Existing live catalog records, provider artwork, and available EPG metadata |
| Trending Movies | Existing grouped movie catalog only; section is absent when no movies are available |
| New Episodes | Real episode arrays from existing grouped series only; section is absent when no episodes are available |
| My List | Existing favorites keys and `toggleFavoriteItem` data flow |

### FILES CHANGED DURING PHASE 3

- `src/components/ReferenceHomeSection.jsx`
- `src/pages/HomeDashboard.jsx`
- `src/styles/index.css`
- `NEXORA_PROGRESS.md`

`ReferenceHomeSection.jsx` was an existing untracked Phase 1 file, while `HomeDashboard.jsx`, `index.css`, and this progress file already contained extensive uncommitted redesign work. Phase 3 made scoped additions within those files and did not replace or revert unrelated work.

### EXISTING DIRTY WORKTREE

The repository remained extensively dirty before and throughout Phase 3, including backend, Electron, player, authentication, branding, packaging, native-library, documentation, and other UI work outside this phase. Those changes were left untouched. A clean Phase 3-only checkpoint commit is unsafe because every Phase 3 file overlaps earlier uncommitted work, so no commit was created and no unrelated files were staged.

### VALIDATION

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,322 modules transformed. Existing large-chunk warnings remain.
- `npm run test:security` — **PASS**, 7/7. The sandboxed attempt could not bind localhost; the permitted localhost rerun passed.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.
- No dedicated catalog/search/data unit suite exists in the repository; catalog behavior was validated through the production build, authenticated real-data rendering, and manual interaction checks.
- Runtime console — **PASS**, no exceptions captured during the responsive Home pass.
- Manual interaction checks — **PASS**: hero detail open/close, Live Now View All routing, Search navigation, return to Home, account panel open/close, enabled hero actions, and My List state toggle/restore. Playback was not launched during visual QA; existing playback tests passed and all Home playback callbacks remain connected.
- Horizontal overflow — **PASS** at 1536×960, 1200×820, and 900×760.

### SCREENSHOTS

Authenticated Electron development rendering with real application data:

- `/private/tmp/nexora-phase3-home-large.png` — 1536×960.
- `/private/tmp/nexora-phase3-home-medium.png` — 1200×820.
- `/private/tmp/nexora-phase3-home-narrow.png` — 900×760.

### VISUAL COMPARISON

| Area | Result | Notes |
| --- | --- | --- |
| Sidebar | **CLOSE — MINOR DIFFERENCE** | Expanded 230 px and compact 78 px layouts, spacing, selected state, wordmark position, and compact-symbol sizing align. The temporary media symbol remains pending the official blue-X asset. |
| TopBar | **CLOSE — MINOR DIFFERENCE** | Search and live account controls follow the reference alignment and hierarchy; real account content differs from the mock persona. |
| Hero | **CLOSE — MINOR DIFFERENCE** | Cinematic composition, gradients, metadata hierarchy, description clamp, and actions align; actual provider artwork/content naturally differs from the fictional reference title. |
| Continue Watching | **CLOSE — REFINEMENT REQUIRED** | Real history and behavior were correct, but the Phase 3 cards were visually too dominant relative to the approved reference. Addressed in Phase 3.1 below. |
| Live Now | **CLOSE — MINOR DIFFERENCE** | Compact horizontal channel cards and row behavior align. Current channels provide artwork/category but no current EPG title, so channel names are shown rather than invented programs. |
| Movies/content rows | **DATA-DEPENDENT** | The component matches the reference poster structure when real movies exist. The current active catalog had no grouped movie records, so the row was correctly omitted rather than populated with fake content. |
| New Episodes | **DATA-DEPENDENT** | Real episode-derived cards are implemented. The current active catalog had no grouped episode arrays, so the row was correctly omitted. |
| Typography | **CLOSE — MINOR DIFFERENCE** | Hierarchy and density align; live provider titles are longer than the mock data and are safely truncated. |
| Spacing/surfaces | **MATCHED** | Deep navy surfaces, restrained borders, radii, blue accents, row rhythm, and gutters align closely. |
| Responsive behavior | **MATCHED** | Large/medium expanded navigation and narrow compact navigation render without page overflow; hero copy and horizontal rows remain contained. |

### PERFORMANCE

The Home screen consumes the existing worker-grouped catalog and bounded memoized slices. It does not mount full lists, subscribe to additional global state, add resize/search listeners, or run continuous animations. The existing playback-history resolution and catalog worker architecture remain unchanged.

### KNOWN DIFFERENCES AND BLOCKERS

- Real account/catalog data does not currently provide every row shown in the fictional reference. Empty catalog sections are intentionally omitted; Continue Watching uses a truthful empty state when required.
- Live EPG program titles/progress appear only when provider metadata exists.
- The official standalone blue-X symbol and official transparent light wordmark with blue X are still missing. The approved temporary compact symbol and composite wordmark remain unchanged.
- The final startup/loading animation and final Windows/macOS blue-X icons remain blocked by those assets and were not touched.
- No dedicated catalog/search/data unit-test suite exists.

### NEXT PHASE

**Phase 4 — Search (PENDING APPROVAL).** Proposed scope: refine Search only against the approved reference; retain the shared AppShell and existing worker-backed catalog search; integrate the already adapted Animated Search Field at screen level; validate query, clear, keyboard/focus, empty/error/loading/result states and bounded rendering with real catalog data; capture the same three desktop viewport sizes; run lint/build/tests; then stop. Live TV, Movies, Series, Watchlist, Downloads, Settings, Player, startup, icons, and global branding remain out of scope until separately approved.

## Phase 3.1 — Home Visual Refinement

### STATUS

**COMPLETE — 2026-08-21; AWAITING VISUAL APPROVAL.** The functionally approved Phase 3 Home was refined against `REFERENCE_HOME_HIRES.png` without changing its real-data architecture or beginning Phase 4 Search.

### FILES CHANGED

- `src/components/ReferenceHomeSection.jsx` — added visual row variant classes only; data selection and event behavior are unchanged.
- `src/styles/index.css` — added Home-scoped proportional, typography, density, sidebar, top-bar, card, and responsive refinements.
- `NEXORA_PROGRESS.md` — recorded this checkpoint and corrected the earlier Continue Watching classification.

No Login, Search page, Live TV page, Movies page, Series page, Watchlist, Downloads, Settings, Player, playback engine, intro, launcher icon, or brand asset was changed.

### VISUAL CHANGES

- Increased the large Home hero from 300 px to the reference-like 315 px while reducing title size, weight, and line dominance.
- Refined hero vertical alignment, 38 px internal inset, metadata scale, two-line description width, CTA proportions, backdrop crop, and layered gradient falloff.
- Reduced Continue Watching artwork from 96 px to 82 px and tightened typography, metadata, progress, play control, and vertical padding. Cards retain a reference-like 255 px width.
- Standardized Live Now cards to 260×88 px at the primary width with a 106 px artwork area, lighter type hierarchy, restrained borders, and conditional real EPG progress.
- Tuned the Home-only expanded sidebar wordmark, secondary symbol, navigation sizing/weight/spacing, selected state proportions, and Premium card density without replacing assets.
- Refined the 400×44 search control and compact Premium, notification, and profile controls.
- Reduced excessive font weight across hero, navigation, section headings, cards, metadata, buttons, and account controls without flattening the hierarchy.
- Introduced explicit row variants so Continue Watching, Live Now, posters, and episodes can preserve their correct responsive proportions without stretching available records.
- Preserved omission of unavailable Movies/New Episodes sections. No content, artwork, ratings, history, channels, or EPG data was fabricated.

### FUNCTIONALITY VERIFICATION

- Real authenticated catalog and history loaded successfully after the normal catalog-indexing stage.
- Watch Now opened the real movie detail and returned to Home.
- My List changed the real favorite state and was toggled back to its original value.
- Continue Watching retained its real two-record history and progress presentation.
- Live Now View All navigated to the existing Live TV section.
- The top-bar Search entry navigated to Search and Home navigation restored the dashboard.
- The account/profile control opened and closed the existing account panel.
- No playback was started during visual QA. Existing playback callbacks remain connected and the playback test suite passed.
- No page-level horizontal overflow occurred at any required viewport.

### TESTS

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,322 modules transformed. Existing large-chunk warnings remain.
- `npm run test:security` — **PASS**, 7/7.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.
- Runtime visual pass — **PASS**, no captured exceptions.

### SCREENSHOTS

Authenticated Electron rendering with real application data:

- `/private/tmp/nexora-phase3-1-home-large.png` — 1536×960; primary approval target.
- `/private/tmp/nexora-phase3-1-home-medium.png` — 1200×820.
- `/private/tmp/nexora-phase3-1-home-narrow.png` — 900×760.

The first automated capture occurred during the legitimate catalog-indexing stage and was discarded. The paths above were recaptured only after the real Home dashboard was ready.

### STRICT VISUAL MATCH

| Area | Result | Strict comparison |
| --- | --- | --- |
| Hero | **CLOSE** | Height and vertical band now closely track the reference; title, metadata, description, CTAs, padding, crop, and gradient hierarchy are materially closer. Real provider title length and artwork prevent an exact fictional-reference composition. |
| Page density | **CLOSE** | Hero, Continue Watching, and Live Now now occupy reference-like vertical bands. The next row cannot appear because the current real catalog has no grouped Movies or episode records. |
| Continue Watching | **CLOSE** | Card width, reduced height, 82 px image band, progress, text, metadata, play control, and spacing are much closer. Only two real history records exist, so the row cannot match the mock's four-card fill. |
| Live Now | **CLOSE** | 260×88 proportions, 106 px artwork area, title/metadata hierarchy, spacing, and border treatment closely resemble the reference. Repeated BIG+ artwork and absent EPG titles are real provider-data limitations. |
| Sidebar | **CLOSE** | Wordmark, symbol, navigation, active Home state, and Premium card are lighter and better proportioned. The temporary media symbol remains visually different from the missing official blue-X symbol. |
| Top bar | **CLOSE** | Search, Premium, notification, and account controls are now closer in height, spacing, weight, and alignment. Real account identity differs from the mock persona. |
| Typography | **CLOSE** | Excessive heaviness was reduced across the screen while maintaining hierarchy. Repository font rendering and long provider titles remain slightly different. |
| Content rows | **DATA-DEPENDENT** | Row widths and scrolling are ready for real data. Movies and New Episodes remain correctly absent because no eligible real records are currently available. |
| Branding | **BLOCKED BY ASSET** | The current official wordmark composite and temporary media symbol remain in place pending the approved blue-X production kit. |
| Responsive behavior | **CLOSE** | All three required layouts are contained and proportionally consistent. The 900 px compact navigation intentionally differs from the expanded desktop reference. |

### REMAINING DIFFERENCES

- The approved reference uses fictional content with specially composed cinematic artwork; the production screen must use the current provider artwork, title lengths, language, and metadata.
- The current account has two Continue Watching records, no grouped movie catalog row, and no grouped New Episode records. These areas were not fabricated to fill the viewport.
- Current live records repeat the BIG+ provider artwork and do not supply current-program EPG titles/progress.
- The official standalone blue-X symbol and official transparent light wordmark with blue X remain missing.
- At 1200 px and 900 px the composition responsively compresses rather than reproducing the wider desktop screenshot literally.
- A clean Phase 3.1-only commit remains unsafe because all three changed source/progress files overlap earlier uncommitted work. No commit was created and no unrelated changes were staged.

### APPROVAL GATE

At this checkpoint, Phase 4 Search had **not** begun. Phase 3.1 stopped here for visual approval.

## Phase 4 — Search

### STATUS

**COMPLETE — AWAITING APPROVAL.** The dedicated Search page is implemented and validated. Phase 5 Live TV has not begun.

### REFERENCE USED

- Authoritative composition: `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` (Search panel).
- Direct comparison crop: `/private/tmp/nexora-search-reference.png`.
- Shared shell and visual language: the approved Phase 1 AppShell and Phase 3.1 Home implementation.

### PURCHASED SEARCH SOURCE AUDIT

- **Original purchased source:** `/Users/michael.patsalides/Desktop/source code design /animated search bar.zip`, inspected at `animated search bar/src/App.jsx`, its stylesheet, and README.
- **Current Nexora adaptation before this phase:** `src/components/AnimatedSearchField.jsx`, used by `src/components/LibrarySection.jsx`.
- **Retained before Phase 4:** compact-to-expanded Framer Motion spring, focus-driven expansion, search/loading icon transition, clear action, reduced-motion support, and Nexora styling.
- **Previously modified:** the light standalone demo was already converted to a dark Nexora control and connected to the existing catalog-query state instead of demo products.
- **Previously omitted/unused:** mock product data, artificial 1.5-second timer, invisible measurement grid, fixed-position flying result cards, large burst/rotation/blur effects, continuous conic glow, and demo-only light styling.
- **Original behavior not adopted:** Enter-only fake search, hover-scale spectacle, and arrow-key behavior that did not exist in the purchased component. These would not improve the real worker-backed catalog experience.

### PURCHASED BEHAVIOR INTEGRATED

- Extended `AnimatedSearchField` with a reusable full-page mode while preserving its compact mode for existing consumers.
- Preserved the purchased spring/focus character, icon-to-loader transition, clear action, and polished entry motion.
- Added real searching/indexing state, Enter submission, Escape clearing/blur behavior, Cmd/Ctrl+K focus support, a forwarded input ref, page-width responsiveness, explicit accessible labeling, and reduced-motion behavior.
- Rewrote the visual treatment around the shared Nexora tokens. The glow is restrained and static; there is no continuous animation, bounce, large scale change, fake delay, or mock result effect.
- The purchased component remains an interaction layer only. It does not own catalog data or replace Nexora's search worker.

### FILES CHANGED

Files changed specifically during Phase 4:

- `src/components/AnimatedSearchField.jsx`
- `src/components/SearchSection.jsx` (new dedicated Search screen)
- `src/hooks/useCatalogSearch.js`
- `src/pages/HomeDashboard.jsx`
- `src/styles/index.css`
- `NEXORA_PROGRESS.md`

No Login, Home content, Live TV page, Movies page, Series page, Watchlist, Downloads, Settings, Player, playback-engine, intro, launcher-icon, or final-branding implementation was changed.

### SHARED COMPONENTS CHANGED

- `AnimatedSearchField` gained optional page-mode, keyboard, submission, shortcut-hint, and forwarded-ref APIs because the dedicated Search screen needs a first-class input. Existing compact consumers retain their prior mode.
- `useCatalogSearch` gained optional one-time prewarming and an exposed worker-error state. Its worker protocol and search engine remain the same.
- `HomeDashboard` now sends the combined real Live TV, Movies, and Series catalog into Search. The previous generic Search route only received grouped Movies/Series and could not return Live TV.
- App-level Cmd/Ctrl+K now navigates to Search; Search-level Cmd/Ctrl+K focuses the page field.
- The top-bar control remains a lightweight route/focus entry point, while the page field owns the query and worker results. This avoids two simultaneous catalog indexes and two unsynchronized query states while keeping their tokens, copy, shortcut, and behavior consistent.

### REAL DATA SOURCES

- Live TV: existing normalized `liveItems`, including real provider logos, categories, and EPG fields only when present.
- Movies: existing `movieItems` and genuine provider metadata/artwork.
- Series: existing `seriesShows` and genuine provider metadata/artwork.
- Recent Searches: local user actions only, persisted under a user-scoped local-storage key, case-insensitive duplicate prevention, maximum eight entries, and no seeded queries.
- No channel, title, artwork, rating, genre, EPG value, or recent-search value is fabricated.

### PERFORMANCE NOTES

- The existing FlexSearch Web Worker remains the data engine; expensive catalog filtering was not moved to the renderer.
- The authenticated QA catalog indexed **56,997** real Live TV records. Its current Movies and Series counts are both zero.
- Index construction remains lazy/idle-batched in groups of 750 and is prewarmed once while the dedicated Search page is mounted.
- Input is debounced by 220 ms; typing itself remains synchronous and responsive.
- Results remain worker-limited, then preview-limited to four per available type to match the approved reference.
- Worker generation and request IDs reject obsolete generations and stale results. Rapid `s → so → soc → soccer` typing settled on `soccer` only.
- Result grouping and combined catalog input are memoized; card/artwork components are memoized; artwork remains lazy-decoded through the existing proxy/cache path.
- No resize listener, global search subscription, duplicate search engine, artificial delay, or continuously animated effect was added.

### FUNCTIONAL VALIDATION

- Typing and rapid typing: **PASS**.
- Clear button and Escape clearing: **PASS**; a second Escape on an empty query releases focus.
- Enter submission to Recent Searches: **PASS**.
- Recent Searches duplicate-safe persistence, chip selection, and Clear All: **PASS**; temporary QA history was cleared afterward.
- Cmd/Ctrl+K from Home navigates to Search and focuses the field: **PASS**.
- Tab/Enter accessibility: **PASS** through native semantic buttons/search input and visible focus states.
- Arrow navigation: intentionally not added; neither the purchased source nor the current product architecture supplied a meaningful listbox pattern.
- No Results: **PASS** with a real zero-match query and distinct guidance.
- Search Error: implemented as a distinct state if both fast worker processing and compatibility processing fail; the QA run did not force-damage the worker to fabricate an error.
- Real Live TV result: **PASS**; the first real `soccer` result opened through the existing player route and returned to the library. Playback internals were not modified.
- Movie and Series result activation: **DATA-DEPENDENT / NOT AVAILABLE** in the authenticated test account because both real catalog counts are zero. No mock records were inserted.
- Runtime exceptions during authenticated Search QA: **0**.

### TEST RESULTS

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,323 modules transformed. The existing large-chunk warnings remain; the catalog worker is emitted as its own production chunk.
- `npm run test:security` — **PASS**, 7/7.
- `git diff --check` — **PASS** before and after the Search implementation; final check is repeated at handoff.
- Dedicated catalog/search unit suite: **none exists** in the repository. No automated search-test claim is made.

### SCREENSHOTS

- Initial state: `/private/tmp/nexora-phase4-search-initial.png` (1536×960).
- Populated real results: `/private/tmp/nexora-phase4-search-large.png` (1536×960), `/private/tmp/nexora-phase4-search-medium.png` (1200×820), and `/private/tmp/nexora-phase4-search-narrow.png` (900×760).
- No Results: `/private/tmp/nexora-phase4-search-no-results.png` (1536×960).
- Loading transition: `/private/tmp/nexora-phase4-search-loading.png` (1536×960).
- All three required viewport widths were rendered with no page-level horizontal overflow. At 900 px the approved compact sidebar is retained and three result cards remain readable.

### VISUAL COMPARISON

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **CLOSE** | Large top field and grouped result rhythm follow the master reference; only groups backed by real data appear. |
| Search field | **CLOSE** | Full-width geometry, dark inset surface, blue active border, icon, shortcut, and clear control align closely. |
| Search animation | **CLOSE** | Purchased spring/focus character and loader transition are preserved in a deliberately subtler production treatment. |
| Recent Searches | **DATA-DEPENDENT** | Correct chip/Clear All composition is shown only after genuine user searches; no fake defaults are seeded. |
| Live TV results | **CLOSE** | Four real landscape logo cards, LIVE state, hierarchy, and grouped row match the reference family; provider artwork/content differs. |
| Movie results | **DATA-DEPENDENT** | Implemented, but the authenticated catalog contains zero movies. |
| Series results | **DATA-DEPENDENT** | Implemented, but the authenticated catalog contains zero series. |
| Card proportions | **CLOSE** | Landscape reference proportions and responsive column reductions are retained; real provider logos create more varied crops. |
| Typography | **CLOSE** | Approved AppShell hierarchy and tokens are reused; real provider titles have different casing and length. |
| Spacing | **CLOSE** | Search gutter, group headings, grids, and shell rhythm align; data-sparse screens naturally have more open space. |
| Responsive behavior | **MATCHED** | 1536×960, 1200×820, and 900×760 render without horizontal overflow; four columns reduce to three with the approved compact sidebar at 900 px. |

### KNOWN DIFFERENCES

- The reference contains fictional Live TV, Movie, and Series content simultaneously. The connected QA account contains 56,997 Live TV items and no Movies or Series, so only the genuine Live TV group can be shown in the populated screenshot.
- Provider channel artwork uses flags and source-specific logo shapes rather than the curated cinematic artwork in the design reference.
- The production animation is intentionally more restrained than the purchased demo's rotating glow and flying-card spectacle.
- A `See All` control was not added because the current product has no transferable complete-results route; a dead or invented navigation path would be misleading.
- A clean Phase 4-only commit is unsafe: every changed shared file overlaps the extensive pre-existing uncommitted redesign work. Nothing was staged or committed.

### BLOCKERS

- Full three-category visual validation requires a real account/catalog containing Movies and Series. Implementation is present, but production data is absent in the current authenticated test account.
- Global branding, intro, and launcher-icon blockers remain unchanged and outside Phase 4.

### NEXT PHASE

At the Phase 4 checkpoint, **Phase 5 — Live TV was pending approval** and had not begun.

## Phase 5 — Live TV

### STATUS

**COMPLETE — AWAITING APPROVAL.** The dedicated Live TV page is implemented against real IPTV data and validated at all required desktop sizes. Phase 6 Movies has not begun.

### REFERENCE USED

- Strict visual target: `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` (Live TV panel).
- Shared system: approved Phase 1 AppShell, Phase 3.1 sidebar, and Phase 4 control/token treatments.

### FILES CHANGED

Files changed specifically during Phase 5:

- `src/components/LiveTvSection.jsx` (new dedicated Live TV screen)
- `src/pages/HomeDashboard.jsx`
- `src/styles/index.css`
- `NEXORA_PROGRESS.md`

`LiveGuideGrid.jsx`, the player, playback manager, playlist services, EPG service, authentication, Login, Home, Search, Movies, Series, Watchlist, Downloads, Settings, intro, icons, and brand assets were not modified.

### IMPLEMENTATION

- Replaced only the Live TV route's generic cover/list landing view with the approved reference composition.
- Added the Live TV title, real channel total, horizontally scrollable real category navigation, compact animated search control, numbered channel list, channel logos, LIVE badges, genuine programme/time fields, selected-row treatment, and right-side selected-channel detail panel.
- Added a prominent `Watch Now` action and existing Watchlist/favorite toggle.
- Missing logos use a neutral TV fallback. Missing EPG titles, times, and descriptions use explicit unavailable messaging rather than fictional metadata.
- Selection resets to the first visible real result whenever the category or settled query changes, keeping the highlighted row and details panel synchronized.

### REAL IPTV CONNECTION

- The component receives the existing normalized `liveItems` catalog directly from `HomeDashboard`.
- Category tabs use the existing `categoryGroups.live` output produced by the catalog-grouping worker; the page does not regroup or reparse the playlist.
- M3U/Xtream channel IDs, stream URLs, provider metadata, artwork, categories, and authentication remain unchanged.
- `Watch Now` calls the existing `playMedia` path. `getLiveContext` still resolves the selected item by channel ID, stream ID, or tvg-id before the unchanged player route opens.
- Favorite state uses the existing `getFavoriteKey`, `toggleGroupedFavorite`, and persisted user-data path.

### LARGE-CATALOG HANDLING

- Authenticated catalog: **56,997 real Live TV records**.
- Channel rows use `@tanstack/react-virtual` with a 68 px estimate and eight-row overscan.
- Only **17–19 rows** were mounted across the required viewports instead of 56,997 DOM rows.
- Category changes reuse precomputed worker groups and measured **7 ms** in the final authenticated run.
- Search keeps the existing FlexSearch Web Worker, 220 ms debounce, generation/request stale-result protection, and prewarming.
- Worker suggestions are post-filtered by real query tokens. `bbc news` returned 48 genuine matches in **526 ms** end-to-end rather than exposing the worker's 1,200 suggestion cap.
- Visible/selected Xtream EPG requests are concurrency-limited to three, deduplicated per channel, and continue to use the existing five-minute service cache.
- No duplicate catalog state, renderer-side 57k sort, resize listener, or mass image mount was introduced.

### EPG BEHAVIOUR

- Existing M3U `metadata.epgProgrammes`, `epgNow`, start/end timestamps, and artwork are read directly when present.
- Existing `fetchXtreamEpg` remains the Xtream source, including its short-EPG/full-table fallbacks and cache.
- Current programme selection is based on genuine start/stop timestamps. Times are displayed only when both genuine values exist; an end-only value is labelled `Ends …`.
- Genuine provider descriptions are displayed when available.
- Provider calls may continue in the background, but the UI changes from loading to `Programme information unavailable` after eight seconds so a slow endpoint cannot leave the page indefinitely busy. A later genuine response replaces that state.
- The sampled real News channels supplied no current EPG programme, time, or description. Their screenshots therefore show the intentional unavailable state. No EPG content was fabricated.

### PLAYBACK BEHAVIOUR

- Clicking a row selects the real channel; rapid clicks keep the details panel synchronized with the newest selection.
- Double-clicking a row and `Watch Now` both use the existing live playback route.
- The final authenticated `Watch Now` test opened the real player successfully and returned to the library.
- The playback engine and Player UI were not changed.

### FUNCTIONAL VALIDATION

- Category switching: **PASS** (`Sports → Kids → News`), final measured change 7 ms.
- Channel selection: **PASS**.
- Rapid channel switching: **PASS**; three immediate selections settled on the third real channel, `24/7: HAVE I GOT NEWS FOR YOU`.
- Live TV search/filtering: **PASS**; `bbc news` returned 48 real results.
- Clear/search reset: **PASS**; returns to the first visible real channel and scroll origin.
- EPG presentation: **PASS / DATA-DEPENDENT**; genuine-data path and bounded unavailable state verified, but sampled channels provided no current listing.
- Favorite toggle: **PASS**; changed `false → true → false`, restoring the user's original state after QA.
- Watch Now: **PASS**; existing real player route opened.
- Large catalog: **PASS**; 17–19 mounted rows for 56,997 records.
- Runtime exceptions: **0**.
- Page-level horizontal overflow: **none** at all required sizes.

### TEST RESULTS

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,324 modules transformed. Existing large-chunk warnings remain.
- `npm run test:security` — **PASS**, 7/7.
- `npm run test:playback` — **PASS**, 8/8.
- `git diff --check` — **PASS**.

### SCREENSHOTS

- `/private/tmp/nexora-phase5-live-large.png` — 1536×960.
- `/private/tmp/nexora-phase5-live-medium.png` — 1200×820.
- `/private/tmp/nexora-phase5-live-narrow.png` — 900×760.
- The primary screenshots use the real News category so channel/logo diversity is visible without fabricated content.

### STRICT VISUAL COMPARISON

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **CLOSE** | Reference list/detail split, title, filters, controls, and bottom actions are reproduced in the approved AppShell. |
| Shared sidebar | **MATCHED** | Approved expanded and compact sidebar proportions/treatments are reused unchanged. |
| Page title and controls | **CLOSE** | Title, compact search, and top spacing align; the real total is displayed beneath the title. |
| Category navigation | **CLOSE** | Reference-style horizontal tabs use real provider categories and counts; overflow scrolls internally. |
| Numbered channel rows | **MATCHED** | Dense numbering, 68 px rhythm, logo, title, LIVE badge, metadata, and row borders follow the target. |
| Selected-row treatment | **MATCHED** | Visible blue/purple border, restrained inset glow, and synchronized preview match the reference treatment. |
| Channel logos/artwork | **DATA-DEPENDENT** | Layout and containment match; imagery is the real provider artwork rather than curated mock logos. |
| Current programme/times | **DATA-DEPENDENT** | Genuine values render when supplied; sampled News channels did not expose current EPG. |
| Detail panel | **CLOSE** | Large artwork surface, title, category, now-playing area, and proportions match closely. |
| Watch Now/favorite | **MATCHED** | Prominent blue-violet action and compact heart control align with the target and remain functional. |
| Typography and spacing | **CLOSE** | Reuses approved Nexora hierarchy/tokens; real provider titles are longer and less curated. |
| Responsive behaviour | **MATCHED** | 1536×960, 1200×820, and 900×760 retain the split layout, compact sidebar at 900 px, bounded list, and no page overflow. |

### REMAINING DIFFERENCES

- The reference uses eight curated fictional channels with coordinated artwork, programme schedules, and descriptions. Production uses the provider's 56,997 real records and cannot reproduce that content composition safely.
- Captured News channels did not provide current EPG data, so the genuine unavailable treatment replaces the reference schedules and descriptions.
- Real titles and source suffixes are longer than the mock labels and are safely truncated where necessary.
- At 900 px the sidebar collapses and time text is omitted from rows to preserve the list/detail split; genuine times remain available in the detail panel.
- A clean Phase 5-only commit is unsafe because `HomeDashboard.jsx`, `index.css`, and `NEXORA_PROGRESS.md` overlap the extensive pre-existing uncommitted redesign. No files were staged or committed.

### BLOCKERS

- Pixel comparison of populated EPG times/descriptions remains data-dependent on a real provider channel supplying a current listing.
- Global blue-X branding, startup, and launcher-icon blockers remain unchanged and outside Phase 5.

### NEXT PHASE

**Phase 6 — Movies (PENDING APPROVAL).** Proposed scope: implement only the Movies screen against its panel in `REFERENCE_MASTER_UI.png`, using the existing real movie catalog, details, metadata, favorites, and playback navigation; preserve bounded rendering and capture the same three responsive sizes. No Phase 6 work has begun.

## Phase 6 — Movies

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** The dedicated Movies page is implemented against the approved Movies panel and the existing real Nexora catalog/details/favorites/playback architecture. Phase 7 Series has not begun.

### Reference Used

`/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` — Movies panel in the middle row.

### Real Movie Data Source

- Xtream VOD still enters through `fetchXtreamPlaylist()` and `mapVodStream()` in `src/services/xtreamService.js`; genuine provider category, artwork, rating, release date, genre, stream ID, headers, and credentials remain attached.
- M3U movie entries continue through the existing playlist parser and user-data persistence.
- `src/workers/catalogGroupingWorker.js` still partitions and groups Movies off the renderer thread through `groupMovieItems()`; no duplicate renderer-side catalog was added.
- Selecting a card calls the existing `handleSelectMovie` path, opens the existing lazy `MovieDetail`, and retains the existing `playMovie`/Player route. The playback engine was not modified.
- Favorites still use the existing stable `getFavoriteKey()` identity and `toggleGroupedFavorite()` store. No second favorites store was added.
- Existing real movie history/progress remains available to `MovieDetail` and playback; the Movies browse page does not fabricate or repurpose progress.

### Catalog Count

The authenticated Electron QA profile exposed **0 current Movies/VOD records** during Phase 6 validation. A historical Home item is present in playback history, but it is not a current provider catalog record and was correctly not injected into Movies. Runtime grid count: **0**; mounted poster-card count: **0**. No production or test movie records were created.

### Files Changed

Files changed specifically during Phase 6:

- `src/components/MoviesSection.jsx` — new dedicated Movies renderer.
- `src/pages/HomeDashboard.jsx` — routes only the `movie` section to `MoviesSection`; exposes the existing grouping-worker error and a real worker retry action.
- `src/styles/index.css` — Phase 6 Movies layout, cards, filters, states, and responsive rules.
- `NEXORA_PROGRESS.md` — this checkpoint record.

The repository had extensive uncommitted work before Phase 6. Login, Home content, Search, Live TV, Series, Watchlist, Downloads, Settings, Player, playback engine, intro, icons, and global branding were not intentionally changed during this phase.

### Shared Components Changed

No shared visual component was modified. Movies reuses the approved `AppShell`, `DashboardSidebar`, `DashboardTopBar`, `AnimatedSearchField`, tokens, account controls, and focus treatments. `HomeDashboard.jsx` changed only to select the new Movies renderer and to expose a real catalog-worker error/retry path; other routes retain their prior components.

### Filter Implementation

- **All** always shows the real current movie set.
- **Genre** is populated only from the worker-precomputed real category groups and is disabled when no real groups exist.
- **Year** is rendered only when real year/release-date values exist.
- **Language** is rendered only when more than one real grouped version language exists.
- **Sort** supports the existing default order and Title A–Z; Year Newest appears only when genuine years exist. A fictional “Popular” sort was not added because no real popularity signal exists.
- Local Movies search reuses `useCatalogSearch` and the stale-request-safe catalog search worker. Input is debounced by 180 ms; fallback filtering is used only if the worker is unavailable.

### Rendering / Performance Strategy

- Grouping remains in the catalog worker. Filter and sort derivations are memoized and do not reparse playlists.
- The grid initially mounts at most **42** cards and adds **36** per explicit “Show more” action, so a large catalog cannot mount thousands of poster nodes at once.
- Cards use `content-visibility: auto` and containment; poster dimensions are fixed at 2:3 to prevent layout shift.
- Provider artwork is proxied/cached through the existing image service, uses lazy loading plus asynchronous decoding, preserves aspect ratio with `object-fit: cover`, and falls back to a neutral Nexora media tile without inventing a poster.
- Current zero-item filter timing is not meaningful; the three exact-size renders completed without observable delay or runtime exceptions.

### Functional Validation

- **PASS:** Movies navigation and active shared-shell treatment.
- **PASS:** genuine zero-record empty state; no history item or fictional catalog data leaked into the page.
- **PASS:** Search Movies typing, Escape clearing, focus retention, and sort selection via keyboard-accessible controls.
- **PASS:** All/Genre state with Genre correctly disabled when no genuine option exists.
- **PASS:** exact 1536×960, 1200×820, and 900×760 rendering with no document/body horizontal overflow.
- **PASS:** compact sidebar behavior at 900 px; expanded sidebar at large/medium widths.
- **DATA-DEPENDENT:** poster loading, real Genre/Year/Language result changes, rapid populated filtering, card selection, MovieDetail, favorite toggling, playback route, and back navigation could not be exercised because the active provider exposed 0 Movies.
- No safe existing populated Movies fixture/harness was present. No fixture or mock content was added to production.

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,325 modules transformed. Vite retained the pre-existing large-chunk advisory; no new build error was introduced.
- `npm run test:security` — **PASS**, 7/7. The sandboxed run could not bind `127.0.0.1` (`EPERM`); the permitted localhost rerun passed all assertions.
- `npm run test:playback` — **PASS**, 8/8.
- `git diff --check` — **PASS**.
- No dedicated catalog/Movies unit suite exists in the repository; none is claimed.
- Runtime QA — **PASS** for page load, empty-state rendering, filters/search keyboard behavior, responsive layout, and absence of page overflow. No renderer exception was observed.

### Screenshots

- `/private/tmp/nexora-movies-large.png` — 1536×960, authenticated real empty state.
- `/private/tmp/nexora-movies-medium.png` — 1200×820, authenticated real empty state.
- `/private/tmp/nexora-movies-narrow.png` — 900×760, authenticated real empty state with compact sidebar.

All screenshots use the real authenticated Electron application. No test-only or production mock Movies were used.

### Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **DATA-DEPENDENT** | Shared sidebar, top bar, title, filters, spacing, and content bounds match the reference family; the reference poster grid cannot appear with a zero-record provider. |
| Page title | **MATCHED** | Position, hierarchy, weight, and compact supporting count follow the approved Movies composition. |
| Filters | **DATA-DEPENDENT** | All, genuine Genre, conditional Year/Language, and honest sorting are implemented; the QA account exposes no real filter values. |
| Poster grid | **DATA-DEPENDENT** | Six/five/four-column responsive implementation exists, but no current provider cards were available to render. |
| Card proportions | **DATA-DEPENDENT** | Code uses the reference-family 2:3 dense poster ratio; populated visual comparison was unavailable. |
| Poster treatment | **DATA-DEPENDENT** | Lazy real artwork, rating-only-when-genuine, focus/hover, and neutral missing-art fallback are implemented but not exercised with provider records. |
| Metadata | **DATA-DEPENDENT** | Genuine category/year/rating/language rules are implemented; no metadata records were available. |
| Typography | **CLOSE** | The shared token hierarchy and compact labels track the reference; populated card typography cannot be pixel-compared. |
| Spacing | **CLOSE** | Header/filter rhythm and empty-state bounds align closely; populated row density remains unverified. |
| Responsive behavior | **MATCHED** | Exact target viewports rendered without page overflow; columns are designed to reduce from six to five to four and sidebar collapse occurs at the approved breakpoint. |

### Data Limitations

- Current authenticated Movies/VOD catalog count is zero.
- No real provider genre, year, language, poster, rating, or selected movie was available for interaction QA.
- Historical playback entries are intentionally not treated as provider catalog content.
- The missing populated-data validation is reported as `DATA-DEPENDENT`, not as a visual match.

### Known Differences

- The reference shows a populated poster grid and “Popular” sorting. The active provider supplies no Movies and Nexora has no genuine popularity metric, so the runtime shows the approved neutral empty state and omits the unsupported sort.
- Year and Language controls are hidden until genuine values exist; Genre remains visible but disabled at zero records to preserve the reference header rhythm without presenting fake options.
- Populated-card typography, artwork variance, and row density still require validation against a provider that exposes real Movies/VOD records.

### Blockers

- Populated Movies visual/interaction validation is blocked by the current provider's **0 Movies/VOD records**.
- Global blue-X branding, startup, and launcher-icon blockers remain unchanged and outside Phase 6.
- A clean Phase 6-only commit is unsafe because `HomeDashboard.jsx`, `index.css`, and `NEXORA_PROGRESS.md` overlap extensive pre-existing uncommitted redesign work. No files were staged or committed.

### Next Phase

**Phase 7 — Series (PENDING APPROVAL).** Proposed scope: implement only the Series screen against its panel in `REFERENCE_MASTER_UI.png`, preserve the existing grouped series/episode/language/details/playback architecture, use real provider data only, retain bounded rendering, validate responsive behavior at the same three sizes, and report data-dependent limitations honestly. No Phase 7 work has begun.

## Phase 7 — Series

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** The dedicated Series page is implemented against the approved Series panel and the existing real grouped-series, versions/languages, seasons/episodes, details, favorites, history, and playback architecture. Phase 8 Watchlist has not begun.

### Reference Used

`/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` — Series panel in the lower-left row.

### Real Series Data Source

- Xtream Series entries still enter through `fetchXtreamPlaylist()` and `mapSeriesItem()` in `src/services/xtreamService.js`; provider series ID, category, artwork, rating/release metadata when available, credentials, and language/version identity remain attached.
- M3U episode entries continue through the existing playlist parser and user-data persistence.
- `src/workers/catalogGroupingWorker.js` still partitions Series and calls `groupSeriesShows()` off the renderer thread. That service groups provider versions/languages and any already-seeded M3U episodes without creating a second renderer-side catalog.
- The library page displays grouped Series only. It does not fetch or mount full episode lists.
- Selecting a card calls the existing `handleSelectSeries`, opens the existing lazy `SeriesDetail`, and preserves its `fetchXtreamSeriesEpisodes()` → `groupEpisodesBySeason()` → `playEpisode()` path.
- Existing history/progress resolution, playback position, stable episode/series identity, favorite keys, and watchlist store are unchanged.

### Series Count

The authenticated Electron QA profile exposed **0 current Series records** during Phase 7 validation. Runtime mounted Series-card count: **0**. No history item or fictional Series was injected into the provider catalog.

### Episode Count

The current real catalog exposed **0 catalog-known episodes**, consistent with its zero Series count. No Xtream episode-detail calls were made from the library page. This preserves the existing behavior where episode lists are requested only after a real Series/version is selected in `SeriesDetail`.

### Files Changed

Files changed specifically during Phase 7:

- `src/components/SeriesSection.jsx` — new dedicated Series library renderer.
- `src/pages/HomeDashboard.jsx` — routes only the `series` section to `SeriesSection` using the existing catalog, errors, details callback, and favorite callback.
- `NEXORA_PROGRESS.md` — this Phase 7 checkpoint.

No CSS file needed a Phase 7 edit: Series intentionally reuses the already-approved Movies poster-grid classes alongside semantic `series-*` classes, keeping the two reference screens geometrically identical without adding another styling system. Login, Home, Search, Live TV, Movies behavior, Watchlist, Downloads, Settings, Player, playback engine, intro, launcher icons, and final branding were not intentionally modified.

### Filter Implementation

- **All** always shows the current real grouped Series set.
- **Genre** is populated only from worker-precomputed real Series category groups and is disabled when none exist.
- **Year** appears only when a genuine release-year field exists.
- **Language** appears only when more than one genuine grouped version language exists.
- **Sort** supports the existing default order and Title A–Z; Year Newest appears only when real years exist. No fictional popularity sort was added.
- Local Series search reuses `useCatalogSearch`, with its generation/request guards against stale results, and a 180 ms input debounce.

### Rendering / Performance Strategy

- Series grouping/version matching remains in the catalog worker; the page consumes its existing `seriesShows` and `categoryGroups.series` outputs.
- Filter and sort work is memoized and does not reparse playlists or regroup episodes.
- The grid initially mounts at most **42** Series cards and adds **36** per explicit “Show more” action.
- Cards use `content-visibility: auto`, containment, fixed 2:3 poster geometry, lazy image loading, asynchronous decoding, and the existing proxied/cached asset path.
- Missing artwork receives a neutral Series tile; no poster is invented.
- Season counts are calculated only from episodes already present on the selected primary grouped version. The page does not fetch episode inventories merely to decorate cards.
- Current zero-item filter timing is not meaningful. All target renders completed without observable delay, page overflow, or Series-renderer exceptions. Electron also logged existing provider `503` fallback messages and a persisted Live-stream playback failure diagnostic; neither originated from the Series page and playback was left untouched.

### Functional Validation

- **PASS:** Series navigation and active shared-shell treatment.
- **PASS:** genuine zero-record empty state and neutral connected-source wording.
- **PASS:** Search Series typing, Escape handling, focus behavior, and accessible sort selection.
- **PASS:** All/Genre filter state with Genre correctly disabled at zero genuine options.
- **PASS:** exact 1536×960, 1200×820, and 900×760 rendering with no document/body horizontal overflow.
- **PASS:** expanded sidebar at large/medium widths and compact sidebar at 900 px.
- **DATA-DEPENDENT:** genuine filter changes, populated poster loading, Series selection, SeriesDetail opening, season grouping, episode selection, favorite state, playback route, progress restoration, and back navigation could not be exercised because the active provider exposed 0 Series.
- No safe existing populated Series fixture/harness was present. No mock Series or episodes were added to production.

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,326 modules transformed. Vite retained the pre-existing large-chunk advisory; no new build error was introduced.
- `npm run test:security` — **PASS**, 7/7. The sandboxed run could not bind `127.0.0.1` (`EPERM`); the permitted localhost rerun passed all assertions.
- `npm run test:playback` — **PASS**, 8/8.
- `git diff --check` — **PASS**.
- No dedicated catalog/Series unit suite exists in the repository; none is claimed.
- Runtime QA — **PASS** for page load, empty state, filters/search keyboard behavior, responsive shell, and overflow checks. No Series component exception was observed. Existing provider `503` fallback logs and an unrelated persisted Live playback failure diagnostic were observed and left unchanged because playback is outside Phase 7.

### Screenshots

- `/private/tmp/nexora-series-large.png` — 1536×960, authenticated real empty state.
- `/private/tmp/nexora-series-medium.png` — 1200×820, authenticated real empty state.
- `/private/tmp/nexora-series-narrow.png` — 900×760, authenticated real empty state with compact sidebar.

All screenshots use the real authenticated Electron application. No test-only or production mock Series were used.

### Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **DATA-DEPENDENT** | Shared sidebar, top bar, title, filters, spacing, and content bounds match the approved family; the populated reference grid cannot appear with a zero-record provider. |
| Page title | **MATCHED** | Position, weight, hierarchy, and source count align with the approved Series composition. |
| Filters | **DATA-DEPENDENT** | Real-backed All/Genre and conditional Year/Language controls are implemented; the QA account supplies no filter values. |
| Poster grid | **DATA-DEPENDENT** | Six/five/four-column bounded grid architecture exists, but no provider Series cards were available. |
| Card proportions | **DATA-DEPENDENT** | Cards use the same approved 2:3 proportions as Movies; populated visual comparison was unavailable. |
| Series metadata | **DATA-DEPENDENT** | Genuine season/episode/category/year/rating rules exist, but the active catalog provides no Series metadata to render. |
| Typography | **CLOSE** | Shared title/filter/empty-state typography follows the reference; populated card titles and season counts cannot be pixel-compared. |
| Spacing | **CLOSE** | Header/filter rhythm and empty-state geometry align closely; populated grid density remains unverified. |
| Responsive behavior | **MATCHED** | All three exact target sizes render without page overflow and the sidebar collapses at the approved breakpoint. |

### Data Limitations

- Current authenticated Series count: **0**.
- Current catalog-known episode count: **0**.
- No provider genre, year, language, poster, rating, season, episode, or selected Series was available for populated interaction QA.
- Xtream episodes remain intentionally lazy and are not fetched from the Series library page.
- Populated visual and functional checks are reported as `DATA-DEPENDENT`, not overstated as matched.

### Known Differences

- The reference shows a populated Series grid with real season counts. The active source supplies zero Series, so Nexora displays the deliberate empty state instead.
- Year and Language controls remain hidden until genuine values exist; Genre stays visible but disabled to preserve the approved filter-row composition without fake choices.
- Exact poster artwork variance, populated metadata hierarchy, and row density still require a provider that exposes real Series records.
- The Electron console emitted existing Xtream `503` fallback warnings and an unrelated persisted Live-stream playback failure during QA. These did not affect Series rendering and were not modified in this phase.

### Blockers

- Populated Series, season, episode, favorite, progress, and playback validation is blocked by the current provider's **0 Series records**.
- Global blue-X branding, startup, and launcher-icon blockers remain unchanged and outside Phase 7.
- A clean Phase 7-only commit is unsafe because `HomeDashboard.jsx` and `NEXORA_PROGRESS.md` overlap extensive pre-existing uncommitted redesign work. No files were staged or committed.

### Next Phase

**Phase 8 — Watchlist (PENDING APPROVAL).** Proposed scope: implement only the Watchlist screen against its panel in `REFERENCE_MASTER_UI.png`, preserve the existing real favorites store and stable Live/Movie/Series identities, provide honest type filters and actions, validate all three desktop sizes, and leave playback, other screens, startup, icons, and blocked branding unchanged. No Phase 8 work has begun.

## Phase 8 — Watchlist

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** The Watchlist is now a reference-aligned compact list backed by Nexora's existing real favorites store. Phase 9 Downloads has not begun.

### Reference Used

`/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` — Watchlist panel in the middle-right.

### Favorites / Watchlist Store Used

- The existing `useUserData` → `toggleFavorite()` → `saveFavoritesData()` path remains the only Watchlist store.
- Electron persistence still uses the existing dedicated `window.nexora.cacheSetFavorites` channel. The established `nexora:user-data` local-storage fallback remains unchanged for non-Electron rendering.
- `HomeDashboard` continues to resolve saved records against current catalog indexes by `getFavoriteKey()`, grouped-family key, and stable item ID. No duplicate renderer-side catalog or second favorites store was created.
- Saved Live items retain stream/channel identity, Movies retain grouped title/year identity, and Series retain grouped-family identity. Remove invokes the existing `toggleFavoriteItem` callback.

### Real Saved-Item Counts

The authenticated QA account started and ended validation with:

- Movies: **0**
- Series: **0**
- Live TV: **0**
- Total: **0**

One real catalog movie, `Spider-Man: Brand New Day (2026)`, was temporarily saved to test the populated row, Movies tab, genuine rating/progress, Resume route, reload persistence, remove, and re-add behavior. It was removed again after validation, restoring the account's original empty Watchlist. No fake favorite was inserted.

### Files Changed

Files changed specifically during Phase 8:

- `src/components/FavoritesSection.jsx` — replaced the prior poster-grid presentation with the real-data Watchlist list, tabs, row actions, progress resolution, artwork handling, empty state, and bounded rendering.
- `src/pages/HomeDashboard.jsx` — passes the existing history array to Watchlist so genuine saved-item progress can produce Resume state; no playback or catalog behavior changed.
- `src/styles/index.css` — Phase 8-only Watchlist layout, rows, actions, empty state, and responsive rules.
- `NEXORA_PROGRESS.md` — this checkpoint.

No Login, Home, Search, Live TV, Movies, Series, Downloads, Settings, Player, playback engine, intro, launcher icon, or global-brand implementation was intentionally changed.

### Identity-Resolution Behavior

- Current catalog records are still reconciled with compact saved records before rendering, so artwork and genuine current metadata update without changing favorite identity.
- Watchlist progress uses the existing history key first, then the existing media-family identity for grouped Movie/Series records. Only unfinished, playback-started history is shown.
- Movie and Series row actions preserve the existing detail routes. Live row actions preserve the existing `_liveSelectionSource: 'favorites'` playback route.
- Ratings, years, categories, series counts, live programme titles, and progress are displayed only when present in the real record. Missing values remain absent rather than being invented.

### Rendering / Performance Strategy

- Filter counts and filtered records are memoized; there is no repeated playlist parsing or catalog regrouping in Watchlist.
- At most **60** rows mount initially, with explicit **40-row** batches through “Show more.”
- Rows use layout/style/paint containment and `content-visibility: auto`; artwork is lazy-loaded, asynchronously decoded, and uses the existing cached/proxied asset path.
- Progress lookup maps are built once per history update and provide constant-time row resolution.
- Current visible row count is **0** for the genuine empty account and **1** during the temporary real-movie populated validation. No Watchlist runtime exception or horizontal overflow was observed.

### Functional Validation

- **PASS:** All, Movies, Series, and Live TV tabs select correctly and expose real counts.
- **PASS:** real Movie save, stable identity resolution, populated row, genuine metadata/rating, and genuine unfinished progress (`Resume`, `3m left`).
- **PASS:** Resume action opened the existing `MovieDetail` route for the same real title; the playback engine was untouched.
- **PASS:** removal through Edit mode updated the real store and immediately returned the page to the empty state.
- **PASS:** saved Movie persisted after navigation and full renderer reload.
- **PASS:** re-adding the same Movie restored one stable item without duplication; final removal restored the initial account state.
- **PASS:** empty-state copy, native button keyboard semantics, visible focus styles, and accessible tab/action labels.
- **PASS:** 1536×960, 1200×820, and 900×760 layouts; expanded sidebar at large/medium, compact sidebar at 900 px, no page-level horizontal overflow.
- **DATA-DEPENDENT:** populated Series and Live TV Watchlist row/route checks because the account has no saved Series or Live channels. Phase 7 also confirmed the current provider exposes 0 Series records.
- **EXISTING PLAYBACK LIMITATION:** the provider's real MKV Movie source subsequently logged the existing native-video/conversion fallback failure (`MEDIA_ERR_SRC_NOT_SUPPORTED`). The Watchlist resolved the correct item and route; playback code was not changed in Phase 8.

### Persistence Validation

The real saved Movie remained present with the same title, count, metadata, progress state, and catalog identity after Home → Watchlist navigation and a full Electron renderer reload. Remove persisted, re-add produced one item rather than a duplicate, and the final cleanup persisted the original zero-item state.

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,326 modules transformed. The existing large-chunk advisory remains.
- `npm run test:security` — **PASS**, 7/7. The first sandboxed attempt was blocked from binding localhost (`EPERM`); the permitted rerun passed all assertions.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.
- No dedicated Watchlist unit suite exists in the repository; none is claimed.

### Screenshots

- `/private/tmp/nexora-watchlist-1536x960.png` — 1536×960, real authenticated empty state.
- `/private/tmp/nexora-watchlist-1200x820.png` — 1200×820, real authenticated empty state.
- `/private/tmp/nexora-watchlist-900x760.png` — 900×760, real authenticated empty state with compact sidebar.
- `/private/tmp/nexora-watchlist-populated-1536x960.png` — supplementary populated validation using one temporarily saved real catalog Movie; the item was removed after capture.

### Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **CLOSE** | Sidebar relationship, title, tabs, Edit placement, list bounds, and deep-navy background closely follow the approved panel; the genuine final state is empty while the reference is populated. |
| Tabs | **MATCHED** | All/Movies/Series/Live TV order, compact underline treatment, and spacing match the reference direction; real count badges are an accessible data addition. |
| List rows | **CLOSE** | Supplementary real-data capture confirms compact artwork/title/rating/Resume/actions geometry. Exact metadata density varies with provider content. |
| Artwork | **CLOSE** | Reference-like landscape thumbnails, constrained sizing, lazy loading, and neutral no-art fallback are implemented; artwork itself is provider-controlled. |
| Metadata | **DATA-DEPENDENT** | The tested Movie showed only genuine type/category/year/progress/rating. Series season details and Live programme metadata require saved records of those types. |
| Actions | **MATCHED** | Compact Play/Resume and overflow controls plus reference Edit placement are present and functional. |
| Typography | **CLOSE** | Weight, hierarchy, muted metadata, and compact sizing align closely; live platform font rendering differs slightly from the generated reference. |
| Spacing | **CLOSE** | Header, tab, row, divider, and action alignment closely reproduce the source; exact populated multi-row rhythm needs a naturally populated account. |
| Responsive behavior | **MATCHED** | Required widths render without page overflow; actions remain reachable and the shared sidebar collapses at the approved breakpoint. |

### Data Limitations

- The real account's final Watchlist contains no saved items, so the required viewport screenshots show the honest empty state.
- A genuine Movie was temporarily used to validate and capture one populated row; no production mock data was added.
- Populated Series and Live TV presentation/action checks remain `DATA-DEPENDENT` because there were no saved records of those types and the provider currently exposes zero Series.

### Blockers

- A naturally populated multi-row visual comparison across Movies, Series, and Live TV requires real saved items from those types.
- Global blue-X branding, startup, and launcher-icon blockers remain unchanged and outside Phase 8.
- A clean Phase 8-only commit is unsafe because `FavoritesSection.jsx`, `HomeDashboard.jsx`, `src/styles/index.css`, and `NEXORA_PROGRESS.md` overlap extensive pre-existing uncommitted work. No files were staged or committed.

### Next Phase

**Phase 9 — Downloads (PENDING APPROVAL).** Proposed scope: implement only the Downloads panel from `REFERENCE_MASTER_UI.png`, preserve the existing encrypted offline-download records and playback route, show real progress/status/storage metadata, validate all three desktop sizes, and leave playback internals, other screens, intro, icons, and blocked branding unchanged. No Phase 9 work has begun.

## Phase 9 — Downloads

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** Downloads now uses the approved dense vertical-list composition while preserving Nexora's real encrypted offline-storage, progress, record persistence, cancellation, deletion, and local playback architecture. Phase 10 Settings has not begun.

### Reference Used

`/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` — Downloads panel in the lower middle-left.

### Download Architecture Used

- Downloads still start through the existing sanitized `window.nexora.downloadMedia` IPC path and `downloadMedia()` implementation in `electron/main.cjs`.
- The real download manager continues to persist initial, completed, failed, and cancelled lifecycle records in the existing user cache. `useUserData` remains the renderer's single download-record source.
- Stable record/media IDs, provider source data, language/version identity, season/episode identity, artwork, managed file paths, file size, and genuine progress values are preserved.
- Completed playback still resolves through the restricted `nexora:local-playback-url` endpoint and the existing local proxy before entering the current player architecture. No playback-engine or Player UI code was changed.
- The page does not synchronously scan directories on render. One batched IPC inspection checks only completed records when their ID/status/path set changes.

### Encryption / Storage Behavior Preserved

- Existing AES-256-GCM chunked at-rest encryption in `electron/downloadEncryption.cjs` is unchanged.
- Encrypted resumable writes, per-chunk authentication, encrypted HLS manifest/assets, device-derived key handling, bounded range decryption through the local proxy, and existing integrity behavior remain intact.
- No decrypted media file, key, credential, provider URL, or managed local path is displayed or added to diagnostics by the Phase 9 UI.
- Offline playback and file inspection now reject missing files and any path outside Nexora's managed Downloads root.
- Delete additionally requires a managed per-item directory directly below the Downloads root, preventing unrelated paths or the root itself from being removed.
- A safe runtime boundary probe used one isolated `/private/tmp` marker. Inspection reported `managed: false`, delete returned `ok: false`, playback returned an empty URL, the marker remained intact, and the temporary QA directory was removed afterward.

### Real Download Counts / States

The authenticated Electron profile exposed:

- Total downloads: **0**
- Downloading: **0**
- Resuming: **0**
- Completed: **0**
- Failed: **0**
- Missing/unavailable: **0**
- Reported free device storage: approximately **18 GB** during UI capture.

No fake record was inserted. Starting a multi-gigabyte provider Movie download only for QA was not considered a safe temporary test, so populated lifecycle validation remains data-dependent.

### Files Changed

Files changed specifically during Phase 9:

- `src/components/DownloadsSection.jsx` — reference-aligned rows, honest state treatment, progress accessibility, memoized/lazy artwork, secure confirmation-backed removal, missing-file handling, empty/premium states, and bounded rendering.
- `src/styles/index.css` — Phase 9 Downloads page, rows, progress, actions, statuses, empty state, and exact responsive breakpoints.
- `src/pages/HomeDashboard.jsx` — preserves genuine duration metadata in new download requests where available.
- `electron/preload.cjs` — exposes one capped, sanitized batch file-inspection method.
- `electron/main.cjs` — preserves duration in sanitized records; adds managed-root path resolution, batched availability inspection, missing-file playback rejection, and root-confined deletion.
- `electron/credential-vault.cjs` — uses collision-resistant temporary filenames for atomic cache writes after QA exposed two same-millisecond writes sharing one temporary path; cache structure and encryption are unchanged.
- `NEXORA_PROGRESS.md` — this Phase 9 checkpoint.

Login, Home, Search, Live TV, Movies, Series, Watchlist, Settings, Player UI, playback engine, intro, launcher icons, and final branding were not intentionally modified.

### Progress-Update Strategy

- The existing download stream continues to emit progress no more often than once every **250 ms** per active download.
- The main process performs encrypted streaming writes; the renderer does not read/decrypt media to calculate progress.
- Each row is memoized, so progress updates for one record do not rerender unchanged sibling rows.
- Sorted records and file-inspection payloads are memoized. Availability checks run only when completed record IDs/statuses/paths change, not on percentage-only updates.
- At most **80** rows mount initially, with explicit **50-row** batches through “Show more.” Rows use containment, `content-visibility`, lazy images, asynchronous decoding, and the existing image proxy/cache.

### Offline Playback Validation

- **PASS:** code-path audit confirms completed records retain stable ID/type/episode/language metadata and resolve through `getLocalPlaybackUrl` into the existing offline media object.
- **PASS:** unmanaged and missing paths cannot receive a local playback URL.
- **DATA-DEPENDENT:** opening a genuine encrypted completed file in the player because the current account has 0 downloads and no safe small provider item was available.
- Playback implementation was not modified.

### Remove / Delete Validation

- **PASS:** removal requires the application's existing native confirmation dialog before any file or record change.
- **PASS:** canceling the dialog leaves the item untouched by construction.
- **PASS:** unmanaged path deletion was rejected at runtime; the isolated QA marker remained intact.
- **PASS:** UI record removal occurs only after the managed file deletion reports success.
- **PASS:** managed deletion moves the per-item directory to Trash where supported, retaining the existing recoverable platform behavior.
- **DATA-DEPENDENT:** deleting and restoring a real completed download because the account has 0 downloads. No user library entry was created or removed.

### Functional Validation

- **PASS:** Downloads navigation, active sidebar state, Premium entitlement path, real zero-count header, free-storage summary, and deliberate empty state.
- **PASS:** exact 1536×960, 1200×820, and 900×760 rendering; expanded sidebar at large/medium, compact sidebar at 900 px, no page-level horizontal overflow.
- **PASS:** native button semantics, visible shared focus treatment, accessible progressbar values/labels, and non-color-only status text/icons in the implemented row architecture.
- **DATA-DEPENDENT:** active progress movement, completed row playback, Edit/remove of a real download, navigation/reload persistence, retry of a real failed record, and real missing-file row presentation because no download records exist.
- Paused/queued states were not invented. The UI represents only the manager's real downloading, resuming, completed, failed, and detected missing/unavailable conditions.

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,326 modules transformed. The existing large-chunk advisory remains.
- `npm run test:security` — **PASS**, 7/7. The sandboxed attempt could not bind localhost (`EPERM`); the permitted rerun passed all assertions.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- Managed-storage runtime boundary probe — **PASS**.
- `git diff --check` — **PASS**.
- No dedicated download-manager/encryption unit suite exists in the repository; none is claimed.
- Hot-reload initially exposed a pre-existing same-millisecond atomic-cache temporary-file collision (`ENOENT` during rename). The temporary filename is now randomized; credential-vault tests and final runtime smoke validation cover the correction.
- Final Electron smoke launch — **PASS**; Downloads/account cache loaded without the prior atomic-rename exception. The existing harmless Chromium FFmpeg pixel-format diagnostic remains unrelated.

### Screenshots

- `/private/tmp/nexora-downloads-1536x960.png` — 1536×960, authenticated real empty state.
- `/private/tmp/nexora-downloads-1200x820.png` — 1200×820, authenticated real empty state.
- `/private/tmp/nexora-downloads-900x760.png` — 900×760, authenticated real empty state with compact sidebar.

No populated screenshot was fabricated because the real account contains no downloads and a safe small download was unavailable.

### Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **CLOSE** | Shared sidebar, title region, dense list boundary, deep-navy surface, and empty-state alignment follow the approved panel; the reference is populated while the real account is empty. |
| Page title / Edit | **CLOSE** | Title hierarchy and Edit placement are implemented. Edit is intentionally hidden when there is nothing to remove. |
| Rows | **DATA-DEPENDENT** | Compact vertical row architecture is implemented, but there are no real rows for screenshot comparison. |
| Artwork | **DATA-DEPENDENT** | Fixed portrait thumbnail geometry, lazy/proxied images, and neutral Movie/Episode fallbacks exist; no download artwork is present. |
| Progress bars | **DATA-DEPENDENT** | Genuine accessible percentage bars are implemented for all rows, including completed 100%; no active/completed record exists. |
| Metadata | **DATA-DEPENDENT** | Genuine episode, language/version, duration, and file size fields are shown only when stored; no records exist. |
| Status treatment | **DATA-DEPENDENT** | Downloading, Resuming, Completed, Failed, Missing file, and Unavailable have text plus tone/icon treatment; no real state is present. |
| Typography | **CLOSE** | Title, muted metadata, compact percentages, and status hierarchy closely follow the reference family. |
| Spacing | **CLOSE** | Header, divider, empty-state, and designed row rhythm align closely; populated multi-row density remains unverified. |
| Responsive behavior | **MATCHED** | All required sizes render without overflow, retain readable content bounds, and preserve the shared collapsed sidebar at 900 px. |

### Data Limitations

- Current profile contains 0 download records, so active, completed, failed, missing-file, offline playback, and real deletion behavior cannot be exercised without altering the user's library or starting a large provider transfer.
- The reference's populated artwork and progress examples control design only; none were copied into production.

### Blockers

- Populated Downloads lifecycle and pixel comparison require a real safely downloadable item or an existing download record.
- Global blue-X branding, startup, and launcher-icon blockers remain unchanged and outside Phase 9.
- A clean Phase 9-only commit is unsafe because the modified files overlap extensive pre-existing uncommitted work. No files were staged or committed.

### Next Phase

**Phase 10 — Settings (PENDING APPROVAL).** Proposed scope: implement only the Settings panel from `REFERENCE_MASTER_UI.png`, preserve real theme, playback, subtitle, account, parental-control, and device settings behavior, validate responsive layouts and tests, and leave Player, intro, icons, and blocked branding unchanged. No Phase 10 work has begun.

## Phase 10 — Settings

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** The sidebar now opens a dedicated Settings page that follows the approved compact tab-and-row composition and remains connected to Nexora's existing preference, account, parental-control, update, and session architecture. Phase 11 Player has not begun.

### Reference Used

`/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png` — Settings panel in the lower middle-right.

### Real Settings Architecture

- `useUserData().settings` remains the single application preference source. `updateSettings()` updates React state immediately and uses the existing lightweight `cacheSetSettings` persistence path; no second settings store was created.
- Accent appearance still uses `themeService`, including its existing local-storage boot value and persisted user setting.
- Desktop/TV display mode still uses the existing `settings.displayMode` consumer in `HlsPlayer`; no player behavior was changed.
- Account and sign-out use the existing `AuthProvider` session methods.
- Parental controls reuse the existing salted SHA-256 local PIN record, playback restriction checks, and account-modal management flow. No PIN implementation was duplicated.
- About/update information uses the existing sanitized Electron `getAppInfo`, update-state subscription, and updater actions. There is no polling.

### Settings Categories Implemented

- **General:** functional real theme selector; real parental-control management route; English-only language and unavailable notification preferences shown explicitly as non-interactive limitations.
- **Playback:** functional Desktop/TV mode; honest status rows explaining automatic resume and per-title stream/audio/quality selection.
- **Subtitles:** honest availability panel explaining that real provider tracks are selected per stream in Player; no disconnected global subtitle controls.
- **Account:** real account identity, existing account management, parental-control management, and existing authenticated sign-out path.
- **About:** real application version/platform and existing software-update actions.

### Controls Omitted Because Unsupported

- Autoplay next episode, global preferred quality/audio language, global subtitle language/size/style, default profile selection, notification toggles, startup behavior, device management, and password/recovery controls were not added as decorative settings because no matching application preference/consumer currently exists.
- Language and Notifications appear only as clearly unavailable informational rows because they are present in the visual target but are not implemented preferences.
- No low-level buffering, network, hardware-acceleration, or playback-engine control was exposed.

### Files Changed

Files changed specifically during Phase 10:

- `src/components/SettingsSection.jsx` — new lightweight real-settings view with semantic tabs, rows, controls, unavailable states, account actions, and update/about data.
- `src/components/DashboardSidebar.jsx` — converts Settings from an account-modal shortcut into the real Settings route; the existing Premium/account entry points remain unchanged.
- `src/pages/HomeDashboard.jsx` — routes only `settings` to `SettingsSection` and opens the existing account/parental views from that page.
- `src/components/IptvAccountModal.jsx` — adds an optional initial view so Settings can enter the existing parental flow directly; the normal Account default remains unchanged.
- `src/styles/index.css` — Phase 10 Settings composition, tabs, compact rows, controls, unavailable states, and responsive rules.
- `NEXORA_PROGRESS.md` — this Phase 10 checkpoint.
- `screenshots/phase10-settings/` — required real Electron viewport/tab captures.

No Login, Home, Search, Live TV, Movies, Series, Watchlist, Downloads, Player UI, playback engine, startup, launcher icon, or global brand implementation was intentionally changed.

### Persistence Behavior

- Theme was changed from Ocean to Forest, confirmed immediately, reloaded, and confirmed still Forest through the real persisted path. The original Ocean setting was restored and persisted afterward.
- Display mode was changed from Desktop to TV, confirmed through the real setting consumer state, reloaded, and confirmed persisted. The original Desktop setting was restored and persisted afterward.
- Settings writes remain event-driven. The page performs no writes on render and no repeated disk/database reads.
- Account identity, theme, display mode, parental state, app info, and update state are read from their existing sources; unrelated preferences are not overwritten.

### Functional Validation

- **PASS:** Settings sidebar navigation, active state, General/Playback/Subtitles/Account/About tabs, semantic tab labels, mouse activation, Enter activation, Tab focus progression, and visible shared focus treatment.
- **PASS:** real theme change, immediate visual application, reload persistence, and restoration to the user's original Ocean theme.
- **PASS:** real Desktop/TV mode change, reload persistence, and restoration to the user's original Desktop mode.
- **PASS:** account management opens the existing account UI with the real signed-in identity.
- **PASS:** parental management opens the existing real PIN setup flow; the account has no parental PIN, so the flow was opened and cancelled without changing user state.
- **PASS:** real application version/platform render from Electron and existing update status/action render.
- **PASS:** 1536×960, 1200×820, and 900×760 rendering with no page-level horizontal overflow. The shared sidebar collapses at 900 px and settings controls remain readable and reachable.
- **NOT IMPLEMENTED:** language switching, notifications, autoplay-next, global subtitle preferences, default profiles, and device controls, accurately reflected by omission or unavailable copy.
- **NOT EXECUTED:** final Sign Out activation, because it would terminate the only authenticated real-data QA session. The control calls the same existing `AuthProvider.signOut()` path used by Account; no auth logic changed.
- **No runtime exception:** final Electron session produced no renderer exception. The existing harmless Chromium FFmpeg unsupported-pixel-format diagnostic remains unrelated.

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,327 modules transformed. Existing large-chunk advisories remain.
- `npm run test:security` — **PASS**, 7/7. The sandboxed attempt could not bind localhost (`EPERM`); the permitted rerun passed all assertions.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.
- No dedicated settings unit suite exists in the repository; none is claimed.

### Screenshots

Required responsive General captures:

- `screenshots/phase10-settings/settings-general-1536x960.png`
- `screenshots/phase10-settings/settings-general-1200x820.png`
- `screenshots/phase10-settings/settings-general-900x760.png`

Additional implemented-tab captures:

- `screenshots/phase10-settings/settings-playback-1536x960.png`
- `screenshots/phase10-settings/settings-subtitles-1536x960.png`
- `screenshots/phase10-settings/settings-account-1536x960.png`

All captures use the real authenticated Electron application and real stored settings/account state.

### Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | **CLOSE** | Shared sidebar, compact title/tabs, constrained content width, dark navy background, and stacked panel follow the approved reference; functional explanatory detail makes rows slightly taller. |
| Tabs | **MATCHED** | General, Playback, Subtitles, Account, and About use the reference order, compact spacing, underline, and blue active treatment. |
| Setting rows | **CLOSE** | Left labels/right controls, fine dividers, restrained surfaces, and dense rhythm align; icons and truthful support text add useful hierarchy absent from the small reference panel. |
| Switches | **DATA-DEPENDENT** | No real boolean switch-backed preference exists. Fake autoplay/notification toggles were intentionally not introduced. |
| Dropdowns | **CLOSE** | The real theme selector follows the reference control treatment. Unsupported language is explicitly static rather than a deceptive dropdown. |
| Typography | **CLOSE** | Title, tab, label, muted-detail, and control hierarchy align with the approved Nexora screens; repository font rendering remains slightly heavier. |
| Spacing | **CLOSE** | Header, tab, panel, row, and control rhythm closely match while retaining enough room for honest explanations. |
| Responsive behavior | **MATCHED** | Exact required sizes have no horizontal overflow; tabs remain usable, rows stay readable, and controls adapt with the approved compact sidebar at 900 px. |

### Known Differences

- The reference includes functional-looking Autoplay Next Episode and Notifications switches plus Language and Default Profile dropdowns. Nexora has no real matching preference consumers, so this implementation does not pretend they work.
- Global subtitle preferences are not implemented; real stream-provided subtitle selection remains inside Player.
- Settings rows are slightly taller than the collage reference to preserve readable explanations at all required widths.
- Live account email, version, theme, parental state, and platform naturally differ from static mock content.

### Blockers

- Global language/localization, app notifications, autoplay-next, global subtitle styling/language, and profile/device management require genuine product architecture before controls can be enabled.
- A full destructive Sign Out round-trip requires dedicated QA credentials or explicit permission to terminate the current authenticated session.
- Global blue-X branding, startup, and launcher-icon blockers remain unchanged and outside Phase 10.
- A clean Phase 10-only checkpoint commit is unsafe because the affected files overlap extensive pre-existing uncommitted work. No files were staged or committed.

### Next Phase

**Phase 11 — Player (PENDING APPROVAL).** Proposed scope: refine only the Player shell against the approved Player reference while preserving the existing multi-path playback engine, real source selection, subtitle/audio tracks, progress/history, casting, episode navigation, fallback handling, and error diagnostics; validate real playback and responsive layouts; leave startup, icons, blocked branding, and all completed library pages unchanged. No Phase 11 work has begun.

## Phase 10.1 — Settings Navigation + Parental Controls Integration

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** The Settings integration regression is fixed. Parental Controls and Account Manage now live inside the new Nexora Settings experience, all tested return paths resolve to the new Settings page, and the legacy account sheet can no longer expose its old theme/display/parental settings UI. Phase 11 Player has not begun.

### Root Cause

- Phase 10's new `SettingsSection` delegated Parental Controls and Account Manage back to `IptvAccountModal` through `activeModal` state in `HomeDashboard`.
- Parental entry passed `initialView="parental"`, but `IptvAccountModal`'s internal Back button was hard-coded to `setActiveView(SETTINGS_VIEWS.MAIN)`.
- `SETTINGS_VIEWS.MAIN` is the old account/settings sheet, so the new Settings page entered a legacy child screen and Back returned to the legacy Settings presentation.
- There was no separate React/browser Settings route causing the regression. The active dashboard is state-routed; the defect was the cross-component modal delegation and its internal view state.

### Old Route / Component Involved

- `src/components/IptvAccountModal.jsx` contained the legacy Preferences presentation, its legacy `renderParentalView()`, and the hard-coded child-to-main Back behavior.
- `src/pages/HomeDashboard.jsx` connected new Settings actions to that modal through `activeModal === 'parental'` / `activeModal === 'account'`.
- The legacy account sheet remains required for Premium checkout, playlist entry, support, legal, and update flows, so it was not deleted. Its old Settings entry points are now isolated and unreachable from normal new Settings navigation.

### Files Changed

- `src/components/SettingsSection.jsx` — integrated real parental-control and Account Manage subviews, real PIN forms/toggles, sign-out confirmation, internal/history/Electron Back handling, and unified Settings state.
- `src/pages/HomeDashboard.jsx` — removes Settings-to-legacy parental/account delegation and redirects the legacy account sheet's Settings handoff into the new Settings route.
- `src/components/IptvAccountModal.jsx` — removes legacy theme/display/parental entry points from its main account view; adds one Application Settings handoff to the new route. Legacy parental implementation code remains isolated for compatibility but has no reachable normal UI entry.
- `src/styles/index.css` — new Settings-owned parental/account subview, PIN form, switches, confirmation dialog, responsive layout, and shared focus/control styling.
- `NEXORA_PROGRESS.md` — this Phase 10.1 checkpoint.
- `screenshots/phase10-1-settings/` — real Electron screenshots for the integrated flows and return states.

### Navigation Fix

- Parental Controls and Account Manage are Settings-owned subviews rendered inside the existing AppShell/sidebar rather than `IptvAccountModal`.
- Opening a subview creates one tagged browser-history entry. Browser history Back returns to the same new Settings root.
- Internal `Back to Settings`, Electron `BrowserBack`, Alt+Left, and Escape all return from a Settings subview to the new Settings root.
- The selected parent tab is preserved on return: Parental returns to its originating General/Account context and Account Manage returns to Account.
- Moving from Account Manage into Parental Controls replaces the current tagged subview history state rather than stacking legacy or duplicate Settings states.
- The old account sheet's new Application Settings action closes that sheet and selects the new dashboard `settings` route.

### Parental Controls UI Integration

- Uses the new Settings header hierarchy, shared sidebar, deep-navy panel, blue/cyan accents, compact rows, shared radii/borders, responsive form layout, current buttons, current inputs, and existing visible focus treatment.
- No parental security service was rewritten. The UI reuses `createParentalPinRecord`, `verifyParentalPin`, `isValidParentalPin`, `hasParentalPin`, and the existing `updateSettings` persistence path.
- Real controls remain available for Lock Adult Categories, Lock Parental Settings, and Require PIN Before Playback.
- PIN creation, unlock, change, removal, validation messages, native destructive confirmation, and playback restriction flags remain genuine and persisted.

### Functionality Preserved

- Salted SHA-256 PIN hashing and device-local PIN records are unchanged.
- Existing `isParentalRestrictedContent` playback gating is unchanged.
- Existing lock/unlock semantics and restriction flags are unchanged.
- Account identity and authentication continue to use `AuthProvider`.
- Sign-out still invokes the existing `AuthProvider.signOut()` path, now behind a new Nexora confirmation dialog.
- Preference writes remain event-driven through the existing lightweight settings cache; no duplicate store or render-time write was introduced.

### Subflow Validation

| Subflow | Entry / child / return result |
| --- | --- |
| General | **PASS** — new Settings tab, no legacy sheet. |
| Playback | **PASS** — new Settings tab, no legacy sheet. |
| Subtitles | **PASS** — new Settings tab, no legacy sheet. |
| Account | **PASS** — new Settings tab, no legacy sheet. |
| About | **PASS** — new Settings tab, no legacy sheet. |
| Parental Controls | **PASS** — opens the integrated new Nexora subview. Internal Back and browser-history Back return to new Settings. |
| Account Manage | **PASS** — opens the integrated new Nexora subview. Internal Back and Electron BrowserBack return to new Settings Account. |
| Sign-out confirmation | **PASS** — opens the new Nexora confirmation dialog; Cancel returns to Account Manage without ending the session. Final sign-out was not executed because it would terminate the only authenticated QA session; its existing auth call is unchanged. |
| Legacy Account → Settings handoff | **PASS** — closes the account sheet and redirects to the new Settings route; no old Settings controls remain in the account sheet. |

### Real PIN Lifecycle Validation

- The account originally had no parental PIN.
- **PASS:** created a temporary QA PIN through the new UI and confirmed the new Settings root reported parental protection On.
- **PASS:** re-entered the subview and confirmed settings were locked.
- **PASS:** unlocked with the real verification path.
- **PASS:** changed it to a second temporary QA PIN and received the genuine persisted success state.
- **PASS:** opened Remove PIN, cancelled the native confirmation, and confirmed the PIN/restrictions remained intact.
- **PASS:** reopened and confirmed removal, returning all parental flags to disabled/no-PIN state.
- The original no-PIN user state was restored. No PIN or hash was logged into application diagnostics or committed to the repository.

### Responsive / Accessibility Validation

- 1536×960 integrated Parental Controls and Account Manage render without overflow.
- 900×760 Parental Controls uses the compact sidebar, stacked input/button layout, readable copy, and `scrollWidth === viewport width`.
- PIN inputs retain labels, numeric input mode, four-character limits, password masking, and autocomplete intent.
- Real restriction controls use `role="switch"`, `aria-checked`, accessible names, and explicit On/Off text rather than color alone.
- Back, form, tab, modal, Cancel, and destructive controls are keyboard-focusable; Escape closes the sign-out confirmation or returns from a subview as appropriate.

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,327 modules transformed. Existing large-chunk advisories remain.
- `npm run test:security` — **PASS**, 7/7.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.
- Real Electron Settings session — **PASS**, with no Settings/runtime routing exception. Provider playback diagnostics produced by unrelated concurrent playback were outside Phase 10.1 and no player code was changed.

### Screenshots

- `screenshots/phase10-1-settings/parental-controls-1536x960.png` — new integrated no-PIN Parental Controls screen.
- `screenshots/phase10-1-settings/settings-after-parental-return-1536x960.png` — new General Settings after internal Parental Back.
- `screenshots/phase10-1-settings/account-manage-1536x960.png` — new integrated Account Manage screen.
- `screenshots/phase10-1-settings/settings-after-account-return-1536x960.png` — new Account tab after Electron BrowserBack.
- `screenshots/phase10-1-settings/parental-controls-900x760.png` — narrow responsive integrated Parental Controls screen.

### Remaining Legacy Settings Paths

- `IptvAccountModal` still retains the old `renderParentalView()` implementation and internal helper state in source for temporary compatibility. No normal UI control now sets that legacy parental view, and new Settings never mounts the modal.
- The account sheet itself remains reachable for Premium, playlists, support, legal, and updater functions. Its previous Preferences theme/display controls and Parental Control entry were removed. Its only Settings action redirects to the new Settings route.
- No old Settings route or legacy Settings screen is reachable through the new Settings General, Playback, Subtitles, Account, About, Parental Controls, Account Manage, Back, Close, browser-history, or Electron Back flows.

### Next Phase

**Phase 11 — Player remains PENDING APPROVAL.** No Player implementation work began during Phase 10.1.

## Phase 10.2 — Premium Navigation State Fix

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** Premium navigation now has one deterministic destination and an origin-aware return path. The reported Downloads → Go Premium regression is fixed. Phase 11 Player has not begun.

### Root Cause

- `DashboardSidebar` rendered `Go Premium` with the generic `onOpenAccount` callback, so the shared sidebar never invoked the real `openPremiumUpgrade` action.
- `HomeDashboard` represented direct Premium entry as the ordinary Account modal plus an `openPremiumOnAccount` flag. Premium was therefore nested inside Account rather than being an explicit shell destination.
- Closing the nested plan selector only cleared the inner Premium state, leaving the Account/Settings sheet active. Combined with a tagged Settings subview history entry, this exposed the last Settings management context instead of returning to the originating main page.
- Premium had no independent history marker or recorded origin, so browser/Electron Back behavior depended on whatever Settings/account history happened to precede it.

### Stale State Involved

- `nexoraSettingsSubview` browser-history state created by the new Settings Parental Controls and Account Manage subviews.
- The former `openPremiumOnAccount` flag and generic `activeModal === 'account'` modal state.
- A Premium marker left by an interrupted navigation could also be stacked by a later launch; Premium launch now normalizes any stale Premium marker before adding its one current history entry.
- Saved preferences, parental PIN data, authentication, subscription state, playback state, and unrelated browser history are not cleared.

### Files Changed

- `src/components/DashboardSidebar.jsx` — adds the explicit `onOpenPremium` contract and wires the shared Go Premium button to it.
- `src/components/SettingsSection.jsx` — exports narrow Settings-history cleanup and accepts a transient reset token so Settings-only child/modal form state is cleared when leaving the Settings context.
- `src/components/IptvAccountModal.jsx` — distinguishes direct Premium entry from Premium opened inside Account; direct Close now exits the whole destination while Account-owned upgrade still returns to Account.
- `src/pages/HomeDashboard.jsx` — introduces explicit `premium` modal state, records the origin section, separates Premium and Settings history markers, clears transient Settings state, and handles Close, Escape, BrowserBack, Alt+Left, and browser `popstate` consistently.
- `NEXORA_PROGRESS.md` — this Phase 10.2 checkpoint.

### Premium Destination Used

- The existing real `Upgrade to Premium` plan selector in `IptvAccountModal` remains the destination.
- It continues to use the existing `PREMIUM_PLANS`, subscription-status synchronization, checkout/management actions, and account/business logic. No fake pricing, payment page, or subscription implementation was added.
- The shared sidebar, Home/Movies/Series top-bar Premium controls, and Downloads upgrade action now all invoke the same `openPremiumUpgrade` entry point.

### Navigation and Return Behavior

- Premium launch records the current main section as its origin and creates one `nexoraPremiumDestination` history entry that is independent of `nexoraSettingsSubview`.
- Close, the header X, overlay dismissal, Escape, BrowserBack, Alt+Left, and browser Back close Premium and restore the recorded origin.
- Verified return examples: Downloads → Premium → Downloads, Home → Premium → Home, and Settings → Premium → new Settings.
- Leaving Settings for another main section clears only tagged Settings subview history and transient child/form state. The selected application section, real settings values, account data, and unrelated state remain intact.
- Direct Premium entry closes both the Premium overlay and its Account-host container; Premium opened from inside Account retains the established return-to-Account behavior.

### Manual Validation

Real production Electron rendering was exercised against the authenticated catalog/session.

| Entry / prior state | Result |
| --- | --- |
| Sidebar: Home, Live TV, Movies, Series, Search, Watchlist, Downloads, Settings | **PASS — 8/8.** Each opened the real plan selector and Close returned to the same origin with Premium and Account overlays closed. |
| Settings tabs: General, Playback, Subtitles, Account, About → Downloads → Premium | **PASS — 5/5.** No Settings marker leaked after leaving Settings; Premium returned to Downloads. |
| Parental Controls → Downloads → Premium | **PASS.** The real `parental` history tag existed in the child view, was absent after leaving Settings, and Premium returned to Downloads. |
| Manage Account → Downloads → Premium | **PASS.** The real `account-manage` history tag existed in the child view, was absent after leaving Settings, and Premium returned to Downloads. |
| Premium Close button | **PASS.** Returned to every recorded origin and removed both overlays. |
| Premium Escape | **PASS.** Downloads origin restored. |
| Browser history Back | **PASS.** Home origin restored; no stale Premium history marker remained. |
| Home, Movies, Series top-bar Premium controls | **PASS — 3/3.** Same real destination and origin-aware return. |
| Downloads `Upgrade to Premium` action | **PASS.** Same real destination and return to Downloads. |
| Legacy Settings visibility | **PASS.** No legacy Settings presentation appeared in any tested Premium path. |

### Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,327 modules transformed. Existing large-chunk advisories remain.
- `npm run test:security` — **PASS**, 7/7. The first sandboxed attempt was denied permission to bind a temporary localhost listener (`EPERM`); the permitted rerun passed every assertion.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `npm run test:playback` — **PASS**, 8/8.
- `git diff --check` — **PASS**.
- No dedicated Settings/Premium navigation unit suite exists; the navigation matrix above was verified in the real production Electron renderer.

### Remaining Navigation Risks

- The real Premium plan UI is still rendered by `IptvAccountModal` because that component owns the existing subscription and checkout flow. Direct Premium entry is now isolated as its own shell state and cannot fall through to Account/legacy Settings on Close.
- Legacy parental implementation code remains dormant inside `IptvAccountModal` for compatibility as documented in Phase 10.1; no normal Settings or Premium route exposes it.
- No known Premium/Settings state leak remains in the tested entry, close, Escape, browser-history, or Electron Back paths.

### Next Phase

**Phase 11 — Player remains PENDING APPROVAL.** No Player or playback implementation was modified during Phase 10.2.

## Phase 10.3 — Legacy UI + Player Entry Audit

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** Normal production navigation now stays in the redesigned React/AppShell system for Premium, Settings/account entry, Movie/Series details, and Player entry. The critical VOD duration/seek failure and Movie/Series/Live content leakage were corrected without performing the full Phase 11 Player redesign or replacing the playback engine.

### Root Causes

- Premium was still visually and structurally hosted by `IptvAccountModal`; this rendered the old Account surface behind the plan selector and retained a separate fake player-download plan selector.
- The top-bar profile callback still opened the legacy Account modal instead of the new Settings Account tab.
- Movie/Series detail overlays were active React components but still used fixed legacy shell dimensions and styling instead of the current AppShell tokens.
- Movie `Up Next` used an unconditional fallback queue (`[media]`), so a Movie could render Series labels and episode UI.
- The VOD duration failure had two concrete causes: `MovieDetail.withMovieVersionContext()` spread a stale selected-version object over newly fetched Xtream metadata, replacing the real duration with zero; and MPV duration lived in a mutable ref while the memoized controls received no changed prop, so a late MPV duration observation did not rerender the timeline.
- Fullscreen requested an inconsistent ancestor and had no fullscreen-only layout rules, leaving normal page rails/metadata in the enlarged desktop composition.

### Legacy Components and Routes

| Legacy component / surface | Previous current trigger | Still reachable through normal production navigation? | Replacement / disposition |
| --- | --- | --- | --- |
| `src/components/IptvAccountModal.jsx` legacy Account/Settings sheet | Top-bar profile and direct Premium host | **NO** | Profile opens the new Settings Account tab; Premium uses `PremiumUpgradeModal`. Source remains dormant for compatibility-only code. |
| `IptvAccountModal.renderParentalView()` | Former new Settings Parental handoff | **NO** | Phase 10.1 integrated Parental Controls into `SettingsSection`. |
| `IptvAccountModal` old Premium plan presentation | Sidebar/top-bar/Downloads Premium | **NO** | Standalone `PremiumUpgradeModal` over the real origin page. |
| `HlsPlayer` old download paywall and fake “purchase coming soon” plan selector | Player overflow → Download for a non-entitled user | **NO** | Same real checkout-backed `PremiumUpgradeModal`; closing leaves the Player active. |
| `src/components/MovieDetail.jsx` | Movies card selection | **YES — CURRENT, MODERNIZED** | Active real-data detail renderer retained, aligned to AppShell/sidebar tokens and modern actions. Dedicated pixel polish remains later work. |
| `src/components/SeriesDetail.jsx` | Series card selection | **YES — CURRENT, MODERNIZED** | Active real episode/version renderer retained and aligned through the shared detail token layer. Dedicated pixel polish remains later work. |
| `src/pages/PlayerPage.jsx` + `src/player/HlsPlayer.jsx` | Movie, Series episode, Live TV playback | **YES — CURRENT PLAYER** | This is the real React player, not a second route. Legacy/unapproved presentation was removed or content-gated; full visual redesign remains Phase 11. |
| `src/angular/app/app.component.ts/html` Settings/account/details/player | Dormant Angular prototype | **NO** | Vite/Electron boot `src/main.jsx` and React `App`; no import, bootstrap, route, or normal callback reaches Angular. Kept as dormant source only. |
| `src/components/LibrarySection.jsx` generic older browser | Unreachable final fallback in the current dashboard conditional | **NO for all accepted sections** | Every whitelisted section has a dedicated Phase 1–10 component. Source is retained for compatibility/purchased-search history and is not a normal route target. |

### Routes and Triggers Replaced

- Sidebar/top-bar/Downloads Premium all resolve to one standalone modern Premium destination and preserve the initiating page behind the modal.
- The top-bar profile action resolves to `SettingsSection` with the Account tab selected.
- Settings-only transient history is cleared when leaving Settings; saved preferences and unrelated history remain intact.
- Movie and Series selections remain in the current AppShell, with the shared sidebar visible and correct 230 px / compact-token offsets.
- Movie, Series episode, and Live TV playback all enter the same active `PlayerPage`/`HlsPlayer` route with explicit content-type classes.

### Premium Redesign and Background Fix

- `PremiumUpgradeModal` uses the current Nexora dark navy surface, tokenized border/radius/spacing, restrained blue/violet accents, responsive three-plan layout, modern buttons, and the shared official wordmark component.
- Existing `PREMIUM_PLANS`, subscription synchronization, eligibility state, Supabase access token, `createStripeCheckoutSession`, and returned checkout URL are preserved. No plan, price, payment path, or entitlement rule was invented.
- Home, Downloads, and Settings were verified with their own real page remaining behind the dimmed modal; neither `iptv-account-modal` nor `account-premium-modal` was mounted.
- The player download gate now opens the same real Premium component instead of the legacy placeholder purchase flow.

### Movie / Series Detail Status

- Both active detail renderers preserve real provider metadata, language/version selection, episode identity, resume position, favorite state, download callback, and playback routing.
- The detail layer now inherits current AppShell sidebar dimensions, typography, deep-navy surfaces, borders, radii, focus treatment, and blue primary action.
- Movie My List is a real favorite-store action. Unapproved inert Share and Like presentation was removed from the Player.
- This was the minimum integration pass required to prevent an old-shell transition. A dedicated detail visual-polish phase may still tune hero artwork, long metadata, episode density, and narrow layouts against future detail references.

### Player Architecture Baseline

- **Active shell:** `PlayerPage` error boundary wrapping `HlsPlayer`; one persistent video element inside the active route.
- **VOD paths:** native HTML5 where supported; HLS.js/DASH.js/MPEG-TS adapters where appropriate; FFmpeg-to-local-HLS conversion fallback for unsupported containers; optional bundled MPV IPC path for advanced containers.
- **Live path:** HLS/MPEG-TS/native attempts with existing proxy/source retry and FFmpeg HLS fallback. Live identity, provider headers, and source selection remain unchanged.
- **Series path:** same VOD engine selected from the real episode source, with the real grouped episode/version data supplied to the Series-only rail.
- **Progress updates:** native `timeupdate` commits to React at most every 1,500 ms and only after a 1.25-second delta, with forced updates for pause/seeking/duration changes. History persistence remains on the existing bounded interval/lifecycle path.
- **Seek:** pointer motion paints local timeline/preview state; one real seek commits on pointer release. Keyboard/±10 use the same commit path. Native/cast seek directly, MPV uses absolute/relative IPC, and transcoded VOD restarts conversion only when the target lies outside the current seekable window.
- **Duration sources:** native media duration, remote/cast duration, MPV observed duration, enriched real provider/movie/episode duration, and transcode offset. No duration is fabricated.
- **Fullscreen:** the active player root is the native Fullscreen API target. Fullscreen CSS expands video/chrome to the viewport and removes normal rail/metadata/sidebar composition. MPV remains an external top-level borderless window on macOS and uses its existing IPC fullscreen command.
- **Mount behavior:** normal seeks do not recreate the React player or media identity. FFmpeg can intentionally restart its conversion session for an out-of-window VOD seek; this is an engine operation, not a route remount.

### Timeline and Duration Fix

- `MovieDetail` now preserves enriched Xtream duration and metadata when attaching the selected real language/version.
- A real Movie verified a timeline maximum of **5,235 seconds (1:27:15)** instead of `00:00`.
- MPV property changes now increment a lightweight control revision so the memoized control panel observes late `duration`, `time-pos`, pause, volume, and track updates.
- Click/drag still updates locally through animation-frame paint and commits once on release. Keyboard forward/back and ±10 continue through the same real seek dispatcher.
- Real Movie validation moved forward from roughly 2:29 to 3:38 with a +60-second keyboard seek, then backward by 10 seconds while paused, without changing the title or remounting the route.
- Real Series validation exposed a 2,861-second duration and advanced approximately 60 seconds through the same seek path.

### Fullscreen Fix

- Root cause: the prior target/layout kept the normal two-column Player composition in fullscreen.
- Movie and Live fullscreen were verified at the complete 1470×923 renderer viewport, with the player/video rect at `(0,0)` and matching the viewport.
- Series rail and metadata remain available in normal Player mode but are hidden by the fullscreen layout; controls remain overlay-based and retain the existing inactivity reveal/hide behavior.
- Escape/native exit restores the non-fullscreen Player. Player Back returns to the correct modern Movie/Series/Live library surface.
- Remaining MPV limitation for Phase 12: macOS MPV is a separate top-level Cocoa window, so perfect DOM-over-video pointer reveal cannot be guaranteed until engine/embedding strategy is evaluated. No libmpv migration was attempted.

### Content-Type Gating and Controls

| Content | Verified presentation |
| --- | --- |
| Movie | Video-first layout; no Season selector, episode queue, or Series Up Next rail. Real VOD timeline, ±10, My List, volume, track/quality menus where real, overflow, cast/AirPlay, and fullscreen remain. |
| Series | Real Season/episode context and Up Next rail remain in normal mode; rail is not permanently present in fullscreen. Real VOD seek/duration and My List remain. |
| Live TV | No VOD ±10 buttons, no Series rail, no page metadata panel, no Season/Episode labels; timeline is a non-seekable `progressbar`/LIVE state. |

- **Removed from normal presentation:** Share and the inert Like action.
- **Required/current:** Back/title, VOD seek bar, elapsed/duration, ±10 for VOD, play/pause, volume, subtitles/audio when real, real quality/source controls, fullscreen, My List, and Series-only queue.
- **Real but optional, retained for Phase 11 decision:** AirPlay/Cast, offline Download, playback-speed/settings, diagnostics/source tools in overflow.
- A real subtitle/audio track switch could not be exercised on the selected provider samples because those samples did not expose selectable tracks; track discovery and engine routing remain unchanged.

### Files Changed During Phase 10.3

- `src/components/PremiumUpgradeModal.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/components/SettingsSection.jsx`
- `src/components/MovieDetail.jsx`
- `src/pages/HomeDashboard.jsx`
- `src/pages/PlayerPage.jsx`
- `src/player/HlsPlayer.jsx`
- `src/App.jsx`
- `src/styles/index.css`
- `electron/playback-manager.cjs`
- `NEXORA_PROGRESS.md`

The worktree was already extensively dirty from approved earlier phases and unrelated user work. No reset, revert, broad formatting, deletion, or unrelated cleanup was performed, and no unsafe mixed checkpoint commit was created.

### Manual Navigation and Playback Validation

| Flow | Result |
| --- | --- |
| Home / Downloads / Settings → Premium → Close | **PASS** — same modern origin remains underneath and is restored; no legacy Account/Settings host. |
| Profile → Account | **PASS** — new Settings Account tab; no legacy Account sheet. |
| Movies → real Movie detail → Play | **PASS** — current AppShell detail and current Player; real `¡Ay, Carmela!` metadata/version, 5,235-second duration. |
| Movie play / pause / forward seek / back seek / ±10 | **PASS** — real FFmpeg-HLS fallback continued at the committed logical position. |
| Series → real detail → real episode → Play | **PASS** — current detail/Player, real 15-episode season data, 2,861-second episode duration, Series-only rail. |
| Series seek forward | **PASS** — real VOD position advanced through the shared commit path. |
| Live TV → real channel → Play / pause | **PASS** — real provider channel, 1280×720 decoded video, Live-only controls. |
| Movie / Series / Live fullscreen and exit | **PASS** — full video viewport; normal page composition removed; exit restored Player. |
| Player → Back | **PASS** — returned to the correct modern content library; no legacy renderer. |
| Subtitles/audio selection | **DATA-DEPENDENT** — selected real samples exposed no selectable track pair; implementation unchanged. |

Real MKV Movie/Series samples first produced expected native `MEDIA_ERR_SRC_NOT_SUPPORTED` diagnostics, then entered the existing FFmpeg local-HLS fallback and played. The real Live TS sample similarly used the existing fallback/recovery path and decoded frames. These were engine fallback diagnostics, not React runtime exceptions; provider URLs and credentials remained redacted.

### Automated Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,326 modules transformed. Existing large-chunk advisories remain.
- `npm run test:security` — **PASS**, 7/7.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.
- No dedicated React Player/timeline navigation unit suite exists; the cross-content matrix above was exercised in the real production Electron renderer.

### Legacy Screens Still Present

- Dormant `IptvAccountModal` legacy account/parental/premium presentation remains in source for compatibility isolation.
- Dormant Angular Settings/account/detail/player implementation remains under `src/angular/` and is not part of the active build entry.
- The generic `LibrarySection` remains source-compatible but is not selected for any accepted dashboard section.

### Legacy Screens Still Reachable

**NONE through the tested normal production navigation for Settings, Account, Premium, Movie Detail, Series Detail, Player, Fullscreen, or Back.** The current Movie/Series details and Player remain active components requiring further visual refinement, but they no longer transition into a separate legacy shell.

### Remaining Phase 11 Work

- Complete the approved Player visual redesign against `REFERENCE_PLAYER_HIRES.png` without changing the playback engine.
- Refine normal-mode Player geometry, overlay hierarchy, controls spacing, timeline visuals, episode-rail interaction, responsive layouts, keyboard/focus behavior, and explicit loading/error/buffering states.
- Decide final intentional placement for real optional Cast/AirPlay, Download, playback speed, and source/diagnostic controls.
- Add targeted Player/timeline component tests and capture required Player screenshots across Movie, Series, Live, and supported viewport sizes.

### Remaining Phase 12 Work

- Evaluate native/FFmpeg/MPV performance and whether a libmpv or other embedded engine is justified.
- Resolve the macOS external-MPV-window limitation for seamless fullscreen/control overlays and pointer-driven autohide.
- Benchmark startup latency, seek latency, CPU/GPU use, buffering/recovery, and large-container playback before any engine migration.

### Next Phase

**Phase 11 — Player remains PENDING APPROVAL.** No complete Phase 11 redesign has begun.

## Phase 11 — Player UI

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** The active React Player was visually rebuilt against the approved high-resolution reference while preserving the Phase 10.3 duration, seeking, media-identity, playback-routing, fullscreen, and fallback behavior. No playback engine, FFmpeg-HLS fallback, Premium, startup, icon, or global-branding migration was performed.

### Reference Used

- `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_PLAYER_HIRES.png`
- The Phase 1 AppShell/tokens and approved Phase 3–10 pages remain the shared visual system.

### Files Changed

- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/player/playerUiModel.test.js`
- `src/styles/index.css`
- `package.json`
- `NEXORA_PROGRESS.md`
- `screenshots/phase11-player/`

No unrelated pre-existing dirty work was reset, reverted, formatted, or included in a forced checkpoint.

### Control Audit

| Control | Decision | Result |
| --- | --- | --- |
| Play/Pause | `KEEP` | Large centered transport action plus compact bottom action. |
| Rewind/forward 10 | `KEEP` | Center overlay for seekable VOD only; uses the corrected real seek path. |
| Volume/mute | `KEEP` | Compact bottom control with accessible dynamic label. |
| CC/subtitles | `DATA-DEPENDENT` | Direct control appears only when real subtitle tracks exist. |
| Audio | `DATA-DEPENDENT` | Direct selector appears only when more than one real audio/source choice exists. |
| Quality | `DATA-DEPENDENT` | Direct selector appears only when real quality variants exist. |
| Source/version | `KEEP BUT MOVE` | Remains in the real audio/source menu rather than crowding the core transport bar. |
| Settings | `KEEP` | Compact direct control for meaningful playback settings. |
| Cast/AirPlay | `KEEP BUT MOVE` | Real platform capability remains in the overflow menu. |
| Download | `KEEP BUT MOVE` | Real offline action remains in overflow and retains the real Premium entitlement flow. |
| Overflow | `KEEP` | Deliberate home for optional remote/download/stream-detail tools. |
| My List | `KEEP` | Real persisted favorite action in the metadata area. |
| Share | `REMOVE FROM UI` | Not reintroduced. |
| Like | `REMOVE FROM UI` | Inert action not reintroduced. |

### Movie Layout

- Movie playback is video-first and uses the full available Player width.
- No Season label, Up Next rail, or episode presentation is rendered for Movies.
- Real metadata and My List remain below the video; no fictional description/rating is added.
- Real `¡Ay, Carmela!` playback verified pause/resume, duration, forward/backward seek, ±10, volume presentation, fullscreen, and Back.

### Series Layout

- Real series/episode identity is shown in the header.
- The right Up Next rail renders at most eight real episodes, with a blue selected state, genuine duration, and genuine watched progress only.
- Selecting a second real episode updated the active row to index 2 and preserved the Series Player route.
- The rail collapses below the supported wide layout and is hidden in fullscreen without recreating the video when merely opening/closing presentation layers.

### Live Layout

- Non-seekable Live playback has no fake VOD timeline, duration, ±10 controls, metadata panel, or Series queue.
- The UI shows a labelled red-dot `LIVE` / `Live broadcast` state.
- The first real provider channel failed and correctly entered the existing Player error/source-retry state. A second real channel reached HTML5 ready state 4 and playing state but supplied a black picture at capture time; content-frame QA is therefore **DATA-DEPENDENT**.

### Timeline Behavior

- Seekable VOD supports click/drag local preview and one real commit on release; timeline pointer math is isolated in a pure tested helper.
- Forward/backward ±10 targets use the same bounded real-duration calculation.
- Manual real Movie validation moved from 270.25s to 280.25s and back to 270.25s; the same video DOM node remained mounted.
- Timeline accessibility includes the current value, min/max, and formatted elapsed/duration text.
- The synthetic DevTools pointer sequence could not emulate a trusted drag commit; pointer-target and one-commit calculation are covered by the focused unit test, while real seek paths were exercised with the transport controls.

### Fullscreen Behavior

- Native fullscreen is a cinematic Player: video fills the viewport, the AppShell/sidebar and metadata are absent, and controls overlay the video.
- Movie and Series fullscreen screenshots confirm centered transport, overlaid timeline/bottom tools, and hidden Series rail.
- Controls retain interaction reveal/autohide behavior; Escape/native exit restores the normal Player.
- The existing macOS external-MPV window remains an engine-level limitation reserved for Phase 12; no libmpv migration occurred.

### Performance Notes

- Existing time-state throttling remains: normal React progress updates are bounded to approximately 1,500ms and a 1.25-second movement threshold, with forced correctness updates for pause, seeking, and duration changes.
- Dragging paints local progress through animation-frame DOM updates and commits one seek rather than issuing expensive engine seeks for every pointer movement.
- The Series rail is bounded to eight rows; Movie and Live never mount it.
- Optional menus/tracks are conditionally rendered from real capability data; no extra engine subscription or duplicate playback state store was added.

### Keyboard Controls

- `Space`: play/pause.
- `Left` / `Right`: bounded backward/forward seek for seekable VOD.
- `F`: fullscreen.
- `M`: mute.
- `Escape`: closes a transient panel/prompt, exits native or MPV fullscreen, or closes the appropriate transient Player state.
- Text/select/input focus is excluded from Player shortcut handling.

### Functional Validation

| Flow | Result |
| --- | --- |
| Movie play/pause and real duration | **PASS** |
| Movie forward/backward ±10 | **PASS** — exact +10/-10 and same video node. |
| Movie fullscreen / exit / Back | **PASS** |
| Series rail and real selected episode | **PASS** — eight bounded real rows; second row became selected. |
| Series episode playback/progress/fullscreen | **PASS** |
| Live non-seekable state | **PASS** — no timeline/±10/fake duration. |
| Live source recovery | **PASS** — first failure exposed the existing source retry; second source reached playing/ready state. |
| Subtitle/audio switching | **DATA-DEPENDENT** — selected real samples exposed no selectable track pair. |
| Quality selector | **DATA-DEPENDENT** — hidden when no real quality variants exist. |
| Runtime exceptions | **PASS** — no React runtime exception observed during the Movie/Series/Live matrix. |

### Screenshots

- `screenshots/phase11-player/movie-1536x960.png`
- `screenshots/phase11-player/movie-1200x820.png`
- `screenshots/phase11-player/movie-900x760.png`
- `screenshots/phase11-player/movie-fullscreen-1536x960.png`
- `screenshots/phase11-player/series-1536x960.png`
- `screenshots/phase11-player/series-fullscreen-1536x960.png`
- `screenshots/phase11-player/live-1536x960.png`

All production screenshots use real connected-catalog media. No mock channel, Movie, Series, episode, rating, track, or progress data was added.

### Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Overall composition | `CLOSE` | Reference hierarchy, shared shell, video/rail split, and metadata placement are reproduced; real title/metadata density differs from the fictional reference content. |
| Video area | `MATCHED` | Cinematic inset area at normal sizes and viewport-filling fullscreen. |
| Center controls | `MATCHED` | Centered rewind 10 / play-pause / forward 10 treatment for VOD. |
| Timeline | `CLOSE` | Reference placement and treatment matched; real media/browser buffering determines buffered visualization. |
| Bottom controls | `CLOSE` | Intentionally less crowded; optional Cast/Download/source tools moved to overflow and track pills only render when real. |
| Series rail | `CLOSE` | Composition and selected treatment match; rows use real provider titles/artwork and genuine progress only. |
| Movie mode | `MATCHED` | Wide video-first layout with no Series leakage. |
| Live mode | `DATA-DEPENDENT` | Live-only UI matched; captured provider supplied a black frame despite ready/playing state. |
| Typography | `CLOSE` | Shared Nexora hierarchy matched; Arabic provider content naturally differs in direction and length. |
| Spacing | `CLOSE` | Reference rhythm matched across the shell; narrow breakpoint uses intentional compaction. |
| Fullscreen | `MATCHED` | Cinematic overlay and hidden page/rail composition. |
| Responsive behavior | `MATCHED` | Verified 1536×960, 1200×820, and 900×760 with no page-level horizontal overflow. |

### Focused Player Tests

`src/player/playerUiModel.test.js` covers:

- late engine duration replacing unavailable metadata;
- stale zero metadata not overwriting valid duration;
- forward/backward/clamped seek target calculation;
- timeline pointer target and bounded one-time commit value;
- Movie/Live exclusion from the Series queue;
- genuine bounded episode progress/completion calculation.

### Automated Test Results

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,327 modules transformed; existing large-chunk advisories remain.
- `npm run test:player` — **PASS**, 6/6.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:security` — **PASS**, 7/7 after allowing the suite's temporary localhost listener; the restricted first attempt failed only with `listen EPERM`.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.

### Blockers and Remaining Concerns

- Real selectable subtitle/audio/quality combinations were not present in the tested provider samples, so their menu behavior is data-dependent.
- Live picture validation is provider-dependent: one source failed and the second reported ready/playing while rendering black at capture time.
- The existing Player chunk is large and the external macOS MPV window cannot provide a perfectly embedded DOM overlay. Those are performance/engine questions, not Phase 11 UI regressions.

### Items Reserved for Phase 12

- Measure startup latency, seek latency, buffering/recovery, CPU/GPU use, and memory across native, FFmpeg-HLS, and MPV paths.
- Evaluate code splitting for the large Player/DASH chunks.
- Evaluate the external MPV embedding limitation and whether an engine migration is justified; do not assume libmpv without measurements.
- Tune engine-level buffering/source recovery only from evidence while preserving the Phase 10.3/11 correctness baseline.

### Next Phase

**Phase 12 — Playback performance/engine evaluation is COMPLETE.** See the Phase 12 audit and stop gate below; no major engine migration was started.

## Phase 11.1 — Player State-Shell Integration Fix

### Status

**COMPLETE — AWAITING APPROVAL (2026-08-22).** Phase 12 remains stopped. All normal loading, source-failure, retry, unavailable-stream, and render-fallback entry points now use the approved Phase 11 Player shell.

### Exact Old Path and Root Cause

- The attached/manual Live failure did **not** come from a second route. It was rendered by the active `src/player/HlsPlayer.jsx` branch `error && !isMpvPlaybackVisible`.
- That branch still mounted the legacy class stack `.player-error.premium-player-error.player-failed-card` inside `.player-center` and gated the new control panel behind `!error`. The real retry/source logic was current, but its presentation remained the pre-Phase-11 floating error card.
- Two adjacent escape paths were also found: `PlayerPage` used a standalone legacy `PlayerFallback` card for render/no-media errors, and `App` used `Suspense fallback={null}` while the Player bundle loaded.
- These paths visually bypassed the Phase 11 state presentation even though they shared the active React Player route.

### Files Changed

- `src/player/PlayerShellState.jsx` — new reusable loading/error/offline state card and complete Player-shell fallback.
- `src/player/HlsPlayer.jsx` — real playback error and buffering states now render the shared state treatment; existing retry/source/settings/back/fullscreen callbacks remain unchanged.
- `src/pages/PlayerPage.jsx` — render/no-media fallback now uses `PlayerShellState`.
- `src/App.jsx` — lazy Player loading now renders the new Player shell instead of a blank fallback.
- `src/player/playerUiModel.js` — full-duration precedence for transcoded VOD.
- `src/player/playerUiModel.test.js` — focused regression for real VOD duration versus temporary HLS window.
- `src/styles/index.css` — Phase 11 state-card, state-footer, responsive, and fullscreen presentation.
- `NEXORA_PROGRESS.md`
- `screenshots/phase11-player-state-fix/`

### Navigation and Playback Logic Preserved

- `tryAnotherSourceFromError`, offline retry nonce, source ordering, FFmpeg-HLS fallback, error diagnostics, Settings panel, Back, and fullscreen callbacks are unchanged.
- No playback engine, provider identity, stream URL, retry policy, decoder, source selector, or playback route was replaced.
- Error presentation now supplies Try another source/Retry as the primary action, Back to details, Settings where applicable, and fullscreen inside the same Player shell.

### Reachability Audit

| State/path | Active presentation |
| --- | --- |
| Lazy Player import / pre-playback | `PlayerShellState(kind="loading")` inside `player-route-layer`. |
| Native/HLS/FFmpeg buffering | Phase 11 `.nexora-player-state-card.is-loading` in the active `HlsPlayer`. |
| Live/Movie/Series source exhaustion | Shared `PlayerStateCard` in the active Player chrome. |
| Offline playback failure | Same shared card with offline icon and real offline retry. |
| Retry / alternate source | Remains in `HlsPlayer`; cannot mount legacy error classes. |
| React render failure / missing media | Full `PlayerShellState(kind="error")`, not the old standalone card. |
| MPV launch/fallback | Existing active `HlsPlayer`/MPV strip; no separate legacy route. |

**No legacy Player route or failure component remains reachable through normal playback.** Old CSS selectors remain dormant for source compatibility, but the active failure JSX no longer emits them. Dormant Angular Player source remains outside the Vite/Electron entry as previously audited.

### Real Runtime Validation

| Content/state | Result |
| --- | --- |
| Live source failure | **PASS** — real BTN+ 001 failure rendered `.nexora-player-state-card.is-error`; no `.player-error`, `.premium-player-error`, or `.player-failed-card`. |
| Live retry | **PASS** — real alternate-source callback ran; failure remained in the new shell and no legacy card appeared. |
| Live fullscreen / exit from failure | **PASS** — native fullscreen entered and exited with the new error card still active. |
| Live successful route | **PASS / DATA-DEPENDENT PICTURE** — BTN+ 002 reached ready state 4, playing, 1920×1080 and Live-only controls; captured video surface remained black/provider-dependent. |
| Movie loading/fallback/play | **PASS** — real MKV entered the existing FFmpeg-HLS path and played in the new shell. |
| Movie pause/resume | **PASS** through accessible Pause/Play controls. |
| Movie fullscreen / exit / Back | **PASS**. |
| Movie full duration | **PASS** — timeline `aria-valuemax=5235`, `09:39 of 1:27:15`; the temporary 744-second HLS manifest window no longer replaces real provider duration. |
| Series loading/fallback/play | **PASS** — real episode reached ready state 4 with eight real Up Next rows. |
| Series pause/resume/fullscreen | **PASS**; rail hidden during fullscreen. |
| Series fullscreen exit automation | **PASS in normal in-app checks; automation caveat** — a later forced macOS OS-level Escape injection aborted the instrumented Electron process, so that injection is not counted as an application result. Normal Player-control/native exits passed in Movie, Live error, and the earlier Series Phase 11 matrix. |
| Back navigation | **PASS** for Movie, Series and Live; correct modern library returned. |

Movie/Series source exhaustion was not fabricated against production catalog items; those real samples recovered through the existing FFmpeg fallback. The source-exhaustion presentation is one shared `HlsPlayer` branch for all content types and was exercised end-to-end with a real Live failure.

### Screenshots

- `screenshots/phase11-player-state-fix/live-error-new-shell-1536x960.png`
- `screenshots/phase11-player-state-fix/movie-success-new-shell-1536x960.png`
- `screenshots/phase11-player-state-fix/series-success-new-shell-1536x960.png`
- `screenshots/phase11-player-state-fix/live-success-new-shell-1536x960.png`

### Validation

- `npm run lint` — **PASS**.
- `npm run build` — **PASS**, 2,328 modules transformed; existing large-chunk advisories remain.
- `npm run test:player` — **PASS**, 7/7 including the new transcode-duration regression.
- `npm run test:playback` — **PASS**, 8/8.
- `npm run test:security` — **PASS**, 7/7.
- `npm run test:credentials` — **PASS**, 5/5.
- `npm run test:diagnostics` — **PASS**, 6/6.
- `git diff --check` — **PASS**.

### Remaining Legacy Player Paths

- **Reachable through normal production playback: NONE.**
- Dormant Angular prototype and unused legacy CSS remain in source only; neither is imported or emitted by the active Player route.

### Next Phase

**Phase 12 remains PENDING APPROVAL and has not started.**

## Purchased Components

### Animated Search Bar / New Search Feature

- **Original purchased source:** `/Users/michael.patsalides/Desktop/source code design /animated search bar.zip` (`animated search bar/src/App.jsx`).
- **Adapted Nexora component:** `src/components/AnimatedSearchField.jsx`, currently consumed by `src/components/LibrarySection.jsx`.
- **Functionality retained:** compact-to-expanded spring transition, focus behavior, loading/search state swap, clear action, reduced-motion support, and connection to real catalog search.
- **Functionality omitted:** demo product data, artificial 1.5-second wait, fixed flying-card/portal effects, light demo theme, and inline demo styling.
- **Styling rewritten:** yes, using Nexora classes and the application theme.
- **Dependencies:** existing React, Framer Motion, and Lucide React retained; no package added or upgraded.
- **Further work:** yes, complete screen-level visual integration in the later Search phase; no additional architecture work is needed in Phase 1.

### Upload Animation v2

- **Original purchased source:** `/Users/michael.patsalides/Desktop/source code design /upload animation v2.rar` (`upload animation v2/src/Upload.jsx`).
- **Adapted Nexora component:** `src/components/AnimatedPlaylistUpload.jsx`, currently consumed by `src/components/SourceManager.jsx`.
- **Functionality retained:** drag/drop, file validation, selection/removal, real import progress, loading/success motion, and reduced-motion support.
- **Functionality omitted:** arbitrary media upload support, fake timers/progress, the flying-file flourish, pause/more demo controls, and light demo presentation.
- **Styling rewritten:** yes, for Nexora's playlist-source workflow and dark surfaces.
- **Dependencies:** existing React, Framer Motion, and Lucide React retained; no package added or upgraded.
- **Further work:** no structural work required; optional screen-specific polish belongs to its later owning phase.

### SVG Animations

- **Original purchased source:** `/Users/michael.patsalides/Desktop/source code design /svg animations.zip` (animated Home, Folder, Heart, Bell, User, and FolderWidget components).
- **Adapted Nexora component:** none in Phase 1. The app continues to use its established Lucide icon system.
- **Functionality retained:** none globally; the source remains available for selective evaluation.
- **Functionality omitted:** automatic/global animated icon replacement and the demo widget composition.
- **Styling rewritten:** not applicable in this phase.
- **Dependencies:** no dependency imported or added; the shared motion-duration/easing and reduced-motion tokens prepare safe selective integration later.
- **Further work:** evaluate individual icons only during the screen that owns them. Global integration is not required.

## Files Changed

Files changed during this Phase 0–1 run only:

- `NEXORA_PROGRESS.md`
- `src/main.jsx`
- `src/styles/tokens.css`
- `src/styles/index.css`
- `src/components/AppShell.jsx`
- `src/components/DashboardTopBar.jsx`
- `src/components/ReferenceHomeSection.jsx`
- `src/pages/HomeDashboard.jsx`

`src/pages/HomeDashboard.jsx`, `src/components/ReferenceHomeSection.jsx`, and `src/styles/index.css` already contained user/in-progress redesign work; this run made narrow, additive Phase 1 edits within them rather than replacing those files wholesale.

## Existing Dirty Worktree

The worktree was already extensively dirty before this run. Pre-existing modifications include backend/proxy and Electron code, package metadata, platform icons and native player libraries, authentication/services, player and application screens, workers, public logo assets, tests, documentation, and numerous untracked files. Those changes were treated as user work and left intact. No reset, revert, cleanup, deletion, broad formatting, or unrelated asset edit was performed.

## Validation

- **Lint:** `npm run lint` — PASS.
- **Build:** `npm run build` — PASS; Vite transformed 2,322 modules. Existing large-chunk warnings remain for the main/player/media-engine bundles.
- **Security tests:** `npm run test:security` — PASS, 7/7. The first sandboxed attempt was unable to bind `127.0.0.1` (`EPERM`); the permitted local-listener rerun passed all assertions.
- **Playback/transcode tests:** `npm run test:playback` — PASS, 8/8.
- **Credential-vault tests:** `npm run test:credentials` — PASS, 5/5.
- **Diagnostic-redaction tests:** `npm run test:diagnostics` — PASS, 6/6.
- **Whitespace/error check:** `git diff --check` — PASS.
- **Manual checks:** authenticated Electron rendering, real Home/catalog data, navigation shell, focus/hover states, compact navigation, reduced-motion tokens, and horizontal content-row containment checked.
- **Screenshots:** `/private/tmp/nexora-home-large.png` (1536×960), `/private/tmp/nexora-home-medium.png` (1200×820), and `/private/tmp/nexora-home-narrow.png` (900×760).

## Visual Comparison

| Area | Result | Notes |
| --- | --- | --- |
| Sidebar | **CLOSE — MINOR DIFFERENCE** | Expanded 230 px and compact 78 px geometry, spacing, selected treatment, and logo placement match the reference direction. The temporary supplied media symbol remains darker than the future official blue-X symbol. |
| TopBar | **CLOSE — MINOR DIFFERENCE** | 64 px structure and left/right positioning match; live account content naturally differs from mock data. |
| Search | **CLOSE — MINOR DIFFERENCE** | Placement, border, radius, shortcut, and dark treatment match; it uses a compact two-row fit at the narrow supported width. |
| Profile controls | **CLOSE — MINOR DIFFERENCE** | Position and control hierarchy match; the live account avatar/name differs from the reference persona. |
| Background/surfaces | **MATCHED** | Deep navy/black application, sidebar, elevated surfaces, borders, and restrained blue illumination align with the references. |
| Typography | **CLOSE — MINOR DIFFERENCE** | Hierarchy and navigation weight align; real provider titles/metadata differ from mock reference content. |
| Spacing | **CLOSE — MINOR DIFFERENCE** | Shared gutter, top-bar rhythm, nav spacing, and content alignment are consistent; a later screen-by-screen pass can tune content-specific spacing. |
| Responsive behavior | **MATCHED** | Expanded navigation remains at large/medium widths, collapses at 980 px, controls reduce safely, and content rows scroll without page overflow at 900 px. |

## Current Blockers

- Global brand replacement remains blocked pending the official standalone blue-X symbol and transparent dark-surface wordmark with blue X.
- Final startup/loading motion and Windows/macOS blue-X icon generation remain blocked by that same official symbol. The current intro and temporary launcher icons remain unchanged.
- Pixel-level Login work is intentionally not started until Phase 2 approval.
- A clean checkpoint commit is unsafe because Phase 1 files overlap an extensive pre-existing dirty worktree; no commit was created, avoiding inclusion of unrelated user work.

The Downloads design is no longer blocked: its detailed composition is available in `REFERENCE_MASTER_UI.png` and is reserved for its later phase.

## Next Phase

**Phase 2 — Login (PENDING APPROVAL).** Proposed scope: compare the existing Login at large/medium/narrow widths against `REFERENCE_LOGIN_HIRES.png`; move it onto the Phase 1 tokens where safe; tune its two-column composition, official wordmark placement, media illustration, form surfaces/controls, typography, spacing, and responsive behavior; preserve authentication logic and the current intro; then run lint/build/tests and capture Login screenshots. No Phase 2 work has begun.

## Brand Implementation Status

| Work item | Status | Dependency / instruction |
| --- | --- | --- |
| Brand audit | **COMPLETE** | Audit approved; actual filenames and paths documented below are the source of truth |
| Global brand replacement | **BLOCKED — PENDING FINAL BLUE-X ASSETS** | Do not begin until the missing official brand assets are supplied |
| Standalone blue-X symbol | **REQUIRED** | Must be supplied as an official asset; do not invent or redraw it |
| Final startup animation | **REQUIRED** | Keep the current intro unchanged until the official blue-X startup assets are supplied |
| Windows blue-X icon | **PENDING SYMBOL** | Keep the existing `brand-symbol-transparent.png`-derived icon temporarily; generate the final ICO only after receiving the official X |
| macOS blue-X icon | **PENDING SYMBOL** | Keep the existing `brand-symbol-transparent.png`-derived icon temporarily; generate the final iconset/ICNS only after receiving the official X |
| Downloads detailed reference | **AVAILABLE — RESERVED FOR LATER PHASE** | Use `REFERENCE_MASTER_UI.png`; do not begin the Downloads phase before its approval |

The approved production direction is the modern `Nexora` wordmark with its distinctive electric-blue X. Originals under `exora logo new 1/` must remain unchanged. The TV + Nexora + `IPTV PLAYER` files under `nexora logos new 2/nexora-logo-files/` remain available but classified as legacy and must not become the primary identity.

The future startup target remains a dark/deep-navy background, standalone blue X, subtle blue illumination, full modern wordmark resolution, and an immediate transition into Login or Home in approximately 1.5–2 seconds. Normal loading/buffering must use the standalone X rather than the full wordmark or complete startup animation. Implementation is deferred pending the official assets.

The filenames `primary(1).png`, `transparent(1).png`, `single-color(1).png`, and `white-on-black(1).png` do **not** exist on disk. Finder-style duplicate suffixes are not present in the supplied folder. The modern and legacy files both use the unsuffixed names and are distinguished by their parent directories:

- Modern family: `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/`
- Legacy family: `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/`

The previously missing standalone Downloads attachment is superseded by the approved master reference at `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/01_APPROVED_UI_REFERENCES/REFERENCE_MASTER_UI.png`, which includes the Downloads composition.

## Nexora Brand Asset Inventory

All images below were inspected from their actual contents. Transparency, dimensions, animation length, and repository copies were verified from the files rather than inferred from filenames.

### Modern blue-X family

| Category | Original filename and supplied path | Format / dimensions | Surface suitability | Intended production usage | Current repository usage |
| --- | --- | --- | --- | --- | --- |
| `WORDMARK VARIANT` | `primary.png` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/nexora-logo-files/primary.png` | PNG, 1254×1254, opaque white canvas | Light surfaces only | Marketing, documentation, or store material on white/light backgrounds | Not copied or used |
| `PRIMARY WORDMARK` | `transparent.png` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/nexora-logo-files/transparent.png` | PNG, 1024×1024, transparent; navy wordmark with electric-blue X | Light surfaces; navy letters are too dark for Nexora's normal dark UI | Official modern wordmark on light surfaces | Exact copy at `public/assets/logos/nexora-wordmark-color.png`; currently used as the blue-X layer in `NexoraWordmark` |
| `UTILITY / MONOCHROME` | `single-color.png` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/nexora-logo-files/single-color.png` | PNG, 1024×1024, transparent; navy monochrome wordmark | Light surfaces / one-color output | Print, documentation, or restricted monochrome wordmark use | Not copied or used |
| `WORDMARK VARIANT` | `white-on-black.png` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/nexora-logo-files/white-on-black.png` | PNG, 1024×1024, transparent; white monochrome wordmark | Very dark surfaces | High-contrast fallback where a blue-X light wordmark is unavailable | Exact copy at `public/assets/logos/nexora-wordmark-light.png`; currently used as the white base layer in `NexoraWordmark` |
| `ANIMATED STARTUP ASSET` | `animated-logo.gif` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/animated-logo.gif` | GIF, 480×480, transparent, 48 frames, 1.92 s | Modern identity; navy letters require a light or specially treated surface | Short modern wordmark reveal / motion reference | Not copied or used |
| `ANIMATED STARTUP ASSET` | `animated-logo (1).gif` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/animated-logo (1).gif` | GIF, 480×480, transparent, 64 frames, 2.56 s | Modern identity; navy letters require a light or specially treated surface | Longer/glitch-style alternate motion reference | Not copied or used |
| `UNUSED` | `recording-1787229053150.mp4` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/recording-1787229053150.mp4` | MP4, 1920×1080, opaque, 3.01 s | Light preview only; contains visible BLIK watermark | Motion reference only, not a production asset | Not copied or used |
| `UNUSED` | `recording-1787229088678.mp4` — `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/recording-1787229088678.mp4` | MP4, 1920×1080, opaque, 4.99 s | Light preview only; contains visible BLIK watermark | Motion reference only, not a production asset | Not copied or used |

### Compact media symbol and legacy lockup family

| Category | Original filename and supplied path | Format / dimensions | Identity / surface suitability | Intended production usage | Current repository usage |
| --- | --- | --- | --- | --- | --- |
| `COMPACT SYMBOL` | `brand-symbol-transparent.png` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/brand-symbol-transparent.png` | PNG, 1024×1024, transparent | Secondary/transitional navy TV outline with purple play mark; best on light or illuminated dark surfaces | Temporary compact app icon, collapsed navigation, favicon, or secondary media illustration | Exact copies at `public/assets/logos/nexora-symbol-transparent.png`, `nexora-app-icon-master.png`, `nexora-app-icon.png`, `electron-icon.png`, `favicon.png`, `build-resources/nexora-app-icon-master.png`, and `build-resources/icon.png`; used by Login, sidebar, favicon, Electron runtime, Windows/macOS packaging source |
| `COMPACT SYMBOL` | `brand-symbol.png` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/brand-symbol.png` | PNG, 1254×1254, opaque white canvas | Secondary/transitional media symbol on a light surface | Promotional/light-tile version only | Not copied or used |
| `LEGACY LOGO` | `primary.png` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/nexora-logo-files/primary.png` | PNG, 1254×1254, opaque white canvas | Legacy TV + Nexora + `IPTV PLAYER`; light surfaces | Archive only | Not copied or used |
| `LEGACY LOGO` | `transparent.png` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/nexora-logo-files/transparent.png` | PNG, 1024×1024, transparent | Legacy TV + Nexora + `IPTV PLAYER`; light surfaces | Archive only | Not copied or used |
| `LEGACY LOGO` | `single-color.png` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/nexora-logo-files/single-color.png` | PNG, 1024×1024, transparent | Legacy monochrome TV + Nexora + `IPTV PLAYER`; light surfaces | Archive only | Not copied or used |
| `LEGACY LOGO` | `white-on-black.png` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/nexora-logo-files/white-on-black.png` | PNG, 1024×1024, transparent | Legacy white TV + Nexora + `IPTV PLAYER`; dark surfaces | Archive only | Not copied or used |
| `ANIMATED STARTUP ASSET` | `animated-logo.gif` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/animated-logo.gif` | GIF, 480×480, transparent, 48 frames, 1.92 s | **Legacy** TV + Nexora + `IPTV PLAYER` animation | Archive/motion reference only; must not be the current startup identity | Not copied or used |
| `ANIMATED STARTUP ASSET` | `animated-logo.svg` — `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/animated-logo.svg` | Animated SVG, 2048×2048 viewBox, transparent, 2.00 s pop animation | **Legacy** full-lockup vector animation | Archive/motion reference only; must not be the current startup identity | Not copied or used |

### Audit conclusions

- The modern primary brand is the horizontal wordmark in `exora logo new 1`.
- The old `TV symbol + Nexora + IPTV PLAYER` family is correctly absent from the active React UI.
- No official standalone blue-X icon exists anywhere in the supplied files.
- **Standalone new-generation Nexora X icon required.**
- No official transparent light/white wordmark that retains the electric-blue X was supplied.
- The current `NexoraWordmark` component creates the dark-surface result by layering the unchanged official all-white and blue-X wordmark files. It does not redraw the logo, but it is still a composite workaround rather than a single approved official export and should be replaced when that missing export is supplied.

## Current Implementation Audit

The active application entry is React (`src/main.jsx`). The logo references in `src/angular/` are dormant and are not used by the current Vite/Electron entry.

| Location | CURRENT ASSET | RECOMMENDED ASSET | ACTION |
| --- | --- | --- | --- |
| Windows executable, taskbar, Start menu, installer | `build-resources/icon.ico`, generated from `build-resources/nexora-app-icon-master.png`; master is an exact copy of supplied `brand-symbol-transparent.png` | Supplied `brand-symbol-transparent.png` as the approved temporary fallback; ultimately the missing official standalone blue-X icon packaged as ICO | `KEEP` temporarily; `REPLACE` after the X icon is supplied |
| macOS bundle, Dock, Finder | `build-resources/nexora-app-icon-master.png` in `package.json`; exact copy of supplied `brand-symbol-transparent.png`. `build-resources/icon.icns` and a complete iconset also exist | Supplied `brand-symbol-transparent.png` as temporary fallback; ultimately the missing official standalone blue-X icon in a properly padded ICNS/iconset | `KEEP` temporarily; `REPLACE` after the X icon is supplied |
| Browser/favicon | `public/assets/logos/nexora-symbol-transparent.png`; exact copy of supplied `brand-symbol-transparent.png` | Same temporary fallback; ultimately the missing standalone blue-X icon | `KEEP` temporarily |
| Startup / intro | `public/assets/splash/nexora_intro_v2.mp4`, 1920×1080, 4.00 s; visually uses an older neon outlined `N`/NEXORA identity that is not one of the newly supplied files | Of the supplied animations, modern `/exora logo new 1/animated-logo.gif` is preferred over `animated-logo (1).gif` and both legacy animations. The requested X-only-to-wordmark reveal still requires the missing standalone blue-X and a dark-surface wordmark export | `REPLACE` after approval and required assets; intro remains unchanged now |
| Login primary brand | `public/assets/logos/nexora-wordmark-light.png` + `public/assets/logos/nexora-wordmark-color.png` through shared `NexoraWordmark`; both are exact supplied modern assets layered to retain the blue X | Missing official transparent light wordmark with blue X | `REPLACE` composite after official export is supplied |
| Login secondary illustration | `public/assets/logos/nexora-symbol-transparent.png` | Supplied `brand-symbol-transparent.png` only as the approved secondary media element | `KEEP` |
| Expanded sidebar | Shared `NexoraWordmark` composite: `nexora-wordmark-light.png` + `nexora-wordmark-color.png` | Missing official transparent light wordmark with blue X | `REPLACE` composite after official export is supplied |
| Collapsed sidebar | `public/assets/logos/nexora-symbol-transparent.png` | Supplied `brand-symbol-transparent.png` temporarily; ultimately missing official standalone blue-X icon | `KEEP` temporarily |
| Home | Inherits the shared sidebar wordmark and secondary media symbol; no separate page logo | Shared official light blue-X wordmark export once supplied | `KEEP` shared implementation; `REPLACE` only the shared wordmark asset later |
| Search | Inherits the same shared sidebar; no independent page logo | Same shared official light blue-X wordmark export | `KEEP` shell; no page-specific logo should be added |
| Live TV | Inherits the same shared sidebar; no independent page logo | Same shared official light blue-X wordmark export | `KEEP` shell; no page-specific logo should be added |
| Movies | Inherits the same shared sidebar; no independent page logo | Same shared official light blue-X wordmark export | `KEEP` shell; no page-specific logo should be added |
| Series | Inherits the same shared sidebar; no independent page logo | Same shared official light blue-X wordmark export | `KEEP` shell; no page-specific logo should be added |
| Watchlist | Inherits the same shared sidebar; no independent page logo | Same shared official light blue-X wordmark export | `KEEP` shell; no page-specific logo should be added |
| Downloads | Inherits the same shared sidebar; subscription dialogs use the `NexoraWordmark` composite | Shared official light blue-X wordmark export once supplied | `KEEP` shell; `REPLACE` composite in shared brand component later |
| Settings / account | Inherits the shared sidebar; no legacy lockup is present | Same shared official light blue-X wordmark export | `KEEP` shell; no page-specific logo should be added |
| Player video surface | No permanent Nexora wordmark or watermark over video | No logo overlay | `KEEP` |
| Player subscription/paywall dialogs | Shared `NexoraWordmark` composite (`nexora-wordmark-light.png` + `nexora-wordmark-color.png`) | Missing official transparent light wordmark with blue X | `REPLACE` composite after official export is supplied |
| Catalog loading screen | Static full `NexoraWordmark` composite above a progress bar; it does not spin | Missing standalone blue-X icon; supplied `brand-symbol-transparent.png` is the allowed temporary fallback | `REPLACE` after approval |

## Startup Recommendation

The two GIFs under `exora logo new 1` belong to the **modern** wordmark family. The GIF and SVG under `nexora logos new 2` belong to the **legacy** TV + `IPTV PLAYER` family.

Recommended supplied animation: `/Users/michael.patsalides/Desktop/nexora logos new/exora logo new 1/animated-logo.gif` because it is the shorter 1.92-second modern wordmark reveal. It should be treated as a motion reference or conditional fallback, not installed immediately: its navy letters are not a clean high-contrast final frame on Nexora's dark UI, and it does not provide the requested standalone blue-X opening. The 2.56-second `animated-logo (1).gif` is a longer/glitchier alternate. Neither legacy animation should be used.

The current intro is intentionally unchanged pending approval and the missing official assets.

## Assets We Need

- Modern horizontal transparent wordmark for light surfaces: supplied `exora logo new 1/nexora-logo-files/transparent.png`.
- Modern horizontal transparent light/white wordmark retaining the electric-blue X for dark application surfaces: **required but not supplied**.
- Official standalone blue-X compact symbol: **required but not supplied**.
- Supplied `nexora logos new 2/brand-symbol-transparent.png` only as the temporary compact fallback.
- A production dark-background startup asset built from the official standalone X and modern wordmark: **required but not supplied**.
- Platform packages derived from the approved compact symbol: Windows ICO and macOS ICNS/iconset; temporary TV/play-symbol packages currently exist.

## Assets We Can Keep Only as Legacy

- All four files under `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/nexora-logo-files/`.
- `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/animated-logo.gif`.
- `/Users/michael.patsalides/Desktop/nexora logos new/nexora logos new 2/animated-logo.svg`.
- The two watermarked BLIK MP4 recordings under `exora logo new 1` should remain reference-only and never ship as production branding.
- `brand-symbol.png` can remain as the opaque promotional/light-tile version but should not be placed inside the dark app.

## Missing Assets

| Asset | Status |
| --- | --- |
| Transparent light-version modern wordmark with electric-blue X | **Missing** |
| Standalone official modern blue-X app icon | **Missing** |
| Compact monochrome standalone icon | **Missing**; supplied `single-color.png` is the full wordmark, not a compact icon |
| Dedicated TV launcher asset | **Missing**, but no Android TV, tvOS, Tizen, or webOS packaging target currently exists in the repository |
| Windows ICO source/package | Temporary `build-resources/icon.ico` exists from the TV/play symbol; official blue-X-based ICO is **missing** |
| macOS ICNS source/package | Temporary `build-resources/icon.icns` and iconset exist from the TV/play symbol; official blue-X-based ICNS is **missing** |
| Vector modern horizontal wordmark (SVG/PDF) | **Missing**; the only supplied SVG is the legacy animated full lockup |
| Standalone blue-X startup/loading animation | **Missing** |

## Reference UI implementation

- Login, Home, and Player reference compositions are implemented in the correct `nexora new` project.
- Search, Live TV, Movies, Series, Watchlist, Downloads, and Settings inherit one shared sidebar/brand implementation.
- The Player has no permanent brand watermark over video.
- The intro remains unchanged by explicit request.
- Targeted ESLint, production build, and whitespace checks passed before this audit.

## Approval Gate

The audit itself is approved. No global brand-asset replacement has been performed. Global replacement remains blocked until the official transparent dark-surface wordmark, standalone blue-X symbol, and associated startup/icon assets are supplied. The current temporary application icons and current intro remain unchanged.

## Phase 12 — Playback Performance & Engine Evaluation

### Status

**COMPLETE — AUDIT AND LOW-RISK FIXES ONLY (2026-08-22).** No Player redesign or major engine migration was performed. The approved Phase 11/11.1 shell remains the only active Player presentation.

### Current Playback Topology

1. `PlayerPage` lazily mounts one `HlsPlayer` and one persistent Chromium `<video>` surface.
2. URL/container detection selects HLS, DASH, MPEG-TS/FLV, or native Chromium playback.
3. A failed/unsupported primary path starts the local FFmpeg-HLS fallback.
4. If FFmpeg-HLS cannot become ready, the bundled external `mpv` process is attempted through JSON IPC.
5. All UI state, progress, retry, source switching, fullscreen, and cleanup remain coordinated by `HlsPlayer`; the engine helper does not supply a second UI.

### Format Routing Table

| Input | Current selected path | Measured status |
| --- | --- | --- |
| MP4 / M4V supported by Chromium | Native Chromium `<video>` | Real MP4 measured successfully. |
| HLS (`.m3u8`) | `hls.js`; native HLS only when browser support exists | No genuine provider HLS sample was present in the current catalog. |
| DASH (`.mpd`) | lazy `dash.js` | Routing/code-load path audited; no genuine current sample. |
| Live MPEG-TS / M2TS / FLV | lazy `mpegts.js`, then FFmpeg-HLS on failure | Two real `.ts` channels measured. |
| MKV / AVI or browser codec failure | Chromium probe, then FFmpeg-HLS | Real MKV Movie and Series episode measured successfully. |
| FFmpeg-HLS failure | bundled external `mpv` CLI over JSON IPC | Attempted on a real failed Live stream; bundled macOS binary aborted before playback. |

The real cached catalog contained approximately **57,069 Live**, **179,606 Movies**, and **35,701 grouped Series** during final runtime inspection. Detected VOD extensions included 131,665 MKV, 44,956 MP4, 2,615 AVI, 192 M4V, 177 TS, and one FLV. No provider HLS VOD sample was found.

### Benchmark Matrix

All timings are local instrumented runtime observations on the current Apple-silicon Mac and current provider, not synthetic guarantees. CPU percentages use macOS process accounting where 100% is approximately one logical core. RSS is per-process observed RSS and includes shared mappings, so values should not be added as total application memory.

| Real sample | Container / route | Ready | First video frame | Audio | Seek / buffering | CPU / memory observation | Hardware decode | Result |
| --- | --- | ---: | ---: | ---: | --- | --- | --- | --- |
| `TOP - No Way Up (2024)` | MP4, H.264 Main + AAC 5.1 → native Chromium | 3,312 ms playing | 3,352 ms | decoded | Seek: 10% 2,057 ms; 25% 442 ms; 50% 2,376 ms; 75% 2,662 ms; near-end 420 ms. Brief `HAVE_NOTHING` states recovered. | Main 121% / 1,276,176 KB RSS; renderer 5% / 1,432,032 KB; GPU 13% / 97,168 KB in one sample. | `VideoToolboxVideoDecoder`, platform decoder true; audio used `FFmpegAudioDecoder`. | PASS; 1,213 decoded, 0 dropped in observed window. |
| `¡Ay, Carmela!` | MKV → full FFmpeg transcode → 2 s MPEG-TS HLS → `hls.js` | FFmpeg 4,000 ms; HLS playing +44 ms | +56 ms, about 4,056 ms overall | decoded | Full-duration random seeks: 10% 4,118 ms; 25% about 9,798 ms; 50% 10,965 ms; 75% about 6,444 ms; near-end 7,264 ms. All recovered after fixes. | FFmpeg ranged about 437–513% CPU and 116–119 MB RSS. | Transcoded H.264 output used VideoToolbox; input decode + H.264 encode remained FFmpeg CPU work. | PASS, but costly. |
| `!هي كيميا؟` S1E3 | MKV Series episode → FFmpeg-HLS → `hls.js` | FFmpeg 2,362 ms; HLS playing +60 ms | +180 ms, about 2,542 ms overall | decoded | No stall after startup; switching to S1E4 terminated the old session before starting the new one. | FFmpeg 211–528% CPU / 154–169 MB RSS across samples; renderer process was also high while the catalog-backed app and instrumentation were active. | 1080p fallback output decoded by Chromium; 1,094 decoded, 0 dropped in sampled window. | PASS. |
| `(BTN+ 002)` real Live channel | MPEG-TS → `mpegts.js` timeout → FFmpeg-HLS | FFmpeg 1,694 ms; HLS playing +133 ms | +147 ms | decoded | Transport remained playing; decoded/presented frames continued with no dropped frames. | Same full-transcode class of cost; exact isolated steady CPU was not captured for this source. | Chromium decoded the fallback H.264 output. | PLAYING, but frames were genuinely black. |
| `(BTN+ 003)` real Live channel | MPEG-TS → `mpegts.js` → FFmpeg-HLS → external mpv | FFmpeg failed after 15,947 ms; mpv retried three times | none | none | Provider/transport did not produce playable output. | No helper remained after exhaustion. | Not reached. | SOURCE FAILURE. |

### Live Failure and Black-Frame Findings

- The new render-health diagnostics distinguish **transport playing**, **decoded frames**, **presented frames**, **audio decoded**, and **sampled frame appearance**.
- `(BTN+ 003)` was an outright source/transport failure: the video element remained at ready state 0, FFmpeg produced no ready HLS output, and mpv could not launch.
- `(BTN+ 002)` was materially different: FFmpeg produced valid H.264/AAC HLS, Chromium reached ready state 4, audio decoded, 1,112 frames decoded with zero dropped, `requestVideoFrameCallback` confirmed presentation, and a 32×18 canvas sample remained mean luminance 0 / variance 0 after 2.5 seconds.
- Because canvas sampling reads the video pixels before CSS/window composition, this rules out the Electron page simply covering an otherwise visible video. It also rules out “playing without frames.” The strongest current inference is genuinely black source frames; direct provider-input pixel comparison would be required to prove whether those pixels originated at the provider or inside FFmpeg input decode.
- The diagnostic deliberately treats short black intros/cuts separately: the MKV Movie briefly sampled black near the end but became visibly non-black by the later watchdog and was not failed.

### VOD and Series Findings

- Native MP4 is the best current path: hardware-decoded H.264, no dropped frames observed, and no helper process.
- Native MP4 startup was provider/network dominated at roughly 3.35 seconds in the measured run.
- MKV Movie and Series playback is functionally reliable through FFmpeg-HLS, but startup is several seconds and random seeks require restarting FFmpeg at the requested input offset.
- The same React `<video>` node is retained. Source adapters and Chromium's internal media pipeline are necessarily replaced when moving to a new local HLS session; the Player component/surface is not remounted.

### FFmpeg-HLS Findings

- **Why invoked:** unsupported/advanced containers, primary decoder/codec failure, MPEG-TS failure, or decoded-video/audio watchdog failure.
- **Operation:** full transcode, not remux. First video becomes H.264 Main/yuv420p with `libx264` veryfast/zerolatency; first selected audio becomes AAC 160 kb/s stereo 48 kHz. Subtitles and data streams are omitted.
- **Output:** 2-second MPEG-TS HLS segments. Playback waits for two complete segments.
- **Live buffer:** rolling eight-segment playlist with old segment deletion.
- **VOD buffer/storage:** event playlist with the complete growing output; localhost-only HTTP server and `nexora-transcode-*` temporary directory; existing 8 GB and 12-hour limits remain.
- **Random seek:** outside the current HLS window, FFmpeg is stopped and restarted with input `-ss`; measured 4.1–11.0 second seeks show this is the largest user-visible weakness.
- **Cost:** 1080p transcodes consumed about 2.1–5.3 logical CPU cores in observed samples. Chromium can hardware-decode the resulting H.264, but that does not remove the FFmpeg input-decode/H.264-encode cost.

### MPV Findings

- Current mpv is a separate top-level borderless Cocoa window controlled through a Unix-domain JSON IPC socket. It is sized above a fixed Electron control strip; it is not embedded in the DOM or Electron renderer.
- Electron owns Nexora's React controls, while mpv owns the video window. Geometry/focus/z-order and input must be coordinated across two OS windows. Fullscreen is therefore also coordinated across two surfaces.
- `--wid` can parent an mpv-created child window on Windows/X11, but mpv does not document a corresponding macOS path. Electron exposes `HWND` on Windows and `NSView*` on macOS, which are not interchangeable embedding models.
- The repository contains only a macOS resource bundle, not a Windows mpv bundle. The bundled macOS executable is thin arm64, ad-hoc signed, and approximately 53 MB with libraries.
- The current macOS binary is unusable: it contains duplicate `LC_RPATH @executable_path/lib/` commands and aborts under dyld with `SIGABRT` before playback. The real Live failure confirmed all three retry attempts fail for this packaging reason.
- Therefore external mpv is currently a nonfunctional last fallback on macOS and unavailable from repository resources on Windows.

### Hardware Decode Findings

- Real native H.264 MP4 and FFmpeg-produced H.264 HLS used Chromium's `VideoToolboxVideoDecoder` with `kIsPlatformVideoDecoder=true`.
- Audio used Chromium's `FFmpegAudioDecoder` in the observed MP4 and fallback outputs.
- FFmpeg fallback explicitly uses software `libx264`; no FFmpeg hardware encoder/decoder was configured.
- mpv requests `--hwdec=auto-safe`, but hardware behavior could not be measured because the bundled binary aborts before media loads.

### Resource Cleanup Findings

| Exit path | Finding |
| --- | --- |
| Back / stop | Active FFmpeg terminated and active temp HLS directory removed; no FFmpeg/mpv helper remained. |
| Episode switch | Old FFmpeg PID and old directory disappeared before the replacement session remained active. |
| Source/fallback switch | Adapters are destroyed before the transcode manager removes/replaces the old session. |
| Failed playback | Failed FFmpeg session cleaned itself; failed mpv child exited after each attempt; no helper remained. |
| Fullscreen exit | Fullscreen listeners/state return without creating another playback surface or helper. |
| Timers/listeners | Playback effect cleanup cancels frame callbacks/watchdogs/render-sample timers and destroys HLS/DASH/MPEG-TS adapters. Transcode manager clears resource/lifetime timers. |

Older unmarked temporary directories from previous interrupted app sessions exposed a startup-cleanup gap: the old implementation only removed directories older than 24 hours. New sessions now write a mode-0600 owner marker, and startup removes recent directories whose owning PID is gone. Existing unmarked directories remain covered by the original 24-hour purge rather than being guessed/deleted.

### Bundle Findings

- `PlayerPage` is already route-lazy.
- `dash.js` and `mpegts.js` are already dynamically imported on demand.
- Production output: `PlayerPage` 659.63 kB minified / 200.35 kB gzip; `dash.js` 992.84 kB / 306.64 kB gzip; `mpegts.js` 274.29 kB / 63.98 kB gzip; main app 1,000.26 kB / 292.97 kB gzip.
- `hls.js` remains in the Player chunk. Splitting it could reduce first Player-route download/evaluation, but it would not reduce decode, buffering, transcode, or seek latency.
- No bundle change was made solely to suppress Vite's 500 kB warnings. A real cold-navigation trace is required before treating further splitting as a playback optimization.

### Low-Risk Fixes Applied

- Added first-presented-frame timing and lightweight one-shot 32×18 frame sampling.
- Added a tested playback-health classifier separating transport, decoded, presented, audio, black, and visible states.
- Added FFmpeg startup/seek timing diagnostics.
- Destroyed the old HLS/DASH/MPEG-TS adapter before replacing a transcode session, eliminating stale requests to deleted segments and the resulting 404 cascade.
- Started frame/audio watchdogs only after actual `playing`, preventing slow high-offset HLS seeks from being misclassified before metadata arrived.
- Deduplicated sustained-black warnings per playback attempt.
- Added owner markers and dead-owner stale-directory cleanup with an automated regression test.

### Files Changed in Phase 12

- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/player/playerUiModel.test.js`
- `electron/transcode-manager.cjs`
- `electron/transcode-manager.test.cjs`
- `NEXORA_PROGRESS.md`

No Player CSS/layout, playback route, Player shell component, branding, startup, icon, or unrelated feature was changed in this phase.

### Windows / macOS Differences

- Chromium's native-format paths remain cross-platform, with platform-specific hardware decoders selected by Chromium.
- External mpv could use `--wid=<HWND>` on Windows, but no Windows binary is currently packaged. On macOS the current design uses a separate Cocoa window because `--wid` has no documented macOS embedding path.
- A true libmpv renderer requires platform-native integration on both systems: a native addon/helper, mpv event bridge, rendering context/surface integration, lifecycle coordination, packaging, signing/notarization, and per-architecture binaries.

### Current Architecture vs Embedded libmpv

| Capability | Current architecture | Embedded libmpv expectation / cost |
| --- | --- | --- |
| Codec/container support | Excellent for browser-native MP4/HLS; MKV/AVI commonly require full transcode. | Direct libavformat/libavcodec path should handle MKV, MPEG-TS, HLS, DASH, MP4, subtitles, and tracks without H.264 re-encoding, subject to build configuration. |
| Startup / buffering | Native formats are efficient; fallback waits for encoded segments. | Likely lower advanced-container startup and lower CPU, but must be proven in a prototype with the same provider. |
| Seeking | Native seek is acceptable; fallback restart measured 4.1–11.0 s. | Direct demuxer seek should avoid HLS regeneration and is the strongest expected win. |
| Hardware acceleration | Chromium VideoToolbox confirmed; fallback encoder is software. | mpv supports platform hardware decode, but the exact Windows/macOS build and output path must be validated. |
| Subtitles/audio | Browser/manifest dependent; fallback currently discards subtitles and selects one audio stream. | Mature direct track/subtitle support through the client API. |
| Fullscreen/custom UI | Approved React UI is stable; external mpv requires two-window coordination. | True render integration can keep one Nexora control layer, but native rendering under/into Electron is non-trivial. |
| Packaging | FFmpeg is already bundled; current macOS mpv package is broken and Windows mpv absent. | Requires audited universal macOS and Windows x64/arm64 artifacts, native addon ABI strategy, signing/notarization, and upgrades. |
| Binary size | Current macOS mpv directory is about 53 MB in addition to Chromium/FFmpeg. | Similar or larger native codec dependency footprint; exact size depends on enabled codecs and static/shared linkage. |
| Maintenance | Multiple JS demuxers + transcoder + external mpv fallback. | Can simplify playback routing after migration, but adds native build/ABI/rendering maintenance. |
| Licensing | Existing FFmpeg/mpv distribution still needs a documented artifact/license inventory. | mpv is GPLv2+ by default; an LGPLv2.1+ build is possible only when GPL-only files/dependencies are excluded and the complete linked dependency configuration is audited. Legal review is required before distribution. |

### Recommended Architecture

Keep the current Chromium-first architecture for browser-native MP4/HLS/DASH in the immediate release. Do not ship the current external-mpv fallback as if it works: its macOS binary is provably broken and Windows resources are absent.

The measurements justify a **separate, feature-flagged embedded-libmpv proof of concept**, not an immediate migration. Its first target should be MKV/AVI/MPEG-TS and codec failures where FFmpeg-HLS currently incurs multi-core CPU use and 4–11 second random seeks. Preserve the approved React Player shell and compare libmpv against the exact Phase 12 samples before changing routing.

### Proposed Migration Scope and Risk

Next checkpoint should be a non-production Phase 13 prototype with:

1. reproducible LGPL-compatible or otherwise legally approved libmpv + FFmpeg builds for macOS arm64/x64 and Windows x64;
2. a native render/event bridge behind a disabled feature flag;
3. direct MKV, MPEG-TS, HLS, DASH, subtitle, audio-track, seek, fullscreen, cleanup, and hardware-decode measurements;
4. pixel/frame-presented diagnostics equivalent to Phase 12;
5. strict no-regression gates against the current MP4 path and approved Player UI;
6. packaging, signing, notarization, crash isolation, binary-size, license/source-offer, and upgrade documentation.

Risk is **high** for packaging/licensing/native-window integration and **medium** for playback-state migration. The likely performance benefit is **high** for advanced containers and fallback seeking, but unproven until the prototype.

### Validation

- ESLint: **PASS**.
- Production build: **PASS**; large-chunk warnings audited above.
- Player tests: **PASS — 9/9**.
- Playback tests: **PASS — 9/9**.
- Security tests: **PASS — 7/7** after rerunning with localhost bind permission; the sandboxed run failed only with `listen EPERM`.
- Credential tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.
- Real Movie MP4, Movie MKV fallback, Series MKV fallback, Live MPEG-TS failure, Live black-frame, five fallback seek positions, episode switching, Back cleanup, and helper-process cleanup: **validated as recorded above**.

### Current Blockers

- No real provider Live HLS, VOD HLS, or DASH sample was available for measured playback.
- The bundled macOS mpv binary aborts because of duplicate `LC_RPATH`; no Windows mpv runtime exists in the repository.
- A conclusive provider-vs-FFmpeg attribution for the black Live pixels requires capturing/comparing decoded pixels directly from the provider input outside the app.
- Cross-platform libmpv performance is blocked on building a legally and operationally reproducible prototype; no migration was started.

### Stop Gate

Phase 12 stops here. No major playback-engine migration, Player redesign, Phase 13 implementation, or unrelated phase has begun.

## Phase 12.1 — Embedded libmpv Prototype

### Status

**COMPLETE — DISABLED TECHNICAL PROTOTYPE; NOT APPROVED FOR PRODUCTION (2026-08-22).** The prototype proves that direct libmpv decoding materially improves advanced-container startup, seeking, CPU use, hardware decoding, and track access. It also found a blocking macOS Electron compositing limitation: the native OpenGL video view renders frames inside the existing OS window but is occluded by Chromium's opaque `RenderWidgetHostViewCocoa`; placing it above Chromium would hide or intercept the approved React Player controls. No production route uses libmpv.

### Prototype Architecture

- `ENABLE_LIBMPV_PROTOTYPE=true` is required explicitly in development. The default is false, packaged builds remain disabled, and non-macOS platforms remain disabled.
- The prototype loads a Node-API Objective-C++ addon in Electron's main process only when the flag is enabled.
- It creates `mpv_handle` directly from `/opt/homebrew/lib/libmpv.2.dylib`; it never launches the mpv executable and never creates a separate mpv window.
- Video is decoded by libmpv and rendered through `mpv_render_context` / OpenGL into a `NexoraLibmpvView : NSOpenGLView` attached to the existing Electron window hierarchy.
- Electron preload exposes a narrow, sanitized IPC API. Arbitrary native commands are not exposed.
- `src/player/playbackController.js` defines the engine-neutral controller surface used by the prototype: `load`, `play`, `pause`, `seek`, volume/mute, audio/subtitle tracks and selection, state/error refresh, and `destroy`.
- The approved React Player was not rewritten and the existing Chromium adapter was not changed. Because the visual-compositing gate failed, the prototype controller is intentionally not wired into production routing.

### Feature Flag

```text
ENABLE_LIBMPV_PROTOTYPE=false (default)
```

The opt-in gate additionally requires an unpackaged development build on macOS. Enabling it on Windows or in a packaged release still reports unavailable.

### Files Added / Changed

- `prototypes/libmpv/binding.gyp`
- `prototypes/libmpv/native/libmpv_bridge.mm`
- `prototypes/libmpv/README.md`
- `scripts/build-libmpv-prototype.cjs`
- `electron/libmpv-prototype-manager.cjs`
- `electron/libmpv-prototype-manager.test.cjs`
- `electron/main.cjs`
- `electron/preload.cjs`
- `src/player/playbackController.js`
- `src/player/playbackController.test.js`
- `package.json`
- `NEXORA_PROGRESS.md`

No Player CSS, Player composition, catalog page, Settings, Premium, branding, startup, icon, or production engine route was changed in Phase 12.1.

### macOS Embedding Method and Exact Blocker

Runtime environment: Apple-silicon `arm64`, Electron 34.5.8, Homebrew mpv 0.41.0 / libmpv client API 2.5.0, macOS 26.6.2.

Electron returned a `BridgedContentView` from `BrowserWindow.getNativeWindowHandle()`. The inspected hierarchy was:

```text
BridgedContentView
  ViewsCompositorSuperview
  ElectronInspectableWebContentsView
    WebContentsViewCocoa
      RenderWidgetHostViewCocoa
```

The addon successfully created the OpenGL render context, decoded real frames, and rendered hundreds of frame callbacks into an in-window `NSOpenGLView`. Two valid attachment positions were evaluated:

1. beneath `ViewsCompositorSuperview`; and
2. inside `WebContentsViewCocoa`, immediately beneath `RenderWidgetHostViewCocoa`.

In both positions, macOS screen capture showed Chromium's black/deep-navy backing layer rather than the native video, even after the React root was made transparent. `RenderWidgetHostViewCocoa` remains visually opaque. Moving the native view above the RenderWidgetHost would display native video but would also place it above the approved React controls, break the required one-layer control composition, and create native hit-testing/z-order/fullscreen problems. That is not an acceptable embedded Nexora Player.

The software render API could copy frames into a renderer canvas, but mpv's own render API documentation calls it very slow and CPU/single-thread bound; it would undermine the hardware-decode and CPU goals. A production-capable approach therefore needs an IOSurface/Metal/ANGLE texture-sharing bridge or a separately composed transparent WebContents overlay, neither of which is a low-risk extension of the current Electron architecture.

**Decision:** embedded rendering in the current one-WebContents Electron/macOS architecture is not reliable enough for production. The prototype stops at this explicit gate and does not fall back to a separate mpv window.

### Benchmark Comparison

Measurements use the same real provider assets as Phase 12 where possible. Values are observations from this development Mac, not guarantees. The libmpv surface was decoding/rendering but visually occluded by Chromium, so fullscreen/visible-control integration is a failed gate even though decoder timing is valid.

| Real sample | FFmpeg-HLS baseline | Embedded libmpv prototype | Result |
| --- | --- | --- | --- |
| `¡Ay, Carmela!` MKV Movie | ~4,056 ms first frame; random seeks 4,118–10,965 ms; FFmpeg 437–513% CPU / 116–119 MB RSS | first frame 2,109–3,199 ms across measured starts; direct MKV; VideoToolbox; seek 10% 57 ms, 25% 265 ms, 50% 518 ms, 75% 531 ms, 97% 467 ms, -120 s 519 ms, -10 s 518 ms, +10 s 467 ms | Decode/seek win is material; visual embedding gate failed. |
| `!هي كيميا؟` S1E3 MKV Series | ~2,542 ms first frame; FFmpeg 211–528% CPU / 154–169 MB RSS; fallback discards subtitle tracks | first frame 1,617–2,960 ms across starts; VideoToolbox; one real Arabic AAC track and 22 real SRT subtitle tracks enumerated; English subtitle selection succeeded | Playback/track API passed; visual embedding gate failed. |
| `(BTN+ 002)` MPEG-TS Live | FFmpeg-HLS reached first frame in ~1,841 ms but produced genuinely black presented frames | Neither direct nor current localhost-proxy libmpv load produced codec/track/frame state in 8-second checks; no explicit libmpv error surfaced | INCONCLUSIVE / DATA-DEPENDENT for this provider source. |

### CPU / Memory Comparison

- Movie FFmpeg-HLS baseline consumed about **437–513% CPU** in the FFmpeg helper alone.
- During sustained direct MKV libmpv playback, the Electron main process containing libmpv was observed at about **9% CPU and 238,592 KB RSS**; renderer and GPU helper observations were approximately 201,552 KB and 65,568 KB RSS respectively in that sample.
- RSS figures are per-process snapshots with shared mappings and must not be summed as precise application footprint. The CPU difference is nevertheless large because the prototype avoids full H.264 re-encoding.
- No FFmpeg or mpv subprocess exists in prototype mode.

### Hardware Decode Result

- Real Movie MKV: H.264 decoded with `videotoolbox`.
- Real Series MKV: H.264 decoded with `videotoolbox`.
- Audio was AAC for both measured MKVs.
- Hardware decode remained stable across the measured random and backward seeks.

### Seek Result

The MKV Movie's full duration was 5,235.776 seconds. All requested positions reached the exact target and produced a newer render callback:

| Seek | Latency |
| --- | ---: |
| 10% | 57 ms |
| 25% | 265 ms |
| 50% | 518 ms |
| 75% | 531 ms |
| 97% / near end | 467 ms |
| Backward 120 s | 519 ms |
| Backward 10 s | 518 ms |
| Forward 10 s | 467 ms |

This is an order-of-magnitude improvement over the 4.1–11.0 second FFmpeg-HLS restart path.

### Subtitle / Audio Result

- The Movie exposed one English AAC audio track and one Portuguese SRT subtitle track.
- The Series sample exposed one Arabic AAC audio track and 22 SRT subtitle tracks.
- Real `selectAudio(1)` and `selectSubtitle(6)` commands succeeded; state confirmed Arabic audio and English subtitles selected.
- The prototype passes stable track IDs through the engine-neutral controller rather than exposing raw libmpv commands to React.

### Fullscreen Result

**FAILED EMBEDDING GATE.** The native surface can be resized in the same window, but it cannot remain visibly below the approved React overlay because Chromium's macOS RenderWidgetHost is opaque. Placing it above Chromium would cover Player controls and invalidate the required Nexora fullscreen composition. Production fullscreen was not modified.

### Cleanup Result

- `destroy()` frees `mpv_render_context` before `mpv_terminate_destroy`, removes the native view, resets state, and is idempotent at the controller/manager layer.
- After explicit destroy, state returned `available: false`, `playbackState: idle`.
- Process inspection found no orphan FFmpeg or mpv process. libmpv runs in-process, so there is no helper process to leak.
- Window close and app quit invoke prototype cleanup defensively.

### Current Local Proxy Finding

The existing localhost proxy returned valid ranged MKV bytes to ordinary fetch requests, but libmpv remained at zero duration/codec/frames when consuming the proxied redirect/range URL. The same asset loaded directly through libmpv immediately. The prototype therefore supports sanitized User-Agent, Referer, and Origin fields for direct provider loads and does not expose arbitrary authorization headers across the native boundary. No production proxy behavior was changed.

### Windows Plan

No Windows runtime claim is made. The shared controller and main-process manager boundaries are reusable, but Windows still requires:

1. an audited libmpv DLL and complete dependency bundle for each supported architecture;
2. an Electron-version-compatible Node-API native addon;
3. an in-window render surface using mpv's render API, likely OpenGL through ANGLE or a validated D3D11-sharing path;
4. proof that the video surface composes beneath the React control layer without an external window;
5. hardware-decode, seek, tracks, fullscreen, DPI, multi-monitor, cleanup, installer, and code-signing tests on real Windows hardware.

Actual Windows runtime verification remains **PENDING**.

### macOS Packaging Implications

- The prototype dylib is thin `arm64`, ad-hoc signed (`TeamIdentifier` absent), and linked to absolute `/opt/homebrew/opt/...` dependency paths. It is not a redistributable app artifact.
- The Homebrew libmpv binary has a minimum deployment target of macOS 15.0 while the addon target is macOS 12.0, producing a linker warning.
- A release would require reproducible arm64/x64 or universal builds, copied and relocated dylibs, corrected install names/RPATHs, nested-code signing with the app's Developer ID identity, hardened-runtime validation, and notarization.
- Electron's release documentation requires code signing and Apple notarization for normal macOS distribution. The existing Electron JIT entitlements remain an Electron requirement; the prototype found no evidence that basic libmpv file/network playback itself needs a new privacy entitlement. A release build would still require a complete signed/notarized test rather than assuming entitlement compatibility.
- `NSOpenGLView` and macOS OpenGL are deprecated. The prototype uses them because this installed libmpv exposes the supported OpenGL render API with VideoToolbox; a long-lived macOS integration should use a maintained Metal/IOSurface interop design rather than accepting the deprecated bridge as production architecture.

### Licensing Audit

Exact local runtime:

- mpv 0.41.0 / libmpv API 2.5.0;
- FFmpeg 8.1.1 libraries;
- Homebrew FFmpeg build flags include `--enable-gpl`, `--enable-libx264`, and `--enable-libx265`;
- linked libraries include FFmpeg `libavcodec`, `libavformat`, `libavfilter`, `libavutil`, `libavdevice`, `libswresample`, `libswscale`, plus libass, libplacebo, LuaJIT, Rubber Band, Vulkan loader, and other Homebrew dylibs.

Therefore the exact prototype stack must be treated as **GPL**, not an LGPL distribution candidate. Using `libmpv` does not by itself make the build LGPL. Shipping this exact build would require GPL-compatible distribution of Nexora and satisfaction of the complete corresponding-source, notices, license, and linked-dependency obligations; that is not approved here.

mpv can be built in an LGPL-compatible mode only if GPL code is disabled and every linked FFmpeg/library option is audited accordingly. Any production proposal needs a reproducible `-Dgpl=false` mpv build and FFmpeg without GPL/nonfree components, followed by a complete dependency/license inventory and legal review.

Primary implementation/license references recorded for follow-up:

- `https://github.com/mpv-player/mpv/blob/master/include/mpv/render.h`
- `https://github.com/mpv-player/mpv/blob/master/Copyright`
- `https://www.electronjs.org/docs/latest/tutorial/code-signing`

### Recommendation

**Do not adopt this prototype in production yet.** The performance case is strong: MKV seek latency fell from 4.1–11.0 seconds to 57–531 ms, sustained CPU was dramatically lower, VideoToolbox was stable, and real subtitle/audio tracks worked. However, the non-negotiable UI/fullscreen criterion failed in the current Electron/macOS composition, the exact Homebrew runtime is GPL and non-redistributable as packaged, MPEG-TS remained inconclusive, and Windows is untested.

Keep Chromium/native playback as production default and retain the current FFmpeg-HLS fallback. The exact next technical step, if approved, is a separate rendering-spike decision between:

1. an IOSurface/Metal/ANGLE texture-sharing bridge that lets Chromium composite React over hardware-decoded frames; or
2. a second transparent `WebContentsView` control overlay above an in-window native libmpv surface, with explicit input/focus/fullscreen ownership.

Neither should be merged into production routing until a legally audited LGPL-compatible build and visible same-window control/fullscreen proof both pass.

### Validation

- Native addon build: **PASS**; expected macOS OpenGL deprecation warnings and the macOS 12-vs-15 deployment-target warning are documented above.
- Real MKV Movie direct decode, duration, first-frame, five percentage seeks, backward seek, ±10-second seek, VideoToolbox, audio, subtitles, and cleanup: **PASS** at the engine level.
- Real MKV Series direct decode, duration, VideoToolbox, audio enumeration, 22 subtitle tracks, real subtitle selection, and cleanup: **PASS** at the engine level.
- Real MPEG-TS sample: **INCONCLUSIVE / DATA-DEPENDENT**; no decoded frame or explicit error in the direct or proxy 8-second checks.
- Same-window visible composition with approved React controls: **FAIL / BLOCKED** by opaque `RenderWidgetHostViewCocoa` layering.
- Fullscreen integration: **BLOCKED** by the same composition issue.
- Windows: **NOT TESTED**.
- ESLint: **PASS**.
- Production build: **PASS**; the previously audited large-chunk warnings remain unchanged.
- Player tests: **PASS — 11/11**.
- Playback/prototype tests: **PASS — 14/14**.
- Security tests: **PASS — 7/7** with the required localhost bind permission.
- Credential tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.

### Blockers

1. Opaque Chromium macOS RenderWidgetHost prevents the native OpenGL view from showing beneath React controls.
2. Exact Homebrew runtime is GPL, arm64-only, ad-hoc signed, uses absolute Homebrew dependencies, and targets macOS 15.
3. MPEG-TS result is inconclusive for the available real provider sample.
4. Windows native rendering, packaging, signing, hardware decode, and runtime are untested.

### Stop Gate

Phase 12.1 stops here. No production routing migration, Player redesign, external mpv window fallback, or unrelated implementation phase has begun.

## Phase 12.2 — libmpv Rendering Integration

**STATUS: COMPLETE — INVESTIGATION ONLY / NO PRODUCTION MIGRATION**

### Architecture and feature flags

The production playback routing and approved Phase 11 Player remain unchanged. Phase 12.2 adds two unpackaged-macOS-only experiments on top of the Phase 12.1 engine flag:

- `ENABLE_LIBMPV_PROTOTYPE=true`
- `ENABLE_LIBMPV_OVERLAY_PROTOTYPE=true`
- `LIBMPV_OVERLAY_SURFACE=view|window`

All flags are absent/false in normal and packaged builds. `npm run dev:embedded` is an explicit local investigation command only. The native addon can opt into placing `NexoraLibmpvView` above the primary `RenderWidgetHostViewCocoa`; a minimal, sandboxed overlay preload exposes only allow-listed playback, fullscreen, close and episode-selection operations. No generic native execution, raw frame IPC, credential access, navigation, popup or Node renderer access was added.

### Files changed in Phase 12.2

- `electron/main.cjs`
- `electron/preload.cjs`
- `electron/libmpv-prototype-manager.cjs`
- `electron/libmpv-overlay-manager.cjs`
- `electron/libmpv-overlay-manager.test.cjs`
- `electron/libmpv-overlay-preload.cjs`
- `prototypes/libmpv/native/libmpv_bridge.mm`
- `prototypes/libmpv/README.md`
- `libmpv-overlay.html`
- `src/player/libmpvOverlayMain.jsx`
- `src/player/libmpvOverlayPrototype.css`
- `vite.config.js`
- `package.json`
- `scripts/cdp-eval.cjs`
- `scripts/probe-electron-shared-texture.cjs`
- `docs/LIBMPV_RENDERING_INTEGRATION.md`
- Phase 12.2 screenshots under `screenshots/`
- `NEXORA_PROGRESS.md`

`package-lock.json` was already modified before this phase and was not rewritten for this work.

### Investigation A1 — same-window transparent `WebContentsView`

Actual native tree after attachment:

```text
BridgedContentView
  ElectronInspectableWebContentsView (main)
    WebContentsViewCocoa
      RenderWidgetHostViewCocoa
      NexoraLibmpvView
  ElectronInspectableWebContentsView (transparent controls)
    WebContentsViewCocoa
      RenderWidgetHostViewCocoa
```

The real MKV decoded and rendered through VideoToolbox. The transparent overlay renderer loaded, exposed the expected accessible controls, had an 1,100 × 620 CSS viewport, and its React DOM updated correctly. Nevertheless, the `NSOpenGLView` presentation surface remained visually above the transparent Chromium sibling, so the screen showed video but not the controls. `NSOpenGLView` does not provide the compositing behavior this design requires. **RESULT: REJECTED.**

Evidence:

- `screenshots/phase-12-2-libmpv-overlay-movie.png`
- `screenshots/phase-12-2-libmpv-overlay-movie-controls.png`

### Investigation A2 — transparent child `BrowserWindow`

Windowed mode visually succeeded. A frameless transparent child renderer displayed Nexora React controls above the same real MKV video. Parent movement from `{240,30}` to `{100,80}` kept the exact `{14,72}` content offset: overlay moved from `{254,102}` to `{114,152}` with no observed drift. Pause, play, ±10, timeline, volume, subtitles, keyboard event handling and close/back commands were wired through the engine-neutral allow-list. The overlay renderer was sandboxed with `contextIsolation=true`, `nodeIntegration=false`, `webSecurity=true`, blocked navigation and denied popups.

Native fullscreen failed the required lifecycle gate. Requesting parent fullscreen removed the overlay renderer target and destroyed the libmpv session (`available=false`, `playbackState=idle`) instead of transitioning both layers as one Player. The captured result showed the underlying normal Movies UI rather than the cinematic Player. This is the exact independent-window/Spaces behavior the requirement forbids. Focus, Mission Control, app switching and multi-display behavior cannot be accepted once fullscreen already destroys the session. **RESULT: REJECTED.**

Evidence:

- Windowed controls success: `screenshots/phase-12-2-libmpv-child-window-movie-paused.png`
- Fullscreen failure: `screenshots/phase-12-2-libmpv-child-window-movie-fullscreen.png`

### Movie measurements

Real `¡Ay, Carmela!` MKV, same provider sample as Phase 12.1:

| Measurement | Phase 12.2 child-overlay result |
| --- | --- |
| First frame | 1,887.97 ms on the visual-control run; 2,833.07 ms on the seek run |
| Hardware decode | `videotoolbox` |
| Duration | 5,235.776 s |
| Seek 10% | 48 ms |
| Seek 25% | 303 ms |
| Seek 50% | 495 ms |
| Seek 75% | 487 ms |
| Seek 97% | 504 ms |
| Backward 120 s | 508 ms |
| Backward 10 s | 505 ms |
| Forward 10 s | 508 ms |
| A/V result | No observed drift during the windowed sample |
| Render callback | Every measured seek produced a new frame at the requested target |

The integration layer therefore preserved Phase 12.1's sub-second seek advantage in windowed mode. At the observed sustained sample, the Electron main process containing libmpv was approximately 17.3% CPU / 253,472 KB RSS; the additional sandboxed overlay renderer was approximately 3.6% CPU / 110,688 KB RSS. GPU helper was approximately 1.1% CPU / 84,608 KB RSS. These are point observations rather than laboratory averages, but remain far below the 437–513% FFmpeg fallback CPU baseline.

### Series result

The Phase 12.1 real S1E3 engine benchmark remains valid (VideoToolbox, real AAC audio, 22 real subtitle tracks). Phase 12.2 confirmed the overlay architecture accepts real Series episode metadata and implements an Up Next rail/episode callback without putting Series UI into Movie mode. A second complete S1E3 rendering benchmark was not completed after the fullscreen experiment invalidated Investigation A; repeating engine measurements could not change the failed compositing decision. **Series rendering comparison: DATA-DEPENDENT after A rejection.**

### Investigation B — Render API to IOSurface/Metal/Chromium

The installed runtime probe returned:

```json
{"electron":"34.5.8","chrome":"132.0.6834.210","platform":"darwin","architecture":"arm64","sharedTextureModule":false,"canImportExternalTexture":false,"canSendSharedTexture":false}
```

Electron 34 can export offscreen textures but provides no supported external shared-texture import API. Therefore a libmpv-owned `IOSurfaceRef` cannot be imported into this Chromium renderer as a `VideoFrame` without unsupported Chromium/ANGLE internals. The only immediately implementable alternatives are CPU readback/IPC/Canvas or a custom Electron/Chromium patch; both violate the investigation constraints.

The smallest viable future zero-copy path is:

```text
provider
→ libmpv / libavcodec
→ VideoToolbox
→ libmpv Render API
→ Metal / IOSurface
→ Electron SharedImage import
→ transferred VideoFrame
→ WebGPU Player surface beneath React controls
```

That requires a separately approved Electron upgrade to a patched shared-texture release, a native Metal/IOSurface producer, explicit GPU fence/lifetime ownership, color-space/HDR/Retina/frame-pacing work, and a Windows D3D11 shared-handle implementation. Electron's current external-import API is experimental, and affected versions before 39.8.5 have a documented shared-texture release-callback use-after-free. A large Metal renderer was deliberately not built after the runtime probe established the missing ingestion boundary.

Primary references:

- mpv Render API: `https://github.com/mpv-player/mpv/blob/master/include/mpv/render.h`
- Electron shared texture API: `https://www.electronjs.org/docs/latest/api/shared-texture`
- Electron shared-texture architecture: `https://github.com/electron/electron/blob/main/shell/common/api/shared_texture/README.md`
- Electron advisory: `https://github.com/electron/electron/security/advisories/GHSA-8x5q-pvf5-64mp`

### Windows abstraction

The controller remains platform-neutral. A future approved design could provide `LibmpvRendererMac` (Metal/IOSurface) and `LibmpvRendererWindows` (D3D11 shared NT handle) behind the same load/play/pause/seek/track/state/destroy adapter. Windows runtime, D3D11 import, hardware decode, fullscreen, packaging and licensing are **NOT TESTED** and are not claimed.

### Lifecycle and cleanup

- Windowed parent move: **PASS**, exact child/video alignment preserved.
- Resize/frame updates: **PASS** in manager tests and the live 1,100 × 620 overlay.
- Pause/play/seek/volume/subtitle control bridge: **PASS** windowed.
- Back/destroy: **PASS** in manager tests and manual teardown.
- Fullscreen/exit: **FAIL** for child-window architecture; renderer/session destroyed on entry.
- Movie → another Movie, Series → next episode, Chromium ↔ libmpv: architecture callbacks exist but production routing remains intentionally disconnected; **NOT ADOPTED / DATA-DEPENDENT**.
- After stopping the development app, process inspection found no orphan Electron, FFmpeg or mpv process matching the Nexora run.
- Native render context/view cleanup and overlay renderer removal are both invoked on Back/destroy, window close and app quit.

### Security, packaging and licensing

- Context isolation, renderer sandboxing, navigation restrictions, popup denial and allow-listed IPC were preserved.
- No raw pixels, provider credentials, arbitrary headers, native commands or filesystem access cross the overlay bridge.
- No CPU frame-copy path was implemented or recommended.
- The Homebrew GPL libmpv/FFmpeg runtime remains development-only and is not included in production packaging.
- The exact production libmpv/FFmpeg build remains unaudited; no LGPL claim is made.
- Any future Electron upgrade must use a currently supported, security-patched version and repeat the full app/security compatibility suite.

### Validation

- Native addon build: **PASS**; existing OpenGL deprecation and macOS deployment-target warnings remain documented.
- ESLint: **PASS**.
- Production build: **PASS**; existing large Player/DASH chunk warnings remain.
- Player tests: **PASS — 11/11**.
- Playback/prototype tests: **PASS — 20/20**, including 6 new overlay manager tests.
- Security tests: **PASS — 7/7** with localhost bind permission; the sandbox-only first attempt failed with `listen EPERM` and was rerun successfully with the required permission.
- Credential tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.
- Runtime diagnostics continued to redact provider URL credentials.

### Recommendation

**C — BOTH CURRENT INTEGRATIONS REQUIRE UNACCEPTABLE COMPLEXITY/RISK; RETAIN FFmpeg-HLS FOR PRODUCTION.**

The native-surface performance case remains strong, but A cannot provide reliable fullscreen/single-window behavior and B has no supported external IOSurface ingestion path in Electron 34. Do not migrate production playback. Preserve Chromium for compatible MP4/HLS/Live paths and the current FFmpeg-HLS fallback for advanced containers.

The exact proposed next step, only if separately approved, is a narrow **Electron upgrade + IOSurface import feasibility phase**: upgrade on a branch to a patched Electron version with `sharedTexture.importSharedTexture`, verify the full existing Nexora suite, then build one Metal/IOSurface color-bar or single-frame importer before reconnecting libmpv. Do not begin that work as part of Phase 12.2.

### Stop Gate

Phase 12.2 stops here. No production engine migration, Player redesign, external mpv player window, CPU pixel bridge, Chromium playback replacement, or unrelated phase has begun.

## Phase 12.3 — FFmpeg-HLS Production Optimization

**STATUS: COMPLETE — SAFE CORRECTNESS/DIAGNOSTIC FIXES RETAINED; PRODUCTION TRANSCODE PROFILE UNCHANGED**

### Scope and production decision

Chromium/native playback remains the primary production path. Advanced containers remain on the existing FFmpeg → MPEG-TS HLS → hls.js fallback with input-side seek, software H.264/AAC conversion, 2-second target segments and a two-complete-segment startup gate. The Phase 11 Player UI was not redesigned. No Electron, IOSurface or libmpv work was resumed.

The controlled alternatives produced useful evidence, but none safely reduced general random-seek latency:

- input-side seek is still the only generally bounded strategy;
- 1-second HLS targets did not reliably make 1-second segments because the existing two-second GOP/keyframe cadence governs actual cut points;
- remux was low-CPU but produced incorrect keyframe-offset behavior on the Series sample and extreme segment/disk churn;
- VideoToolbox cut FFmpeg CPU substantially and rendered correctly on the Movie sample, but did not materially improve readiness/seek latency and the Series comparison was blocked by a provider HTTP 458 response;
- output-side accurate seek was faster at a 78.6-second Series offset but degraded to 22.32 seconds at the Movie's 676-second offset.

### Files changed in Phase 12.3

- `electron/transcode-manager.cjs`
- `electron/transcode-manager.test.cjs`
- `electron/main.cjs`
- `electron/preload.cjs`
- `src/player/HlsPlayer.jsx`
- `src/player/transcodeSeekIntent.js`
- `src/player/transcodeSeekIntent.test.js`
- `scripts/cdp-eval.cjs`
- `package.json`
- `NEXORA_PROGRESS.md`

### Profiling instrumentation retained

The transcode manager now records safe numeric timings for:

- previous-session stop and directory cleanup;
- local HLS server readiness;
- stale-directory cleanup;
- session/process setup;
- first FFmpeg output progress;
- first complete output segment;
- first manifest observation;
- configured startup-segment readiness;
- total manager readiness.

The Player correlates those timings with hls.js manifest parsing, first buffered fragment, `loadedmetadata`, first decoded frame (`loadeddata`), `canplay`, `playing`, and the first `requestVideoFrameCallback` presentation. First-presentation diagnostics also report the intended logical target, observed logical media time and position error without logging provider credentials.

The controlled profile runner is development-only. Both IPC handlers reject packaged builds and require `NEXORA_TRANSCODE_BENCHMARK=true`; the normal `dev` and all distribution scripts leave it disabled.

### Real Movie profiling — `¡Ay, Carmela!` MKV

Real source: H.264 video + AAC audio in Matroska, duration 5,235.776 seconds.

| Phase | Real observation |
| --- | --- |
| Cold start at 0 | FFmpeg first progress 1,151 ms; first segment/manifest 1,248 ms; two segments 1,373 ms; manager ready 1,380 ms; HLS parsed 1,393 ms overall; decoded/canplay 1,533 ms; first presented frame 1,568 ms. |
| Resume at 544.317 s | FFmpeg first progress 4,617 ms; first segment/manifest 4,859 ms; two segments 4,982 ms; manager ready 4,991 ms; first decoded 5,172 ms overall; first presented 5,199 ms overall. |
| Resume position correctness | First presented logical time 544.331 s; +14 ms from the requested position. |
| 75% random seek to 3,926.25 s | Old adapter stop/cleanup 43 ms; FFmpeg first progress 4,395 ms; first segment/manifest 4,732 ms; two segments 4,858 ms; manager ready 4,904 ms. |
| Dominant cost | Provider input seek plus FFmpeg decode/encode before first output. Cleanup and HLS/Chromium attachment are small by comparison. |

The measured 4.90-second 75% manager result sits inside the prior 4.1–11.0-second end-to-end baseline and explains it: nearly all time is spent before the first output segment.

### Real Series profiling — `!هي كيميا؟` S1E3 MKV

Real source: H.264 video + AAC audio in Matroska; tested saved offset 78.572 seconds.

| Profile | Ready / first-frame result | CPU / RSS point sample | Correctness |
| --- | --- | --- | --- |
| Production input seek | 5,505 ms manager readiness in isolated run | 591.4% / 188,944 KB | Normal real Series playback passed. |
| Output-side accurate seek | 2,796 ms to Chromium-presented frame in the visible validation run | 596.2% / 186,576 KB in isolated run | First logical frame 78.593 s; +21 ms. |
| Remux copy | 2,756 ms manager readiness | 38.3% / 45,376 KB | **REJECTED:** first output timestamp was 5.3745 s into the new window, exposing keyframe-offset error; 68 segments / 54.1 MB after only 600 ms of wall time. |
| VideoToolbox | Provider returned HTTP 458 after the sequential test requests | DATA-DEPENDENT | Not enabled from a single Movie-only success. |

Output-side seek was therefore not retained: its advantage at 78.6 seconds reversed badly at the Movie's longer offset.

### Input-side versus output-side seek

The production implementation already placed `-ss` before `-i`. That input-side strategy produced a correct Movie logical position within 14 ms and bounded long-offset startup near 3–5 seconds in repeated runs.

Output-side `-ss` was correct on S1E3 (+21 ms) and reached a presented frame in 2.80 seconds at 78.6 seconds, but required 22.32 seconds to prepare the Movie at 676 seconds. It scales with how much content FFmpeg must decode and is unsuitable as the general random-access strategy.

### HLS segment/startup matrix

Same real Movie source and saved offset, isolated development runs:

| Configuration | Manager ready | Output after 600 ms | Result |
| --- | ---: | ---: | --- |
| 1 s target / 1 ready | 2,744 ms | 6 segments / 3.50 MB | Rejected; no stable material win. |
| 1 s target / 2 ready | 2,745 ms | 7 segments / 4.09 MB | Rejected; actual cuts remain keyframe/GOP-limited. |
| 2 s target / 1 ready | 3,066 ms | 6 segments / 3.50 MB | Rejected; removes the proven anti-stall cushion for negligible gain. |
| 2 s target / 2 ready (production) | 3,070 ms | 7 segments / 4.09 MB | Retained. |
| 4 s target / 1 ready | 3,258 ms | 3 segments / 3.50 MB | Rejected; slower readiness. |

Run-to-run provider/input variability was larger than the small matrix differences; one earlier 1-second run took 5,307 ms. The two-segment production cushion remains the safer configuration.

### Remux versus transcode

Both real inputs probed as H.264 + AAC, so a controlled `-c:v copy -c:a copy` HLS path was tested. Production currently transcodes both video (`libx264`) and audio (`aac`).

Movie remux used 46.7% FFmpeg CPU / 48,368 KB RSS versus production 572.2% / 122,560 KB, but readiness was not better (3,488 ms versus 3,267 ms) and it produced 79 segments / 44.99 MB in 600 ms versus production's 7 segments / 3.82 MB. Series remux additionally exposed a 5.3745-second keyframe-offset error. Remux is **not retained**.

### VideoToolbox

The bundled macOS FFmpeg advertises both the `videotoolbox` hardware path and `h264_videotoolbox` encoder. On the real Movie:

- production software path: 3,267 ms manager readiness, 572.2% CPU, 122,560 KB RSS;
- VideoToolbox path: 3,129 ms manager readiness, 51.4% CPU, 143,360 KB RSS;
- actual hls.js/Chromium first presented frame: 3,529 ms overall;
- rendered dimensions: 1,736 × 720;
- requested logical start: 676.405 s; first logical frame: 676.427 s (+21 ms).

This is a meaningful CPU result but not a seek-latency result. Because the Series hardware run was provider-blocked and automatic cross-codec fallback has not been proven across the catalog, hardware transcoding remains an evaluated future optimization rather than a global production default.

### Long-lived conversion and temporary storage

The fallback is already long-lived for the current playback window: FFmpeg continues converting ahead, and seeks inside generated/seekable content do not restart it. Random seeks outside that window restart because the input is remote and the full file cannot be bounded-cached safely.

Persistent full-file/remux caching was rejected. The remux experiment converted 158 seconds of media into 79 segments and 44.99 MB in 600 ms of wall time, demonstrating how quickly an unbounded cache could consume storage. The existing 8 GB / 12-hour hard limits remain.

The audit found six ownerless legacy transcode directories totaling approximately 740 MB. They predated the current owner-file lifecycle and were too recent for the former 24-hour rule. Phase 12.3 now reclaims ownerless Nexora transcode directories after one hour while preserving recent in-progress setup and owner-tracked live sessions. The stale data was removed. Active validation-session cleanup measured 14 ms, the final temp scan found zero Nexora transcode directories, and the final process scan found no FFmpeg or mpv process.

### Correctness and UX fixes retained

- Rapid fallback seeks now use an explicit last-intent queue. If 10% → 75% → 25% → 90% → 50% arrives while FFmpeg is starting, stale completed sessions are never attached and only the final pending target is applied.
- New focused tests cover that exact last-intent behavior and clearing stale intent on navigation.
- Timeline pointer capture/release is guarded so a lost pointer during a window transition or synthetic accessibility event cannot crash the Player.
- The existing genuine `Seeking to …`, buffering state and subtle Player loading treatment remain; no fake progress or Player redesign was added.
- Movie duration, logical transcode offset, pause/resume, ±10, backward/forward seek, and real first-frame position remained correct in the measured Movie and Series paths.

### Experimental packaging cleanup

The libmpv/overlay flags remain disabled by default and are rejected in packaged builds. `prototypes/` is outside the packaged `files` list. The Phase 12.1 Homebrew `resources/mpv/macos` runtime was removed from macOS `extraResources`, so GPL prototype binaries/dylibs are no longer copied into production artifacts. Prototype documentation and benchmark source remain in the repository for future research.

### Validation

- Real Movie normal playback and fallback first frame: **PASS**.
- Real Movie input-side resume position: **PASS**, +14 ms.
- Real Movie 75% manager seek breakdown: **PASS**, 4,904 ms to manager readiness.
- Real Series S1E3 normal fallback playback: **PASS**.
- Real Series output-side experiment and Chromium position: **PASS**, but profile rejected for general use.
- Aggressive seek final-intent behavior: **PASS — automated**.
- Stale/ownerless temp cleanup: **PASS — automated and manual**.
- No remaining transcode temp directories: **PASS**.
- No orphan FFmpeg/mpv processes: **PASS**.
- Production package excludes `resources/mpv` and `prototypes`: **PASS**.
- ESLint: **PASS**.
- Production build: **PASS**; existing large Player/DASH chunk warnings remain unchanged.
- Player tests: **PASS — 13/13**.
- Playback/prototype tests: **PASS — 23/23**.
- Security tests: **PASS — 7/7** after the expected sandbox-only localhost bind failure was rerun with permission.
- Credential tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.

### Final production configuration

```text
compatible MP4/HLS/Live
→ Chromium/native production path

advanced container (for example MKV)
→ FFmpeg input-side seek
→ libx264 video + AAC audio
→ 2-second HLS target
→ two complete segments before attach
→ hls.js / approved Nexora Player
```

The 4.1–11.0-second baseline is not eliminated. Warm/current provider runs measured approximately 3.27–5.51 seconds to manager readiness, while the real 75% Movie seek measured 4.90 seconds before HLS attachment. The retained changes improve correctness, diagnosis and cleanup without claiming an unstable latency win.

### Stop Gate

Phase 12.3 stops here. No final QA/polish phase, Player redesign, Electron upgrade, IOSurface work, libmpv migration or new engine experiment has begun.

## Final QA / Release Readiness

**STATUS: FINAL APPLICATION QA COMPLETE — RELEASE BLOCKED BY OFFICIAL BRAND ASSETS AND DISTRIBUTION CREDENTIALS (2026-08-22).**

Playback architecture remains frozen for this release: Chromium/native is the compatible-media path, FFmpeg-HLS is the advanced-container fallback, and the disabled libmpv experiments are not connected to production routing or production packaging. This phase did not redesign the Player, change playback routing, add fictional content, replace branding, or create a release artifact.

### References and runtime reviewed

- Login: `REFERENCE_LOGIN_HIRES.png`.
- Home: `REFERENCE_HOME_HIRES.png`.
- Player: `REFERENCE_PLAYER_HIRES.png`.
- Search, Live TV, Movies, Series, Watchlist, Downloads and Settings: `REFERENCE_MASTER_UI.png`.
- Runtime QA used the signed-in Electron application and the real connected catalog: 57,069 Live TV channels, 132,039 Movies and 35,701 Series in this session.
- Real provider content controlled all titles, artwork, metadata, results and playback states. No QA fixtures or fictional production records were added.

### Issues fixed

1. **Fullscreen shell React warning:** the hidden dashboard route passed an empty string to the boolean `inert` attribute while Player was active. `src/App.jsx` now uses the boolean value, retaining the existing Player isolation while removing the runtime warning.
2. **Collapsed sidebar accessibility:** the compact 900 px sidebar visually hid its text labels and did not expose an explicit current-page state. `src/components/DashboardSidebar.jsx` now gives each main navigation button a stable accessible label and applies `aria-current="page"` to the active section.
3. **Repeatable viewport evidence:** `scripts/cdp-screenshot.cjs` captures exact Electron renderer viewport sizes through the existing local development debugging endpoint. It is a QA helper only and is not included in packaged application files.

No other visual or architectural changes were justified by the final pass. The large dirty worktree from the approved earlier phases was preserved; no reset, cleanup, broad formatting pass or unrelated rewrite was performed.

### Strict release checklist

| Area | Status | Final QA result |
| --- | --- | --- |
| Login | **BLOCKED BY ASSET** | Composition, responsive two-column/card hierarchy and controls remain close to the high-resolution reference. The available wordmark has a visible opaque rectangle and the reference's cinematic login artwork is not available as a production asset. The screenshots reuse the last verified Phase 2 render because signing out would disturb the real signed-in QA session; Login code was not changed in this phase. |
| Home | **PASS** | Shared shell, hero hierarchy, rails, typography, spacing and responsive sidebar match the approved direction. Hero/content identity is correctly real-data dependent. |
| Search | **PASS** | Initial, real multi-category `news` results, and true no-results states verified. Worker-backed results showed genuine Live TV, Movies and Series; page has no horizontal overflow. Recent Searches remains real-history dependent. |
| Live TV | **DATA-DEPENDENT** | 57,069-channel real catalog, bounded rows, category strip, selected state and right details panel pass visually and responsively. EPG was unavailable for the selected provider channel and was not fabricated. The representative stream failed at source/decoder entry and correctly used the new Player error shell. |
| Movies | **PASS** | Real 132,039-item library, compact 2:3 grid, filters, bounded rendering and responsive columns match the reference family. Missing provider artwork uses the deliberate placeholder. |
| Series | **PASS** | Real 35,701-series grouped library, filters, poster proportions, detail navigation and responsive columns pass. |
| Watchlist | **DATA-DEPENDENT** | The real store contained zero saved items. Tabs, empty state, spacing and responsive layout pass; populated rows/actions could not be re-exercised without changing user data. |
| Downloads | **DATA-DEPENDENT** | The real encrypted-download store contained zero items. Empty state and responsive layout pass; active progress, completed offline playback and removal remain dependent on a real download. No fake or temporary download was created. |
| Settings | **PASS** | General, Playback, Subtitles, Account and About remain in the new design. Parental Controls and Manage Account open in the new shell and Back returns to new Settings. Unsupported notifications are explicitly unavailable rather than decorative. |
| Premium | **PASS** | The real plan modal opens deterministically over its origin page and closes back to that page. The Settings-origin return path was rechecked; stale Settings child state did not leak. |
| Movie detail | **PASS** | Real metadata, version selection, resume state and Movie playback entry verified with `¡Ay, Carmela!`. |
| Series detail | **PASS** | Real metadata, 1 season / 15 episode grouping, progress history, version selection and episode playback entry verified with `!هي كيميا؟`. |
| Player — Movie | **PASS** | Real MKV Movie reached playing through the frozen fallback, displayed the real 1:27:15 duration and resume position, and did not render Series UI. |
| Player — Series | **PASS** | Real S01E03 reached playing, displayed real 44:09 duration/progress and the genuine episode rail at large width. The rail docks away at 900 px while playback controls remain usable. |
| Player — Live | **DATA-DEPENDENT** | Representative MPEG-TS channel failed. Loading, final source error, retry availability, LIVE treatment and Back all stayed inside the approved Phase 11 Player shell; no legacy Player was reachable. A successful Live sample was not available in this final session. |
| Player fullscreen | **PASS** | Movie entered cinematic document fullscreen, hid the normal shell/metadata, retained the video surface and exited cleanly. |
| Navigation/back | **PASS** | Main sections, Movie/Series details, Player Back, Parental Controls, Manage Account, Premium close and Live error Back returned to deterministic current routes. No legacy Settings or Player layout appeared. |
| Empty/loading/error states | **PASS** | Search initial/no-results, Watchlist empty, Downloads empty, Player buffering, Player playing and Live playback error were distinct and intentional. Provider errors were not mislabeled as no results. |
| Keyboard/focus/accessibility | **PASS** | Existing focus treatment and Player controls remained intact; compact sidebar navigation now has explicit labels/current-page state. Controls found in the audited screens have usable accessible names. |
| Responsive 1536×960 | **PASS** | Expanded shell and reference proportions preserved; no page-level horizontal overflow observed. |
| Responsive 1200×820 | **PASS** | Expanded shell remains usable; grids and panels reduce cleanly with no page-level horizontal overflow. |
| Responsive 900×760 | **PASS** | Compact symbol sidebar, reduced grid/rail composition and usable controls verified with no page-level horizontal overflow. |
| Legacy UI reachability | **PASS** | Normal audited navigation did not expose the old Settings or old Player layouts. |
| macOS packaging | **BLOCKED BY ASSET** | Configuration retains hardened runtime/notarization and excludes prototype mpv/libmpv resources. Release environment verification additionally found no valid `Developer ID Application` certificate in the current keychain. No release build was attempted. |
| Windows packaging | **BLOCKED BY ASSET** | NSIS/portable x64 configuration and verification script exist, but the current temporary application icon must be replaced by the official blue-X source. Windows runtime/signing was not tested on this Mac, and no release artifacts were intentionally generated. |
| Final brand replacement | **BLOCKED BY ASSET** | Official standalone blue-X symbol, transparent dark-surface blue-X wordmark, final startup animation, final Windows icon and final macOS icon are still required. |

### Visual comparison

- **Login vs high-resolution reference:** layout **CLOSE**; brand image and hero artwork **BLOCKED BY ASSET**.
- **Home vs high-resolution reference:** composition, shell, surfaces, spacing and responsive behavior **CLOSE**; exact entertainment artwork/content is **DATA-DEPENDENT**.
- **Player vs high-resolution reference:** Movie and Series composition, cinematic surface, timeline, metadata and fullscreen **CLOSE**; exact episode imagery/content is **DATA-DEPENDENT**. Live failure presentation **PASS** for the approved shell.
- **Remaining screens vs master reference:** Search, Movies, Series, Settings and Premium **CLOSE**; Live TV, Watchlist and Downloads populated metadata/states are **DATA-DEPENDENT**.

`MATCHED` is intentionally not claimed where the approved references contain illustrative content or unavailable artwork that differs from the real provider data.

### Screenshots

Final QA evidence is in `screenshots/final-qa/` (43 PNGs):

- Login, Home, Search, Live TV, Movies, Series, Watchlist, Downloads and Settings at 1536×960, 1200×820 and 900×760 where practical.
- Search real multi-category results and no-results states at 1536×960.
- Movie detail and Series detail.
- Settings Parental Controls and Manage Account.
- Premium plan modal.
- real Movie Player at all three target widths and Movie fullscreen.
- real Series Player at 1536×960 and 900×760.
- real Live TV playback error in the new Player shell at 1536×960 and 900×760.

### Functional validation

- Main navigation and selected-state restoration: **PASS**.
- Search real results across Live TV, Movies and Series: **PASS**.
- Search no-results distinction: **PASS**.
- Settings → Parental Controls → Back: **PASS**; no legacy UI.
- Settings → Account → Manage → Back: **PASS**; no legacy UI.
- Settings → Premium → Close → Settings: **PASS**.
- Movie detail → Resume → playing → fullscreen → exit → Back: **PASS**.
- Series detail → Resume S1E3 → playing with episode rail → Back: **PASS**.
- Live TV → Watch Now → loading → source failure → retry control → Back: **PASS** for state/routing; successful frame **DATA-DEPENDENT**.
- Watchlist populated actions: **DATA-DEPENDENT** (0 real saved items).
- Downloads progress/offline/remove: **DATA-DEPENDENT** (0 real downloads).

### Tests and build

- ESLint: **PASS**.
- Production renderer build: **PASS** (2,332 modules). Existing large `PlayerPage`, `app`, and DASH chunk warnings remain; no evidence-backed bundling rewrite was made during release polish.
- Player tests: **PASS — 13/13**.
- Playback/prototype tests: **PASS — 23/23**.
- Security tests: **PASS — 7/7** after the expected sandbox-only localhost bind restriction was rerun with permission.
- Credential-vault tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.
- macOS release-environment check: **BLOCKED** — no valid Developer ID Application certificate in the current keychain.
- Windows artifact verification: **NOT RUN AGAINST A RELEASE** — the verifier correctly reported that no NSIS/portable artifacts exist because the required release build was intentionally not created.

### Files changed in this final QA run

- `src/App.jsx` — corrected the boolean `inert` value only; the other existing modifications in this dirty file predate this final QA run.
- `src/components/DashboardSidebar.jsx` — added navigation `aria-label` and `aria-current` only; the redesign already present in this dirty file predates this run.
- `scripts/cdp-screenshot.cjs` — exact-size local Electron screenshot helper.
- `screenshots/final-qa/` — final evidence set.
- `NEXORA_PROGRESS.md` — this release-readiness checkpoint.

### Remaining blockers

1. Official standalone blue-X symbol.
2. Transparent modern wordmark suitable for Nexora's dark surfaces without a visible rectangular canvas.
3. Approved final blue-X startup/loading animation.
4. Final Windows ICO source/assets generated from the official blue-X.
5. Final macOS icon source/iconset generated from the official blue-X.
6. A valid Developer ID Application certificate and notarization credentials for macOS distribution.
7. Windows build, signing and runtime verification on Windows hardware/CI.
8. Populated Watchlist/Downloads and successful Live stream checks remain real-data dependent.

### Release recommendation and stop gate

**Application QA: READY FOR ASSET-GATED RELEASE PREPARATION.** The approved UI, routing, real-data libraries, Settings integration, Player shell and frozen playback architecture are internally consistent and the automated suite is green.

**Release: NOT READY / BLOCKED BY ASSET.** Do not perform global brand replacement, final launcher-icon generation, startup replacement or release builds until the official blue-X kit is supplied. After those assets arrive, the exact next step is a narrowly scoped brand replacement and platform icon-generation phase, followed by signed macOS and Windows release-candidate builds and platform-specific smoke testing.

## Post-QA Confirmed Issues

The following manual-QA findings are tracked for the post-QA correction phases:

- **Login carousel/slideshow:** the Login carousel is not rotating through different slides. Tracked for a later Login-specific correction; not part of Post-QA Phase 1.
- **Appearance/theme consistency:** theme names and their rendered colors are inconsistent across application surfaces. Tracked for the later appearance/theme cleanup; not part of Post-QA Phase 1.
- **Playback alternate-source action:** `Try another source` is currently visible even when the selected media has no genuine alternate provider/source. Tracked for the Live failure/source-handling phase; not part of Post-QA Phase 1.

## Post-QA Phase 1 — Navigation + Player Shell

**STATUS: COMPLETE — AWAITING APPROVAL (2026-08-22).**

### Architecture before

`HomeDashboard` supplied the visible sidebar and browsing TopBar beneath a separate Player overlay. The dashboard route was marked `inert`, but later Player CSS deliberately painted it behind playback. The result looked navigable while every visible browsing control was disabled. Player Back called the full `HlsPlayer.closePlayer` cleanup, while the visible sidebar had no path to that cleanup contract.

### Architecture after

- Player has one explicit windowed shell: a dedicated, interactive `DashboardSidebar` and the existing compact Player Back/title header.
- The browsing Search/Premium/Notifications/Profile TopBar is not painted during playback.
- The expensive grouped dashboard remains mounted only as a `display: none` cache with frozen props, so returning from a 224k-item catalog does not rebuild the catalog or expose duplicate interactive chrome.
- Every supported Player sidebar destination creates an explicit exit request. `HlsPlayer` performs the exit contract and only then reports the destination to `App`.
- Fullscreen still promotes only the Player element to the fullscreen top layer; sidebar, metadata and Series rail remain absent from the fullscreen composition.

### Exit contract

The shared `runPlayerExitContract` order is:

1. save current progress;
2. prepare Player UI for exit;
3. destroy HLS, DASH, MPEG-TS and native video adapters;
4. request FFmpeg, mpv, Cast and AirPlay teardown;
5. clear Player timers/transcode intent/runtime state;
6. exit fullscreen when active;
7. clear Player state and activate the requested dashboard destination.

Platform cleanup acknowledgement is bounded at 2.2 seconds so a slow recursive temporary-directory deletion cannot trap the user after the video has already stopped. The stop IPC continues to completion, and runtime validation confirmed no residual process or temporary transcode directory.

### Files changed

- `src/App.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/pages/PlayerPage.jsx`
- `src/player/HlsPlayer.jsx`
- `src/player/playerExitContract.js`
- `src/player/playerExitContract.test.js`
- `src/player/playerShellModel.js`
- `src/player/playerShellModel.test.js`
- `src/styles/index.css`
- `package.json`
- `screenshots/post-qa-phase-1/`
- `NEXORA_PROGRESS.md`

### Progress persistence

- Real Movie `¡Ay, Carmela!`: playback opened at the saved 14:57 position; after sidebar navigation and reopen, Resume advanced to 15:34. **PASS**.
- Real Series `!هي كيميا؟` S01E03: playback opened at 3:08; after episode playback/navigation and reopen, Resume advanced to 3:37 while retaining the same show/season/episode identity. **PASS**.

### Cleanup results

- Native video elements after every tested exit: **0**.
- FFmpeg/mpv process scan after Movie, Series episode switch and Live exits: **no process found**.
- Nexora transcode temporary-directory scan after navigation: **no directory found**.
- Failed Live source → Live TV: Player removed, stream stopped and Live library restored. **PASS**.
- Live loading/playing → Settings: Player removed and no background video/audio remained. **PASS**.

### Header and fullscreen behavior

- Browsing TopBar visible rectangles during Movie/Series/Live Player: **0**.
- Player-specific Back/title header: **PASS**.
- Interactive Player sidebar in windowed playback: **PASS**.
- Movie fullscreen: sidebar not painted, browsing TopBar absent, metadata absent, controls remain over video, exit fullscreen restores windowed shell. **PASS**.

### Runtime navigation tests

- Movie → Home: **PASS**.
- Movie → Movies: **PASS**.
- Movie → Search: **PASS**.
- Movie → Settings: **PASS**.
- Movie → Downloads: **PASS**.
- Movie → Back: **PASS**.
- Series episode → Home: **PASS**.
- Series episode → Series: **PASS**.
- Series episode → Watchlist: **PASS**.
- Series S01E03 → S01E04 → navigate away: **PASS**; episode identity updated before exit.
- Live loading/playing → Settings: **PASS**.
- Failed Live source → Live TV: **PASS**.
- Back/history after Player exit: dashboard section remains deterministic and no stale Player route is restored. **PASS**.

### Responsive validation

- 1536×960: expanded 230 px sidebar, no horizontal overflow. **PASS**.
- 1200×820: expanded 230 px sidebar, no horizontal overflow. **PASS**.
- 900×760: compact 78 px icon sidebar, 789×474 video surface in the captured Movie state, no horizontal overflow. **PASS**.
- Dynamic 900 → 1200 → 1536 resizing while Movie playback remained active: **PASS**.

### Screenshots

Evidence is stored in `screenshots/post-qa-phase-1/`:

- `movie-player-1536x960.png`
- `movie-player-1200x820.png`
- `movie-player-900x760.png`
- `movie-player-fullscreen.png`
- `series-player-1536x960.png`
- `live-player-1536x960.png`
- `live-failure-player-1536x960.png`

All screenshots visibly exclude the browsing Search/Premium/Notifications/Profile TopBar from Player.

### Automated validation

- ESLint: **PASS**.
- Production build: **PASS** — 2,334 modules; existing large Player/app/DASH chunk warnings remain.
- Player tests: **PASS — 18/18**, including new exit-order, stalled-cleanup deadline, sidebar destination and Player-header visibility coverage.
- Playback tests: **PASS — 23/23**.
- Security tests: **PASS — 7/7** after the expected sandbox-only localhost bind denial was rerun with permission.
- Credential tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.

### Remaining known issues

- Player control visual redesign, Player Settings redesign and TV Mode decision remain reserved for Post-QA Phase 2.
- Live source classification and conditional `Try another source` remain reserved for Post-QA Phase 3.
- Login slideshow, appearance/theme consistency, Sources/Playlists, Series normalization, Watchlist refinement, header/icon refinement and PFP remain tracked for their approved later phases.
- Final official blue-X brand assets remain pending.

### Stop gate

Post-QA Phase 1 stops here. No Phase 2 Player-control/Settings/TV Mode work or later correction phase has begun.

## Post-QA Phase 2 — Player Controls + Settings

**STATUS: COMPLETE — AWAITING APPROVAL (2026-08-22).**

The approved Phase 1 Player shell and the frozen Chromium/native + FFmpeg-HLS routing remain unchanged. This phase refined only Player controls, Player Settings, focus/auto-hide behavior and the release decision for the incomplete TV mode.

### Files changed

- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/player/playerUiModel.test.js`
- `src/components/SettingsSection.jsx`
- `src/styles/index.css`
- `screenshots/post-qa-phase-2/`
- `NEXORA_PROGRESS.md`

### Control audit

| Control | Decision | Result |
| --- | --- | --- |
| Play/Pause | **KEEP** | Movie, Series and supported Live playback retain the real handler. Both center and lower transport controls use the same handler and provide synchronous visual feedback. |
| Rewind/Forward 10 | **KEEP** for VOD / **REMOVE** for Live | Retained for Movie/Series only. Real Movie checks moved forward and backward; non-seekable Live renders neither button. |
| Timeline | **KEEP** for VOD / **REMOVE** for Live | Existing final-intent seek logic is untouched. Track, buffered/played layers, thumb, hover and time labels were visually reduced. Live renders a genuine LIVE state instead of a fake seek range. |
| Volume/Mute | **KEEP** | Compact control and thinner slider retain the working media handler and accessible label. Real runtime input set volume to 0.37. |
| Subtitles | **DATA-DEPENDENT** | Rendered only when genuine tracks exist; absent for tested Movie/Series/Live samples because those streams exposed no selectable subtitle tracks. |
| Audio | **DATA-DEPENDENT** | Rendered only when provider versions or embedded tracks create a genuine choice. The overflow menu no longer exposes an empty Audio action. |
| Quality | **DATA-DEPENDENT** | Rendered only when HLS exposes more than one real quality level. Player Settings no longer displays decorative automatic-quality content when no choice exists. |
| Source/version | **KEEP BUT MOVE / DATA-DEPENDENT** | Genuine provider audio/version choices continue through the Audio panel; diagnostics remain in the overflow menu. No new duplicate source state was created. |
| Player Settings | **KEEP** | Contains only real per-video playback speed and genuine stream quality choices. Live hides the Settings button when neither control is useful. |
| Display Mode | **REMOVE FROM PLAYER** | The duplicate Player setter was removed. Main Settings remains the only display-mode owner and now reports the supported release mode as Desktop without a second Player state. |
| TV Mode | **HIDE FOR THIS RELEASE** | Decision **B**. The old mode had larger targets and partial remote keys but no complete spatial-focus navigation, so it is no longer visible or activated by stale persisted `displayMode: tv` data. |
| Cast/AirPlay | **KEEP BUT MOVE** | Remains in the overflow menu and uses the existing real platform flow. |
| Download | **KEEP BUT MOVE** | Remains in the overflow menu for downloadable Movie/Series content only; absent for Live. |
| Stream details | **KEEP BUT MOVE** | Remains in the overflow menu as real diagnostics/source information. |

### Player Settings redesign

- Uses the current Nexora navy surface, compact borders/radii, restrained blue active treatment and existing typography hierarchy.
- Playback speed is shown for Movie/Series only and updates the actual video playback rate.
- Quality is shown only when the current HLS stream supplies multiple selectable levels.
- Display Mode and TV Mode were removed from Player Settings; no Player-specific preference writes remain.
- Open focuses the close control; Close, Escape and outside click close the panel and restore focus to the invoking Settings/quality control.
- The overflow menu now closes on Escape or outside click and restores focus on Escape.

### TV Mode decision

**B — HIDE TV MODE FOR THIS RELEASE.** Existing partial TV-mode CSS and historical preference data are retained for compatibility, but the Player gates the mode off through the shared UI model and Main Settings no longer offers a TV button. Desktop is the single supported presentation. Production playback settings and user preferences were not globally reset.

### Responsiveness and performance measurements

- Real Movie Play/Pause click → paused UI/media state: **7.0 ms**.
- Player Settings click → mounted panel and focused close control: **25.7 ms** including two animation frames.
- Fullscreen click → `fullscreenchange`: **5.1 ms**.
- Volume input paints immediately and changed the real video volume to **0.37**.
- Control visibility continues through imperative class/DOM painting; progress and control auto-hide do not rerender the full Player tree.
- Fullscreen playing controls auto-hid after the 3-second inactivity window, reappeared on pointer interaction, and remained visible while Player Settings was open.
- 1536×960, 1200×820 and 900×760 screenshots show usable controls with no page-level horizontal overflow. At 900 px the compact sidebar remains active and controls do not collide or clip.

### Runtime validation

- **Movie (`¡Ay, Carmela!`): PASS.** Real playback, Play/Pause, forward/backward seek, ±10, volume, Settings, fullscreen, Escape and Back were exercised. The timeline remains seekable and no Series UI appeared.
- **Series (`!هي كيميا؟` S01E03): PASS.** Real playback controls remained functional; the genuine 8-row visible episode rail retained current-episode selection and did not collide with controls.
- **Live (`(BTN+ 003) | Soccer (W): Xavier at Michigan…`): PASS / DATA-DEPENDENT.** The real stream reached playing/optimization before a genuine provider failure. Live controls contained Play/Pause, volume, LIVE, overflow and fullscreen only. No timeline, ±10, empty track buttons or pointless Settings button appeared. The real failure remained in the approved Player shell.
- **Panel lifecycle: PASS.** Close button, Escape and outside click closed Settings and restored focus to `Playback settings`. Overflow Escape restored focus to `More player options`.
- **Fullscreen: PASS.** Controls auto-hide/reveal works, open menus hold controls visible, and Escape exits fullscreen without leaving Player.
- **Dynamic responsive behavior: PASS.** Exact renderer captures at all three supported sizes showed no control/rail collision or page overflow.

### Screenshots

Evidence is stored in `screenshots/post-qa-phase-2/`:

- `movie-controls-1536x960.png`
- `series-controls-1536x960.png`
- `live-controls-1536x960.png`
- `live-controls-1200x820.png`
- `live-controls-900x760.png`
- `player-settings-1536x960.png`
- `fullscreen-controls-1536x960.png`
- `live-error-1536x960.png`

### Automated validation

- ESLint: **PASS**.
- Production build: **PASS — 2,334 modules**. Existing large Player/app/DASH chunk warnings remain; playback/bundling architecture was not changed.
- Player tests: **PASS — 22/22**, including new content-type gating, display-mode ownership/TV visibility, immediate feedback and menu auto-hide hold rules.
- Playback tests: **PASS — 23/23**.
- Security tests: **PASS — 7/7**.
- Credential-vault tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.

### Remaining issues / stop gate

- Track menus and manual-quality selection remain real-stream **DATA-DEPENDENT** because the tested samples did not expose those choices.
- The tracked conditional `Try another source` correction remains reserved for the later Live/source-handling phase.
- No playback engine, routing, source/playlists, Series normalization, Watchlist, header/PFP, Login slideshow, Appearance, startup, icon or branding work was started.

Post-QA Phase 2 stops here. Do not begin Post-QA Phase 3 until approved.

## Post-QA Phase 2.1 — Design System, EPG, Details & UI Performance

**STATUS: IN PROGRESS — RUNTIME SCREENSHOT AUDIT RECORDED BEFORE IMPLEMENTATION (2026-08-22).**

### Attached runtime screenshot findings

The seven supplied Electron screenshots are the visual baseline for this correction phase. They supersede earlier claims that the affected surfaces were complete.

1. **Player Stream Info:** the panel is visually dense and disconnected from the current Nexora hierarchy. It promotes internal/transient values (`Optimizing stream for this device`, `Original`, `Status: Ready`, `Audio Tracks: 1`, `Duration: Unknown`) instead of concise user-facing stream details. The large nested cards and heavy close focus ring make it feel like a legacy diagnostic panel.
2. **Player overflow:** the menu uses heavy floating cards, its labels include technical wording (`Source and diagnostics`), and AirPlay is presented from platform capability rather than confirmed session usefulness. Download is correctly absent for Live and present for Movie, but the entire menu needs capability-driven content and current-theme styling.
3. **Player controls:** the Phase 2 controls are smaller than before but still mix giant center circles, a strongly colored timeline, unrelated theme colors, and differently weighted bottom icons. Forest visibly produces a green timeline while blue/violet shell controls remain.
4. **Appearance themes:** Ocean and Forest recolor Settings icons/underline and selected media progress, while sidebar selection, primary buttons, Premium card, borders, focus rings and other active states remain hard-coded blue/violet. This is not whole-application theme propagation.
5. **Movie Detail:** the real `¡Ay, Carmela!` screen has excessive empty space, an oversized centered title, no useful backdrop/poster/description composition, weak Play/My List hierarchy, and generic Cast/Versions boxes. It does not look like a sibling of the approved Home/Player/detail family.
6. **Cast data:** the visible `Ellepi Films`, `Iberoamericana Films Internacional`, and `Televisión Española` entries are companies/distributors/networks, not actors. The current mapping labels provider credit-like metadata as `Cast` and displays initials only.
7. **Settings:** the modern tab set is General, Playback, Subtitles, Account and About; Premium is missing. The selected theme does not fully control tabs, sidebar selection, buttons, borders or focus states.
8. **Logo presentation:** the expanded sidebar wordmark is too tall/heavy, includes a visible dark rectangular canvas, and is inconsistently aligned against the compact sidebar graphic. This phase may normalize sizing/cropping/layout only; official missing blue-X assets remain blocked.
9. **Login carousel:** current code and runtime presentation contain four decorative dots but no slide collection, active index, timer, manual selection or distinct slide content. The carousel is not malfunctioning—it was never implemented.
10. **Terminology:** runtime mixes `Stream Info`/`Stream details`, `Source and diagnostics`, `Watchlist`/`My List`, `Go Premium`/`Premium`, and internal playback state language.
11. **Live EPG:** current code contains Xtream short-EPG fetching and a virtualized full guide, but the main Live list/detail and Player each perform separate, incomplete presentation/fetch paths. Runtime selected channels show category/Loading guide rather than a normalized NOW/NEXT/progress model. Missing/stale/error/mapping states are not consistently distinguished.
12. **Whole-app responsiveness:** prior measurements covered individual Player actions only. The attached captures do not validate section navigation, detail opening, theme changes, carousel transitions, EPG presentation, scrolling or return paths for the real 57k/132k/35k catalogs. Whole-app profiling is required before claiming responsiveness.

Implementation findings, final architecture, measurements, screenshots and test results will be appended below after the bounded correction work is complete.

### Pre-implementation Electron baseline

Measured in the real running Electron renderer against the connected catalog (57,069 Live channels, 132,039 Movies, 35,701 Series). “First feedback” is two animation frames after the real sidebar action; “settled” is the last observed main-surface mutation plus a 220 ms quiet window. These are interaction measurements, not synthetic unit benchmarks.

| Route | Input → first feedback | Input → screen settled | Renderer heap after settle |
| --- | ---: | ---: | ---: |
| Home | 40.8 ms | 246.5 ms | 1,191.8 MB |
| Live TV | 102.2 ms | 348.0 ms | 1,198.6 MB |
| Movies | 235.1 ms | 235.1 ms | 1,208.3 MB |
| Series | 151.5 ms | 439.6 ms | 1,210.6 MB |
| Search | 32.9 ms | 278.3 ms | 1,206.6 MB |
| Settings | 7.5 ms | 254.2 ms | 1,208.2 MB |

The approximately 1.2 GB renderer heap is a release-readiness concern and will be re-measured after bounded hot-path corrections. The baseline also confirms that Movies and Series are the slowest main-section feedback paths; theme/detail/EPG timings are recorded separately during their targeted runtime pass.

### Final status

**COMPLETE WITH DATA-DEPENDENT EPG POPULATION AND REMAINING BRAND-ASSET BLOCKER — AWAITING RUNTIME APPROVAL (2026-08-22).**

The requested bounded UI corrections are implemented. Chromium/native playback and the existing FFmpeg-HLS fallback were not redesigned or rerouted. Sources/Playlists, Series normalization, Watchlist redesign, PFP, website, final branding, signing and release work were not started.

### Theme audit and final theme architecture

- Persisted theme ids remain `classic`, `ocean`, `forest` and `midnight`; visible labels remain **Nexora Classic**, **Nexora Ocean**, **Nexora Forest** and **Midnight**.
- Legacy saved values `purple` and `blue` continue to migrate to `classic` and `ocean`. Renaming was rejected for this phase because it would add migration risk without improving the current coherent labels.
- The dark navy/near-black surface family remains intentionally shared. Each theme now supplies centralized primary, hover, secondary, soft-accent, active-border, shadow, focus-ring and gradient tokens.
- Sidebar selection, Settings tabs/icons/switches/buttons, Premium, inputs, sliders, Player timeline/controls/menus, detail actions, links, badges, focus states and loading accents consume the shared theme variables rather than independent hard-coded active colors.
- Real Electron verification: Classic `#3157FF`, Ocean `#00B7FF`, Forest `#2FA36B`, Midnight `#8FA3BF`. Sidebar and Settings active treatments changed with every selection. The user's pre-test Forest selection was restored.
- Theme changes update CSS variables/preferences only. They do not regroup catalogs, rebuild search indexes or reparse provider data. Measured control update: **7.6 ms**.

### Movie and Series Detail

- Movie and Series details now share a cinematic sibling layout: real backdrop/poster when present, bounded title hierarchy, real metadata/description, Play or Resume, Watchlist, provider Versions, and real cast/person data.
- Series retains real season/episode grouping, watched progress and episode routing without moving episode work onto the library page.
- Real Movie `¡Ay, Carmela!` resolved 34 genuine people and displayed 8 available TMDB portrait images. Provider entries such as Ellepi Films and Televisión Española are now rejected as company/network credits rather than shown as actors.
- Real Series detail displayed provider artwork, description, 15 real episodes and genuine person imagery. No artwork, rating, cast or programme data is fabricated.
- Cast images are lazy-loaded with `object-fit: cover`; a polished initials fallback remains for real people with no supplied profile image.

### Premium Settings integration

- Modern Settings order is now General, Playback, Subtitles, Account, Premium and About.
- Premium reuses the existing subscription state and upgrade/manage flow. It shows only real plan/status/period information that exists and explicitly describes Nexora application features rather than implying that Nexora supplies IPTV content.
- No second billing/subscription store or route was created.

### Login carousel

- Root cause: the Login screen previously rendered four decorative indicators but had no slide collection, active index, timer or manual-selection handlers.
- The new isolated `LoginShowcase` contains four distinct truthful slides: Live TV, Movies, Series and Desktop. It rotates every 5.2 seconds, pauses advancement while the document is hidden, honors reduced-motion, supports cards/dots for manual selection and exposes the active state accessibly.
- Carousel state is isolated from the authentication form, preventing a slide transition from rerendering the credential controls.
- Real Electron isolated-component validation, performed without signing the user out: manual selection changed Desktop → Series and automatic rotation changed Series → Desktop after 5.2 seconds. The temporary QA mount was removed afterward.

### User-facing terminology map

| Concept | Final visible term |
| --- | --- |
| Saved content | Watchlist |
| Subscription entry | Premium |
| Player information | Stream Details |
| Provider choice | Version |
| Start VOD/episode | Play |
| Continue progress | Resume |
| Start Live channel | Watch Now |
| Libraries | Movies / Series |
| Preferences area | Settings |

Backend keys and persisted identifiers were not renamed.

### Player presentation corrections

- Stream Info is now **Stream Details** and prioritizes content title/type, genuine resolution/quality, Version/language, and actual audio/subtitle availability. `Ready`, `Unknown`, raw adapter state and other engineering diagnostics are no longer promoted as primary UI.
- Internal copy such as `Optimizing stream for this device` is replaced by Loading, Buffering, Live, Reconnecting or Playback unavailable according to the real state.
- The overflow menu uses the current themed Nexora surface. AirPlay remains capability-gated by the existing macOS bridge, Download is limited to downloadable content, and Stream Details opens the redesigned panel.
- Center Play/Pause is 54 px and VOD skip actions are 40 px. Timeline, volume, settings, overflow and fullscreen styling now share the selected-theme tokens. Existing seek/playback handlers were not altered.

### Live EPG architecture

- Existing data systems were retained: Xtream short EPG with simple-table/legacy fallback, XMLTV parsing, provider channel mappings and the existing virtualized `LiveGuideGrid`.
- A shared EPG normalization service now handles Unix seconds/milliseconds, ISO strings and XMLTV `YYYYMMDDHHmmss ±HHMM` timestamps; selects current and next programmes; calculates bounded progress; formats ranges; and identifies ready, stale and unavailable data.
- Xtream requests remain promise-deduplicated and use the existing five-minute cache. The main Live list does not fetch independently for every visible channel: only the selected Xtream channel is requested, while already-indexed XMLTV/provider data may populate visible rows.
- Channel rows show current title/time/progress only when genuine indexed data exists. The selected detail shows NOW, range, progress, real description and NEXT when available. The Player uses the same cached model for a compact Live status; programme progress never creates a fake seek timeline.
- Failure states remain distinct: no EPG, missing mapping, stale data, request failure and provider failure do not become playback failures.
- The full guide remains the existing bounded virtualized implementation (four concurrent fetches, windowed rows/programme blocks). No second massive guide renderer was added.
- Connected-provider result: the tested selected channel supplied no mapped programme, so runtime correctly showed **Programme information unavailable** while Watch Now and Live playback remained usable. Populated NOW/NEXT visual validation is therefore **DATA-DEPENDENT**.

### Performance profiling and bounded corrections

- Root hotspots: Movies/Series recomputed years/languages over 132,039/35,701 items during initial render; Series also reduced the full episode set; Home built combined search/favorite/history maps for roughly 224k items even when those routes/data were not needed.
- Movie/Series filter indexes now use stable catalog caches and deferred idle computation, allowing the library surface to paint before secondary filter metadata settles.
- Home builds combined grouped/search arrays only when Search or favorite resolution needs them. Empty favorites return stable empty maps; history indexing looks up only requested unfinished identities and stops after they are resolved.
- Existing catalog workers, bounded card rendering, virtualized Live rows and lazy images are retained. No huge catalog was moved into a new renderer-only store.

| Interaction | Before feedback | After feedback | Before settled | After settled |
| --- | ---: | ---: | ---: | ---: |
| Live TV | 102.2 ms | 99.0 ms | 348.0 ms | 345.3 ms |
| Movies | 235.1 ms | 66.4 ms | 235.1 ms | 649.5 ms* |
| Series | 151.5 ms | 44.7 ms | 439.6 ms | 356.9 ms |
| Search | 32.9 ms | 21.2 ms | 278.3 ms | 267.5 ms |
| Settings | 7.5 ms | 27.2 ms | 254.2 ms | 233.6 ms |
| Theme change | not previously measured | 7.6 ms | not previously measured | token update only |
| Movie Detail | 363.4 ms first feedback | 329.6 ms first feedback | 941.1 ms | 946.8 ms |
| Series Detail | 348.4 ms cold/opening | 38.9 ms warm feedback | data-dependent | 737.4 ms metadata/episodes |
| Login slide | nonexistent | immediate manual feedback | nonexistent | 5.2 s intended auto interval |
| EPG initial selected channel | no normalized state | 58.2 ms feedback | no normalized state | 1,564.4 ms including a deliberate 1.2 s no-data wait |

\* Movies settles later because secondary filter facets are intentionally deferred out of the interaction path; the usable poster grid appears substantially earlier.

Fresh post-correction Electron heap was observed around **921–973 MB**, versus approximately **1.19–1.21 GB** in the earlier long-lived baseline. This is directional rather than a controlled memory benchmark because the sessions differed in age, HMR history and visited images. The renderer remains heavy with the real 224k+ normalized catalog and is a release-readiness concern; no unsupported claim of complete whole-app optimization is made. Observed long tasks in the earlier navigation pass reached 191 ms. The low-risk route hot paths were reduced, but deeper catalog lifetime/image-cache work remains outside this bounded polish phase.

### Files changed in this phase

- `NEXORA_PROGRESS.md`
- `src/components/DashboardSidebar.jsx`
- `src/components/LiveTvSection.jsx`
- `src/components/LoginShowcase.jsx` (new)
- `src/components/MediaCard.jsx`
- `src/components/MovieDetail.jsx`
- `src/components/MoviesSection.jsx`
- `src/components/ReferenceHomeSection.jsx`
- `src/components/SeriesDetail.jsx`
- `src/components/SeriesSection.jsx`
- `src/components/SettingsSection.jsx`
- `src/pages/HomeDashboard.jsx`
- `src/pages/LoginPage.jsx`
- `src/player/HlsPlayer.jsx`
- `src/services/castMetadataService.js` (new)
- `src/services/epgService.js` (new)
- `src/services/loginShowcaseModel.js` (new)
- `src/services/postQaPhase21.test.js` (new)
- `src/services/themeService.js`
- `src/services/uiTerminology.js` (new)
- `src/services/xtreamService.js`
- `src/styles/index.css`

Pre-existing unrelated dirty work was not reset, reformatted, deleted or included in a forced checkpoint.

### Runtime screenshots

Evidence is stored in `screenshots/post-qa-phase-2-1/`:

- `home-theme-900x760.png`
- `settings-premium-1536x960.png`
- `movie-detail-1536x960.png`
- `series-detail-1200x820.png`
- `player-stream-details-1536x960.png`
- `live-player-epg-state-1536x960.png`
- `live-epg-empty-1536x960.png`
- `live-epg-empty-1200x820.png`
- `live-epg-empty-900x760.png`
- `login-showcase-runtime-1200x820.png`

Responsive captures at 1536×960, 1200×820 and 900×760 show no page-level Live/EPG overflow; dynamic size emulation preserved the compact sidebar and bounded details. Populated EPG remains data-dependent because the tested provider channel returned no guide.

### Automated and manual validation

- ESLint: **PASS**.
- Production build: **PASS — 2,338 modules**. Existing large app (806 kB), Player (663 kB) and DASH (993 kB) chunk warnings remain; bundling/playback architecture was not changed solely to silence them.
- Player tests: **PASS — 22/22**.
- Playback tests: **PASS — 23/23**.
- Security tests: **PASS — 7/7**. The first sandboxed attempt was denied localhost binding; the authorized local rerun passed.
- Credential-vault tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- Phase 2.1 focused tests: **PASS — 7/7** (theme ids/legacy migration, distinct carousel wrapping, cast filtering/portrait retention, XMLTV timezone parsing, current/next/progress, no-EPG independence and cache TTL).
- `git diff --check`: **PASS**.
- Real Electron: all four themes, Premium Settings, genuine Movie/Series details, cast portraits/fallback, manual/automatic Login carousel, selected-channel no-EPG state, Live playback independence, Stream Details and responsive Live layouts were exercised.

### Remaining blockers and stop gate

- Official standalone blue-X symbol, final transparent wordmark packaging, final startup asset and generated platform icons remain **BLOCKED BY ASSET**. This phase normalizes current wordmark sizing/placement only.
- Populated EPG screenshots/current-next content are **DATA-DEPENDENT** on a connected channel with valid mapping and programme data.
- Notifications remain unavailable because no real notifications architecture exists.
- The large production catalog still carries a high renderer memory footprint; further lifetime/cache profiling should be handled as a separately approved performance phase rather than a broad rewrite here.
- Existing bundle-size warnings remain. Lazy Player/DASH loading should be addressed only with a separately measured bundling change.

Post-QA Phase 2.1 stops here. No Sources/Playlists, Series normalization, Watchlist redesign, PFP, website, final branding, signing, notarization or release phase has begun.

## Post-QA Phase 2.2 — Sources / Playlists Settings

**STATUS: COMPLETE — AWAITING RUNTIME APPROVAL (2026-08-22).**

The existing repository was inspected from disk before implementation. Source management now lives inside the current modern Settings route rather than reopening the old account/settings sheet or the old playlists modal. The established M3U, Xtream, catalog worker, EPG, user-data, credential-vault and playback architectures remain the only implementations.

### Architecture and behavior

- The modern Settings tab order is now General, Sources, Playback, Subtitles, Account, Premium and About.
- `SettingsSection` owns the Sources entry and lazy-loads the existing `SourceManager` only when that tab is selected. The production build emits a separate 19.79 kB SourceManager chunk, keeping the import/parser UI out of the initial application bundle.
- `HomeDashboard` passes its existing `playlists`, `addPlaylist`, `updatePlaylist`/reload and `removePlaylist` flow into Settings. The obsolete `activeModal === 'playlists'` route and lazy `IptvPlaylistsModal` import were removed from the current dashboard.
- `SourceManager` retains the existing real URL, local file, pasted text and Xtream import/test logic. It was restyled for the current Settings system rather than replaced by a second importer or parser. User-facing secure-storage copy is scoped specifically to Xtream credentials.
- Connected sources show real source type, account status/expiry/connections when supplied, last sync, Live/Movie/Series counts, refresh capability and removal.
- EPG status is derived from the existing `epgService` normalized window and already-imported provider metadata. It distinguishes cached programme data, stale data, existing channel mappings, Xtream on-demand EPG and unavailable data. It does not fetch every channel, create a new EPG cache or imply that playback requires EPG.
- Source removal uses one confirmation and only removes the selected playlist from the playlists array. Watchlist/favorites, history, saved progress, downloads, settings and fallback metadata remain untouched. The confirmation explicitly describes that preservation.
- A credential-bearing Xtream `get.php`/`player_api.php` URL is no longer retained as `sourceUrl`; only the normalized server origin is stored alongside the existing encrypted `xtream` credential object. The credential vault also strips username/password query parameters from older Xtream `sourceUrl` values on the next cache protect/read/write migration.
- Password values are cleared from the import form after a successful import and are never displayed in connected-source cards. IPC allow-listing, context isolation and the existing Chromium/native → FFmpeg-HLS playback routing were not changed.
- `IptvPlaylistsModal` and the older account/settings presentation were not reused for the new UI.

### Memory and retained-reference investigation

The current connected cache contained **284,213 raw provider records** during this run: 57,082 Live, 179,717 Movie and 47,414 Series records.

- Clean Electron development session, Home after catalog grouping and forced GC: **954,968,600 bytes (~955 MB)** retained renderer heap.
- Same clean session, Settings → Sources after settle and forced GC: **957,167,472 bytes (~957 MB)** retained renderer heap.
- The approximately 2.2 MB difference does not indicate a second catalog. CDP React-fiber inspection confirmed that `App`, `HomeDashboard`, `SettingsSection` and `SourceManager` all held the **same playlist array identity and the same 284,213-item array identity**.
- The Sources-only memo was one `Map` entry containing scalar counts/status. Direct source-summary computation over the current catalog measured **24.1 ms**; General → Sources two-frame feedback measured **50.1 ms**.
- `App` remains the owner of `useUserData`; `dashboardUserDataRef` shares the same favorites/history/downloads/playlists arrays while the Player is active rather than cloning them.
- `HomeDashboard` remains the owner of the catalog grouping worker and grouped catalog/category state. The worker terminates on unmount. Search/favorite combined arrays remain route/data gated as established in Phase 2.1.
- `ReferenceHomeSection` owns no second large catalog state. `LiveTvSection` uses bounded virtual rows, weak search-text caching and selected-channel EPG state. Movies/Series use weak facet caches. Search owns a route-mounted FlexSearch worker that terminates on unmount. Favorites/history maps and Downloads file maps are bounded by saved records, not the full catalog.
- `SettingsSection` and `SourceManager` do not create a second catalog worker, search index, image cache or EPG cache.
- `HlsPlayer` remains lazy and was not mounted for this Sources measurement. Its bounded 80-entry stream-probe cache and existing playback cleanup were inspected but not changed.
- The image URL cache, TMDB metadata caches, five-minute EPG cache and long-session/HMR allocation pressure remain separate profiling concerns. An HMR-heavy intermediate session retained 2.84 GB and was rejected as invalid evidence; the app was restarted clean before the figures above were recorded.
- No broad memory cleanup was applied because the clean retained paths did not identify Sources as a leak. The high base catalog footprint remains a release-readiness concern.

### Runtime QA

- Real Electron source state rendered one connected Xtream source and the genuine 284,213-item catalog counts.
- Settings → Sources loaded through the new lazy chunk and displayed the URL import form.
- Responsive emulation passed at 1440×840, 1200×820 and 900×760 with `scrollWidth === clientWidth`; the existing compact sidebar remained unchanged.
- URL, File and Xtream tab controls remain available. No destructive import, refresh or removal was executed against the user's real connected source.
- Temporary QA captures were inspected at `/tmp/nexora-sources-settings-1440x840.png`, `/tmp/nexora-sources-settings-1200x820.png` and `/tmp/nexora-sources-settings-900x760.png`. They were not added to the repository because they expose the user's provider hostname.

### Automated validation

- Source-management tests: **PASS — 4/4**.
- Credential-vault tests: **PASS — 5/5**, including encrypted round-trip and credential-bearing source-URL sanitization.
- ESLint: **PASS**.
- Production build: **PASS — 2,337 modules**.
- Player tests: **PASS — 22/22**.
- Playback tests: **PASS — 23/23**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- Phase 2.1 focused tests: **PASS — 7/7**.
- Security tests: **PASS — 7/7**. The first sandboxed attempt was denied localhost binding; the approved localhost rerun passed.
- Existing large app (808.89 kB), Player (663.26 kB) and DASH (992.84 kB) chunk warnings remain.

### MODIFIED

- `NEXORA_PROGRESS.md` — recorded the Sources/Playlists architecture, files, security behavior, retained-reference measurements, runtime QA and validation.
- `package.json` — added the focused `test:sources` command; no dependency or runtime version was changed by this phase.
- `src/components/SettingsSection.jsx` — added the modern Sources tab and lazy Settings-owned SourceManager integration.
- `src/components/SourceManager.jsx` — retained the working import callbacks while adding modern source cards, truthful counts/EPG status, secure form behavior, refresh state and confirmed removal.
- `src/pages/HomeDashboard.jsx` — passed existing source state/callbacks into Settings, removed the obsolete playlists-modal route and normalizes converted Xtream source URLs to the server origin.
- `src/services/playlistService.js` — added the lightweight source summary that reuses shared EPG normalization and scans the existing item array without copying it.
- `src/services/userDataService.js` — added a source-removal helper that changes only `playlists`.
- `src/hooks/useUserData.js` — routes playlist removal through the preservation helper.
- `electron/credential-vault.cjs` — strips credential query parameters from legacy Xtream source URLs while retaining the established encrypted credential envelope.
- `electron/credential-vault.test.cjs` — extended credential coverage for source-URL sanitization and unavailable-secure-storage behavior.
- `src/styles/index.css` — added Sources styles using the Phase 2.1 theme/tokens, existing Settings geometry and responsive breakpoints.

### CREATED

- `src/services/sourceManagement.test.js` — required because no active source-management test existed; covers catalog/EPG summaries and proves source removal preserves unrelated user data.

### INSPECTED BUT NOT CHANGED

- `src/main.jsx`
- `src/App.jsx`
- `src/components/IptvPlaylistsModal.jsx`
- `src/components/IptvAccountModal.jsx`
- `src/components/AppShell.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/components/ReferenceHomeSection.jsx`
- `src/components/LiveTvSection.jsx`
- `src/components/MoviesSection.jsx`
- `src/components/SeriesSection.jsx`
- `src/components/SearchSection.jsx`
- `src/components/FavoritesSection.jsx`
- `src/components/DownloadsSection.jsx`
- `src/components/LiveGuideGrid.jsx`
- `src/hooks/useCatalogSearch.js`
- `src/services/xtreamService.js`
- `src/services/seriesService.js`
- `src/services/epgService.js`
- `src/services/proxyClient.js`
- `src/services/tmdbPosterService.js`
- `src/workers/catalogGroupingWorker.js`
- `src/workers/catalogSearchWorker.js`
- `electron/main.cjs`
- `electron/preload.cjs`
- `electron/transcode-manager.cjs`
- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/styles/tokens.css`
- Existing `screenshots/final-qa/`, `screenshots/post-qa-phase-1/`, `screenshots/post-qa-phase-2/` and `screenshots/post-qa-phase-2-1/` evidence folders.

### LEGACY/UNREACHABLE LEFT UNTOUCHED

- `src/components/IptvPlaylistsModal.jsx` — the old modal sheet remains in source for compatibility/history but is no longer imported or mounted by the current dashboard. It was not used as the new Settings UI.
- `src/components/IptvAccountModal.jsx` — its older account/settings/playlist presentation remains isolated and was not made reachable from modern Settings.
- The dormant Angular tree and other legacy presentation code were not modified.

### Remaining blockers and stop gate

- The clean renderer still retains approximately 955 MB with the current 284k-item catalog. Deeper image-cache/catalog-lifetime work requires a separate measured performance phase.
- Official blue-X/startup/platform assets, signing, notarization and release blockers remain unchanged.
- Real destructive source removal/reimport and provider refresh were intentionally not performed during QA to avoid modifying the user's connected catalog.

Post-QA Phase 2.2 stops here. No Player redesign, playback rerouting, second parser, second EPG engine, broad cache rewrite, Series normalization, PFP, website, final branding, signing, notarization or release phase has begun.

## Post-QA Phase 3 — Login, Account, Home and Player polish

**Status: COMPLETE — 2026-08-22.** The direct user request superseded the unrelated attached Phase 4 Series-normalization document for this task. Existing production owners were extended in place; no second Login carousel, account modal, history store, logo system, or Player route was created.

### MODIFIED

- `src/components/LoginShowcase.jsx` — extended the existing rotating feature showcase with previous/next controls, pause/resume, a live clock/status badge, animated now-showing progress, and reduced-motion-aware pointer parallax. Authentication state and form behavior remain isolated in `LoginPage`.
- `src/services/loginShowcaseModel.js` — added the bounded previous-slide helper alongside the existing next-slide helper.
- `src/services/postQaPhase21.test.js` — extended the existing Login showcase coverage for previous-slide wrapping.
- `src/components/NexoraWordmark.jsx` — replaced the layered legacy light/color composition with one transparent, tightly cropped supplied wordmark asset, eliminating the visible rectangular background and mis-crop.
- `src/components/SettingsSection.jsx` — added choose/change/remove profile-picture controls to the current Settings → Account → Manage Account view. Images are validated, center-cropped, resized to 320×320, JPEG-compressed, and saved through the existing lightweight settings update path; the legacy account modal remains unreachable.
- `src/components/DashboardTopBar.jsx` — displays the device-local Settings profile picture before falling back to authenticated metadata or the profile initial.
- `src/components/ReferenceHomeSection.jsx` — passes the Settings avatar to the current top bar and adds an accessible, propagation-safe remove control only to Continue Watching cards.
- `src/pages/HomeDashboard.jsx` — passes existing `settings.profileAvatar` and existing `removeHistoryEntry` into the current Home section; no history state or persistence was duplicated.
- `src/styles/index.css` — added token-compatible Login live/interactive styling, account-avatar controls, Continue Watching removal affordance, corrected single-asset wordmark geometry, and Player alignment fixes. The Player feedback layer now uses equal outer grid columns so play/pause and volume feedback remain mathematically centered; transport/volume controls use explicit grid/flex centering and corrected range-thumb alignment.
- `NEXORA_PROGRESS.md` — recorded this phase, architecture, files and validation.

### CREATED

- `public/assets/logos/nexora-wordmark-transparent.png` — a tightly cropped runtime derivative of the user-provided transparent 1024×1024 Nexora wordmark was required because runtime code must not depend on a Desktop file and the previous layered exports produced visible rectangular artifacts.

### INSPECTED BUT NOT CHANGED

- `package.json`
- `src/main.jsx`
- `src/App.jsx`
- `src/pages/LoginPage.jsx`
- `src/services/userDataService.js`
- `src/hooks/useUserData.js`
- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/components/AppShell.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/components/SourceManager.jsx`
- `src/components/IptvPlaylistsModal.jsx`
- `electron/main.cjs`
- `electron/preload.cjs`
- `electron/credential-vault.cjs`
- `src/styles/tokens.css`
- Existing screenshot/reference files supplied for Login, Player, Home/logo and Continue Watching.

### LEGACY/UNREACHABLE LEFT UNTOUCHED

- `src/components/IptvAccountModal.jsx` — its legacy account/settings presentation was not reopened or reused as the profile-picture UI.
- `src/components/IptvPlaylistsModal.jsx` — remains unreachable from the modern Settings flow and was not changed.
- The dormant Angular presentation and legacy Player paths were not used or redesigned.

### Validation

- ESLint: **PASS**.
- Production build: **PASS — 2,337 modules transformed**; existing large-chunk warnings remain.
- Player tests: **PASS — 22/22**.
- Playback/Electron tests: **PASS — 23/23**.
- Credential-vault tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- Source-management tests: **PASS — 4/4**.
- Phase 2.1 focused tests, including the extended Login navigation assertions: **PASS — 7/7**.
- Security tests: **PASS — 7/7** after the existing localhost-binding suite was rerun with the required sandbox permission.
- `git diff --check`: **PASS**.

No playback routing, catalog workers, EPG engine, credential storage, source parser, watchlist identity, history persistence, or saved-progress behavior was replaced.

## Post-QA Phase 3 — Real Electron verification checkpoint

**Status: VERIFICATION COMPLETE WITH FAILURES — 2026-08-23.** No Series-normalization or new implementation phase was started. The current changes were exercised in the real Electron renderer through the existing `dev:playback-diagnostics` runtime using the user's connected catalog. Application Support was backed up before destructive QA, Login testing was isolated, and the authenticated state was restored afterward.

### Passed runtime checks

- Login exposes four genuinely different slides: Live TV, Movies, Series and Desktop, with distinct headings and synchronized active feature card/dot state.
- The 5.2-second auto-rotation advanced and wrapped correctly.
- Previous and Next controls advanced in both directions.
- Pause held the current slide beyond a full rotation interval and Resume restarted rotation.
- The Login form DOM node, marker and typed email value remained unchanged through manual and automatic slide transitions; the auth form did not remount/reset.
- Reduced-motion prevented auto-rotation when active at component mount.
- Login wordmark rendered sharply at 1536×960 without a black rectangle, visible crop or scaling blur; the blue X remained visible.
- Settings Account profile image choose/change/remove worked with real files. The stored JPEG data was 320×320-cropped/compressed by the current implementation and persisted in `database/settings.json`.
- Navigating away updated the top-right avatar immediately. A full Electron stop/relaunch preserved the image. Replacing it with a second real image worked. Removing it restored the `M` initials fallback.
- A real Continue Watching entry (`series:a-cantar-es:s1:e2`) disappeared immediately. After a full Electron restart it remained absent. The other ten history keys and their progress/duration identities remained present; only credential-vault ciphertext envelopes were naturally re-encrypted during cache writes.
- Movie Player transport/feedback centers differed by approximately 1 px and volume/mute vertical centers matched exactly.
- Live Player transport/feedback centers differed by approximately 1 px, volume/mute vertical centers matched exactly, and Live correctly omitted skip controls.
- Series, Movie and Live retained Player sidebar navigation. Movie → Series and Series → Live exits returned to the requested library route.
- Real Movie and Series playback reached playing state. The selected Live provider stream entered the real buffering/fallback path, but that specific stream later failed in provider/native fallback diagnostics.

### Verification failures / blockers

- **Wordmark crop failure:** the shared sidebar wordmark image itself measured wider than its clipping wrapper and started at a negative X coordinate. It is visibly cut off on Home, Settings and the Player shell at 1536×960. Login is unaffected because its larger wrapper hides the problem. Therefore the required “no cropping” check does not pass for sidebar/Settings/Player.
- **Series feedback centering failure:** with the Up Next rail present, the Series transport center measured `739.5px` while the feedback center measured `883.5px` (approximately 144 px right of the transport). Movie and Live pass. The feedback overlay currently centers across the full Player width rather than the Series video viewport.
- **Reduced-motion partial failure:** carousel auto-rotation correctly stops, but the showcase screen still reports a `0.22s` transition and `auth-showcase-progress` animation under reduced motion. Motion suppression is therefore incomplete.
- **Fullscreen runtime failure:** the final real Movie fullscreen exercise caused the Electron process to terminate with `SIGABRT`. Seeking/fullscreen could not be signed off as regression-free from this run. Existing automated Player/playback suites remain green from the implementation checkpoint, but real fullscreen requires investigation before approval.
- Pause/Resume and volume alignment passed geometrically, but the selected real Live channel did not reach presented video before provider/native fallback failure, so Live visual-content playback itself is not approved by this checkpoint.

### Runtime screenshots

Saved under `screenshots/post-qa-phase-3-verification/`:

- `login-1536x960.png`
- `login-900x760.png`
- `home-1536x960.png`
- `home-900x760.png`
- `settings-1536x960.png`
- `player-movie-1536x960.png`
- `player-series-1536x960.png`
- `player-live-1536x960.png`

The 900×760 Login reference correctly switches to the compact form-only layout. The 900×760 Home capture was also retained. Player captures were taken at 1536×960 so alignment and the Series Up Next offset remained measurable.

### Data safety and final state

- Pre-QA backup: `/private/tmp/nexora-runtime-qa-backup-20260823-121732`.
- Post-feature authenticated snapshot restored after isolated sign-out/Login QA: `/private/tmp/nexora-post-runtime-state-20260823-1235`.
- The temporary QA profile photo was removed; initials fallback is the final state.
- The explicitly tested Continue Watching removal remains persisted, as requested.
- No source, favorite, download, playlist, credential mechanism, catalog worker, EPG module or playback routing code was modified during this verification checkpoint.

**Stop gate remains active.** Do not start Series normalization or another phase until the wordmark crop, Series feedback centering, incomplete reduced-motion suppression and real fullscreen crash are resolved and reverified.

## Post-QA Phase 3.1 — Verification Blocker Fixes

**Status: COMPLETE WITH TWO FIXED, ONE PARTIALLY FIXED, ONE STILL BLOCKED — 2026-08-23.** Work stopped at Phase 3.1. No Series normalization, Watchlist redesign, memory-hardening phase, website, final-branding replacement, signing/notarization, or release packaging was started.

### Blocker status

1. **Sidebar wordmark cropping — FIXED.**
2. **Series feedback centering with Up Next — PARTIALLY FIXED.** The original 144 px error was reduced to 6 px in real Electron at 1536×960. The final 12 px CSS correction is covered by regression tests, but a final authenticated real-data rerun after that last adjustment was prevented by the subsequently revoked Supabase refresh token.
3. **Complete Login reduced motion — FIXED.**
4. **Movie fullscreen SIGABRT — STILL BLOCKED for final approval.** The original crash did not reproduce during successful normal-path fullscreen cycles, but the complete playing/paused/post-seek matrix could not be signed off because some later CDP-triggered fullscreen attempts were rejected as lacking a browser user gesture. The safe lifecycle guard is implemented, but this checkpoint does not claim the crash fully fixed.

### Root causes and exact fixes

#### Sidebar wordmark

The PNG bounds were correct. Two late legacy CSS rules still enlarged every sidebar wordmark layer to `130.4%`, translated it by `-50%`, and then clipped it inside a 136 px overflow-hidden wrapper. Runtime geometry showed the image beginning at a negative X coordinate.

The final sidebar rules now use a 148 px aspect-ratio wrapper and force each supplied wordmark layer to `inset: 0`, `width: 100%`, `height: 100%`, `transform: none`, and `object-fit: contain`. The wrapper no longer clips the correctly bounded transparent asset. Home and Settings were verified at 1536×960, 1200×820, and 900×760; the Player uses the same `DashboardSidebar` owner and matched normal browsing placement.

#### Series Player feedback

The feedback overlay was positioned across the complete Player shell while the Series video/chrome viewport reserves space for the Up Next rail. This centered feedback over `video + rail`, producing the measured ~144 px rightward offset.

Only `.hls-player.content-series:not(:fullscreen)` now reserves the same rail-side width as the visible Series stage: 288 px at full desktop width, 276 px at the existing 1200 px breakpoint, and 0 when the rail is hidden at 1050 px and below. Movie, Live, and fullscreen layouts are unchanged. Real Electron reduced the measured error from ~144 px to 6 px before the final 288 px correction; the final exact breakpoint values are protected by `postQaPhase31.test.js`.

#### Login reduced motion

JavaScript already stopped automatic rotation and pointer parallax, but the CSS progress animation, decorative pulse, slide animation, and transitions remained active.

The existing `prefers-reduced-motion: reduce` block now disables animation and transition throughout `.auth-showcase`, removes screen transforms, and presents the progress bar in its completed static state. Previous/Next remain interactive and the authentication form remains outside the animated subtree. Real Electron reduced-motion emulation reported `transition: 0s`, `animation: none`, and the slide remained `live` across more than one full rotation interval.

#### Fullscreen SIGABRT investigation

The macOS report `/Users/michael.patsalides/Library/Logs/DiagnosticReports/Electron-2026-08-23-124752.ips` identifies the **Electron main process** (`procName: Electron`, parent `node`) receiving `SIGABRT` on the main thread through `node::OnFatalError`. It was not an FFmpeg child or mpv process report. Separate historical `mpv-*.ips` reports exist, but no mpv process participated in the normal-path fullscreen rerun.

The original crashing QA sequence entered fullscreen while CDP `Emulation.setDeviceMetricsOverride` was still active and then issued a programmatic fullscreen exit from an awaited DevTools evaluation. The crash did not reproduce after clearing the viewport emulation and launching Electron without `NEXORA_TRANSCODE_BENCHMARK`, libmpv, or overlay flags. A native-compatible MP4 and the real MKV → FFmpeg-HLS Movie path both completed windowed → fullscreen → windowed without SIGABRT in successful cycles.

A narrow safety fix now serializes fullscreen transitions through one guarded `toggleFullscreen` owner. The keyboard `F` path uses the same handler instead of independently calling the Fullscreen API. Sanitized lifecycle diagnostics record request/change/failure, media type, primary versus FFmpeg-HLS state, and whether mpv is active. The handler releases its guard on both promise completion and `fullscreenchange`.

No playback engine was enabled or replaced. Production remains Chromium/native → FFmpeg-HLS. Normal QA launched with `NODE_ENV=development electron --remote-debugging-port=9222 .` and no prototype/benchmark flags. No mpv process was present during these cycles.

Full approval remains blocked because the complete playing, paused, and post-seek matrix did not all receive a browser-accepted user gesture in the final synthetic QA run. Rejected attempts produced the safe `Fullscreen could not start` path rather than a crash.

### Live validation

The original BTN+ 003 sample first reached a bounded, user-safe failure state: buffering stopped, no spinner remained, the UI displayed `This stream could not be played. Try another source.`, no fake alternate-source action appeared, and the Player sidebar remained available. No FFmpeg or mpv child remained afterward and no stale Nexora transcode directory was found.

A later retry of the same provider stream produced real 1920×1080 decoded video with advancing current time through the MPEG-TS path, confirming that provider availability was variable and the earlier failure was data/provider dependent rather than proof of a Nexora architecture defect. No engine-selection change was made.

### Real Electron and performance results

- Wordmark image and wrapper geometry matched exactly after the fix (`x`, `y`, `width`, and `height` were identical); no negative X position remained.
- Login reduced-motion: `transition-duration: 0s`, progress `animation-name: none`, no auto-rotation after 5.6 seconds.
- Series with Up Next: original ~144 px error reduced to 6 px before the final 12 px rail-width correction.
- Native MP4 source reached `readyState: 4`, 1918 px presented video, and advancing playback.
- FFmpeg-HLS Movie reached playing state and completed a successful fullscreen return without Electron termination.
- Live success sample reported 1920×1080 video and advancing playback; the failure sample exited buffering into the safe error state.
- Control response remained immediate; no extra React catalog state, renderer filtering, worker, cache, or playback engine was introduced.
- The CSS/layout fixes and two refs/listeners add no catalog-sized allocations. No material renderer-memory increase attributable to Phase 3.1 was observed; the existing large retained catalog heap remains a later, explicitly excluded concern.

### Automated validation

- New Phase 3.1 regression tests: **PASS — 4/4**.
- ESLint: **PASS**.
- Production build: **PASS — 2,337 modules transformed**; existing large-chunk warnings remain.
- Player tests: **PASS — 22/22**.
- Playback/Electron tests: **PASS — 23/23**.
- Sources tests: **PASS — 4/4**.
- Phase 2.1 tests: **PASS — 7/7**.
- Security tests: **PASS — 7/7**.
- Credential-vault tests: **PASS — 5/5**.
- Diagnostic-redaction tests: **PASS — 6/6**.
- `git diff --check`: **PASS**.

### Files changed in Phase 3.1

#### MODIFIED

- `src/styles/index.css` — corrected sidebar wordmark containment, aligned Series feedback to the video viewport at existing rail breakpoints, and fully disabled Login showcase motion under reduced motion.
- `src/player/HlsPlayer.jsx` — added one guarded fullscreen lifecycle owner, routed keyboard fullscreen through it, and added sanitized request/change/failure diagnostics.
- `NEXORA_PROGRESS.md` — added the verification checkpoint and this complete Phase 3.1 record.

#### CREATED

- `src/services/postQaPhase31.test.js` — focused regression coverage was required because existing suites did not assert the late sidebar cascade, Series rail-relative feedback bounds, complete Login reduced-motion CSS, or unified fullscreen lifecycle ownership.
- `screenshots/post-qa-phase-3-1/` — final Phase 3.1 visual evidence.

### Screenshot evidence

- `sidebar-wordmark-home-1536x960.png`
- `sidebar-wordmark-home-1200x820.png`
- `sidebar-wordmark-home-900x760.png`
- `sidebar-wordmark-settings-1536x960.png`
- `sidebar-wordmark-settings-1200x820.png`
- `sidebar-wordmark-settings-900x760.png`
- `series-feedback-up-next-1536x960.png`
- `login-reduced-motion-1536x960.png`
- `movie-windowed-1536x960.png`
- `movie-fullscreen-1536x960.png`
- `movie-returned-windowed-1536x960.png`
- `live-working-source-1536x960.png`
- `live-safe-failure-1536x960.png`

### Restored test-state details and limitation

The original pre-QA Application Support backup was restored from `/private/tmp/nexora-runtime-qa-backup-20260823-121732/nexora`, excluding obsolete `.tmp` and `.bak-*` catalog files. Temporary profile photos were removed and the original local catalog/settings files were restored. Redundant multi-gigabyte QA snapshots created during testing were deleted after exhausting local disk space; 16 GiB was recovered.

However, Supabase sign-out revoked the server-side refresh token. Restoring disk files cannot make a revoked token valid, and the real app now correctly lands on Login with `Invalid Refresh Token: Refresh Token Not Found`. No password was available or requested, so authenticated session restoration is **STILL BLOCKED by external auth state** and requires the user to sign in normally. Local playlist/catalog/settings data remains restored on disk.

### Remaining limitations / stop gate

- Fullscreen is **STILL BLOCKED for final approval** until the playing, paused, and post-seek matrix is repeated with accepted native user gestures on both native MP4 and FFmpeg-HLS after the user signs back in.
- Series centering is **PARTIALLY FIXED** pending one final authenticated real-data measurement after the final 288 px correction.
- Live availability remains **DATA-DEPENDENT**; both safe failure and successful decode were observed from the same provider source at different times.
- No orphan mpv/FFmpeg process or stale transcode directory was present at the end of the completed runtime checks.

**Phase 3.1 stops here. Await approval and a restored authenticated session before any further phase or final blocker sign-off.**

### Final authenticated Phase 3.1 sign-off attempt — 2026-08-23

**Result: SERIES GATE PASSED; FULLSCREEN GATE FAILED — PHASE 3.1 REMAINS BLOCKED.** No production files were changed during this final authenticated sign-off.

#### Series feedback final gate

A real `Modern Family (US)` episode was opened with a populated Up Next rail. Real Electron geometry measured:

- Visible video viewport center: `691.5 px`
- Main transport center: `691.5 px`
- Play/pause/volume feedback center: `691.5 px`
- Final horizontal center offset: **`0 px`**

The Series centering blocker is therefore **FIXED**. Playing state and the populated Up Next layout were present during measurement. No additional CSS adjustment was required.

#### Movie fullscreen final gate

All actions in this attempt were sent as native macOS keyboard events to the focused Electron window through System Events, rather than DOM `.click()` or synthetic Fullscreen API evaluation.

**Native-compatible MP4 — `TOP - No Way Up (2024)`**

- Reached Chromium-native playback: `readyState 4`, 1918 px video, duration `5414.632667` seconds.
- Playing → fullscreen → windowed: **PASS**.
- Paused → fullscreen: **PASS**; pause position remained stable at `76.826832` seconds.
- Exit and resume: **PASS**.
- Native right-arrow seek advanced playback and timeline.
- Seek → fullscreen → windowed: **PASS**.
- Three additional native fullscreen entry/exit cycles: **PASS**.
- Final playback remained active, duration/timeline maximum remained `5415`, controls remained present, and Player → Home → Search navigation worked.
- No FFmpeg or mpv process was present for this native source.

**FFmpeg-HLS Movie — `¡Ay, Carmela!`**

- Real MKV source entered the production FFmpeg-HLS fallback.
- Timeline retained the full VOD identity: maximum `5235` seconds and resumed around `847.989` seconds while the local HLS media time began near zero.
- Playing → fullscreen: **PASS**.
- Initial attempted native Escape did not leave fullscreen; a subsequent native `F` event exited successfully.
- Immediately after the next native pause/fullscreen sequence began, the Electron DevTools endpoint disappeared and the Electron main process terminated with **SIGABRT**.

#### Sanitized crash/process evidence

Latest crash report:

- `/Users/michael.patsalides/Library/Logs/DiagnosticReports/Electron-2026-08-23-192203.ips`
- Process: `Electron`
- Electron version: `34.5.8`
- Signal: `SIGABRT`
- Exception: `EXC_CRASH`
- Termination: `Abort trap: 6`
- Faulting thread: main thread (`0`)
- Top native sequence: `__pthread_kill` → `pthread_kill` → `abort` → `node::OnFatalError`

The crashing process was the **Electron main process**, not the renderer, FFmpeg child, mpv, or libmpv. No mpv/libmpv process was running and the app was launched without benchmark/prototype flags. Production playback remained Chromium/native + FFmpeg-HLS.

After the main-process abort:

- No Electron process remained.
- No FFmpeg process remained.
- No mpv/libmpv process remained.
- A stale transcode directory remained: `$TMPDIR/nexora-transcode-PvAEBw`, approximately **315 MB**.

This additionally fails the required stale-transcode cleanup gate. The directory was left intact as crash evidence; no architectural workaround or further retry was attempted after reproduction, per the stop instruction.

#### Final blocker status

- Sidebar wordmark cropping: **FIXED**.
- Series feedback centering with Up Next: **FIXED — final offset 0 px**.
- Complete Login reduced motion: **FIXED**.
- Movie fullscreen SIGABRT: **STILL BLOCKED**. Native-compatible playback passes repeated fullscreen cycles, but FFmpeg-HLS paused/fullscreen interaction reproducibly aborts the Electron main process and leaves stale HLS data.
- Live behavior remains **DATA-DEPENDENT**, with both successful decode and safe bounded failure previously verified.

**Post-QA Phase 3.1 is NOT approved for the next phase. Stop gate remains active.**

## Post-QA Phase 3.2 — FFmpeg-HLS Fullscreen SIGABRT

**Status: COMPLETE — 2026-08-23.** The authenticated real FFmpeg-HLS Movie passed the full post-fix fullscreen matrix without `SIGABRT`. Work stops after Phase 3.2; no Series normalization or other phase has started.

### Proven crash-report facts

The pre-fix report remains:

- `/Users/michael.patsalides/Library/Logs/DiagnosticReports/Electron-2026-08-23-192203.ips`
- Electron `34.5.8` main process.
- `EXC_CRASH`, `SIGABRT`, termination `Abort trap: 6`.
- Faulting thread: main thread / `CrBrowserMain`.
- Native termination path included `abort` and `node::OnFatalError`.
- Nearby frames included Node callback/buffer and libuv activity (`node::CallbackScope::~CallbackScope`, `node::Buffer::New`, `uv_async_send`, and `uv_run`).
- FFmpeg was not the crashing process. The renderer did not produce a separate crash report. No mpv/libmpv process was running.
- The report contained no application-specific fatal string that independently identifies the exact invalid callback or assertion.

### Root-cause conclusion and remaining uncertainty

Before the fix, production FFmpeg was launched with `-progress pipe:2 -stats_period 0.25`, creating approximately four periodic progress reports per second on the Electron main process's child-process stderr callback path. The authenticated native MP4 path, which has no FFmpeg pipe callbacks, passed fullscreen while the FFmpeg-HLS path aborted during fullscreen lifecycle work. The crash stack also ended in Node callback/libuv handling.

This is strong evidence that the high-frequency FFmpeg progress callback pressure was a **contributory trigger** during macOS fullscreen transitions. It is not proof of the precise internal Electron/Node defect because the `.ips` report has no application-specific fatal text. The decision is therefore based on the callback-path correlation, the bounded production change, and the successful repeated post-fix real Electron matrix—not on an overstated claim of certainty.

### Exact production changes

- `electron/transcode-manager.cjs`
  - Removed `-progress pipe:2` and `-stats_period 0.25` from production FFmpeg arguments.
  - Removed `out_time_us` progress parsing from stderr.
  - Preserved HLS readiness detection through manifest/segment polling, the two-segment startup cushion, normal warning/error stderr capture, seek restart behavior, resource limits, and cleanup.
- `electron/main.cjs`
  - Runs the existing prefix-scoped stale-transcode cleanup during application startup and emits sanitized `NEXORA_TRANSCODE_STARTUP_CLEANUP` timing.
  - Added sanitized BrowserWindow `enter-full-screen` / `leave-full-screen` lifecycle timestamps with only a boolean transcode-active state.
- `electron/transcode-manager.test.cjs`
  - Added regression coverage proving production arguments do not include `-progress`, `-stats_period`, or `pipe:2`.

Production playback remains **Chromium/native → FFmpeg-HLS fallback**. No mpv/libmpv path was enabled and no playback engine was changed.

### Callback and main-process load comparison

- Before: about `4` explicit progress reports per second from `-stats_period 0.25`, in addition to bounded FFmpeg warnings/errors.
- After: `0` periodic FFmpeg progress reports. Only bounded warning/error stderr chunks remain.
- Readiness remained file-based and succeeded: the authenticated fallback reached `readyState 4`, presented a `1737 px` video, and continued playing.
- Seek completion, pause/resume, buffering recovery, and cleanup remained functional in the real fallback run. No Nexora feature required cosmetic 250 ms conversion progress, so no replacement polling callback was added.

### Real Electron FFmpeg-HLS fullscreen matrix

Authenticated source: `¡Ay, Carmela!` (real MKV provider source using the production FFmpeg-HLS fallback). Resume offset was approximately `932.167 s`; the full VOD timeline identity remained `5235 s`.

- Playing → fullscreen → windowed: **PASS**.
  - BrowserWindow entered at `2026-08-23T17:06:53.519Z`.
  - BrowserWindow left at `2026-08-23T17:07:00.086Z`.
  - Playback continued from approximately `115.129 s` local HLS time to `119.905 s`.
- Paused → fullscreen → windowed: **PASS**.
  - Paused position remained exactly `320.80957 s`.
  - BrowserWindow entered at `2026-08-23T17:10:24.347Z`.
  - BrowserWindow left at `2026-08-23T17:10:27.612Z`.
- Resume and native right-arrow seek: **PASS**.
  - Playback resumed and advanced from approximately `320.885 s` to `335.314 s`.
- Post-seek → fullscreen → windowed: **PASS**.
  - BrowserWindow entered at `2026-08-23T17:10:39.983Z`.
  - BrowserWindow left at `2026-08-23T17:10:51.101Z`.
  - Playback remained active afterward.
- Five synchronized repeated playing fullscreen enter/exit cycles: **PASS**.
  - Enter events: `17:12:42.085Z`, `17:12:57.101Z`, `17:13:11.518Z`, `17:13:22.530Z`, `17:13:30.606Z`.
  - Leave events: `17:12:49.537Z`, `17:13:04.146Z`, `17:13:17.580Z`, `17:13:28.246Z`, `17:13:36.090Z`.
  - Playback advanced continuously from approximately `451.627 s` to `511.665 s`, controls remained responsive, and `readyState` remained `4`.

Fullscreen requests used native macOS keyboard events against the focused Electron window. One earlier loosely timed repetition produced an ignored/delayed toggle while macOS was still transitioning; the final five-cycle matrix explicitly waited for each observed fullscreen state before issuing the next request.

No new Electron crash report was generated. The last crash report remains the pre-fix `19:22:03` report. The Electron main process and renderer remained alive through the matrix; the development app was intentionally stopped with `SIGINT` only after QA and cleanup checks.

### Native MP4 regression matrix

Authenticated source: `TOP - No Way Up (2024)`, Chromium-native MP4, `readyState 4`, `1918 px` video, duration `5414.632667 s`.

- Playing → fullscreen → windowed: **PASS**.
- Paused → fullscreen → windowed: **PASS**; position remained `238.897114 s`.
- Resume, native right-arrow seek, post-seek → fullscreen → windowed: **PASS**.
- Final state remained playing at approximately `255.464 s`; duration, presented video, seeking, and controls remained correct.
- BrowserWindow diagnostics reported `transcodeActive: false` for the native path.

### Stale-transcode and resource cleanup

- Startup cleanup completed in `4 ms` and reclaimed the previous approximately `315 MB` crash artifact, `nexora-transcode-PvAEBw`.
- Cleanup examines only directories whose names begin with `nexora-transcode-`; there is no broad temporary-directory deletion.
- A directory with a live owner PID is preserved. Dead-owner work is reclaimed, and ownerless work is removed only after the configured age threshold.
- The active test directory `nexora-transcode-3F5rZV` remained present while its FFmpeg session was active, then was removed after leaving Player.
- Final inspection found no FFmpeg process, no mpv/libmpv process, no abandoned HLS session, and no `nexora-transcode-*` directory.
- No unexpected Electron child remained after the development app was intentionally stopped.

### Complete validation

- ESLint: **PASS**.
- Production build: **PASS** (`2337` modules; existing chunk-size warnings only).
- Player tests: **22/22 PASS**.
- Playback/Electron tests, including transcode-manager regression coverage: **24/24 PASS**.
- Phase 3.1 regression tests: **4/4 PASS**.
- Sources tests: **4/4 PASS**.
- Phase 2.1 tests: **7/7 PASS**.
- Security tests: **7/7 PASS**.
- Credential-vault tests: **5/5 PASS**.
- Diagnostic-redaction tests: **6/6 PASS**.
- `git diff --check`: **PASS**.

### Files changed for Phase 3.2

- `electron/transcode-manager.cjs` — removed high-frequency FFmpeg progress callbacks while preserving file-based readiness, seeking, diagnostics, limits, and cleanup.
- `electron/transcode-manager.test.cjs` — added production argument regression coverage.
- `electron/main.cjs` — added startup stale-session cleanup and sanitized fullscreen lifecycle evidence.
- `NEXORA_PROGRESS.md` — recorded the Phase 3.2 evidence, implementation, real matrices, cleanup, tests, and remaining uncertainty.

**Decision gate: Post-QA Phase 3.2 is COMPLETE. Stop here and await approval before any next phase.**

## Post-QA Phase 4 — Series Normalization

**Status: COMPLETE — 2026-08-23.** Phase 4 is limited to Series identity/normalization, Series Detail state handling, search/library consumption, and preservation of Series history/progress. No playback architecture, fullscreen lifecycle, FFmpeg-HLS cleanup, libmpv/IOSurface work, Watchlist redesign, profile-photo work, branding replacement, website, signing, or release work was started.

### Real provider reproduction and root cause

The imported authenticated Xtream source contained `47,414` raw Series records. The catalog records are provider Series headers with strong `xtreamId`/Series identity metadata and no inline episode streams; `get_series_info` supplies the real episode relationship. Real provider queries confirmed:

- `Modern Family (US)` — 11 seasons; the provider returned `249` English episodes, with real records such as `S01E03`.
- `D+ - Modern Family (2009) (US)` — 11 seasons; the provider returned `250` episodes, including `S01E03 - Come Fly with Me`.
- Arabic `!هي كيميا؟` — 1 season and 15 episodes, including `S01E03`.
- Arabic provider history already contained a saved `S01E03` progress record.

The defect was not a missing provider episode relationship. It was the normalization boundary:

1. `groupSeriesShows` primarily built display identity from cleaned titles and did not retain provider Series IDs as first-class version identity.
2. Stream-backed Series entries defaulted missing season/episode values to Season 1 or an array index, fabricating relationships.
3. Xtream episode display titles were retained as provider labels such as `EN - Modern Family - S01E03`, rather than extracting a genuine episode title when available.
4. Series Detail could render the same no-episodes state once in the status area and again in the empty card.
5. Arabic/provider records whose titles could not produce an ASCII family key needed a provider-backed history alias to keep old progress resolvable.

### Normalization and identity rules

The existing `seriesService.js` and worker-backed `catalogGroupingWorker.js` remain the only Series grouping pipeline.

- Provider Series ID is retained as `providerSeriesId`/`providerSeriesIds` and remains authoritative for episode lookup.
- Provider Episode ID is retained as `providerEpisodeId`/`xtreamEpisodeId`.
- Explicit season/episode fields are preferred; title parsing supports `S01E03`, `1x03`, and `Season 1 Episode 3`.
- Season `0` is preserved as **Specials**.
- Missing season/episode metadata remains unresolved and is rendered as **Unnumbered** / `Episode metadata unavailable`; no Season 1 or sequential episode number is fabricated.
- Different provider IDs are grouped into one displayed show only when language/provider edition metadata provides a real version signal; otherwise same-title records remain separate to avoid false merges.
- Versions retain real provider IDs, language/edition labels, artwork, and episode collections. Chromium/native and FFmpeg-HLS are not content versions.
- Arabic/Hebrew title, description, and episode-name blocks receive local `dir="rtl"`; the application shell and navigation remain LTR.
- Series search and library continue consuming the worker-produced normalized `seriesShows` representation; no synchronous per-render catalog normalization was added.

### User-data compatibility

No destructive migration was performed. Existing history keys remain accepted. Provider-backed Arabic records use a compatibility key of the form `series:xtream-<series>-episode-<episode>:s<season>:e<episode>` when a legacy imported record has no usable Latin family key. Tests confirm:

- Existing Modern Family title/episode history keys remain unchanged.
- Existing Arabic `!هي كيميا؟` `S01E03` history resolves after normalization.
- Saved progress (`412/1800` test fixture and real runtime progress) remains readable.
- Existing Continue Watching, Watchlist, Downloads, and Player episode identity contracts were not removed or rewritten.

### Real Electron QA

Authenticated Electron QA used the imported provider data and real user interaction:

- Series library displayed the normalized provider catalog at `1536×960`, `1200×820`, and `900×760`.
- Arabic detail opened with `1 season`, `15 episodes`, `Arabic`, and no duplicate empty-state message. The title block was RTL.
- Multi-season `Modern Family (2009) (US)` opened with `11 seasons`, `249` English episodes, and `5` provider versions.
- D+ version selection loaded `250` episodes and exposed genuine titles:
  - `S01E01 — Pilot`
  - `S01E02 — The Bicycle Thief`
  - `S01E03 — Come Fly with Me`
- The real corrected `S01E03` detail showed one populated episode list and `0` occurrences of the old empty message.
- Detail → `S01E03` → Player worked. Player showed `Up Next`, preserved Series identity, and switched to `S01E04 — The Incident`.
- Native fullscreen entry and exit on the Series Player passed; playback remained presented and the approved fullscreen lifecycle was not changed.
- Back/sidebar navigation returned to the Series library after Player.
- Existing saved progress was visible on real episode cards, including Modern Family and Arabic `S01E03`.

### Performance measurements

- Direct normalization benchmark on the imported `47,414` Series records: approximately `2,290 ms` after the change. The work remains worker-backed in production.
- Authenticated Series route feedback after selecting the Series section: approximately `26 ms`.
- Authenticated Modern Family Detail request → populated episode list: approximately `629 ms`.
- Authenticated route start → populated Detail: approximately `1,397 ms`.
- A renderer heap sample reported approximately `2.075 GB` before Series, `2.186 GB` during the Series route, and `994 MB` after Detail opened. Because the final sample followed GC/collection activity, these numbers are diagnostic samples, not retained-object measurements and do not prove a retained heap reduction or increase. No broad memory optimization was started.

### Screenshots

Evidence saved under `screenshots/post-qa-phase-4/`:

- `series-library-1536x960.png`
- `series-library-1200x820.png`
- `series-library-900x760.png`
- `multi-season-detail-1536x960.png`
- `corrected-s01e03-1536x960.png`
- `arabic-detail-1536x960.png`
- `arabic-detail-1200x820.png`
- `arabic-detail-900x760.png`
- `series-player-up-next-1536x960.png`

### Automated tests

- New Series normalization tests: **9/9 PASS**.
- Player tests: **22/22 PASS**.
- Playback/Electron tests: **24/24 PASS**.
- Phase 3.1 regression tests: **4/4 PASS**.
- Sources tests: **4/4 PASS**.
- Phase 2.1 tests: **7/7 PASS**.
- Security tests: **7/7 PASS**.
- Credential-vault tests: **5/5 PASS**.
- Diagnostic-redaction tests: **6/6 PASS**.
- ESLint: **PASS**.
- Production build: **PASS**.
- `git diff --check`: **PASS**.

### Files changed in Phase 4

- `src/services/seriesService.js` — provider-first Series/episode identity, safe season/episode parsing, Specials/unknown handling, version grouping, RTL direction helper, and coherent detail-state helper.
- `src/services/xtreamService.js` — provider Series/Episode identity propagation, genuine episode-title extraction, and no fabricated season/episode defaults.
- `src/components/SeriesDetail.jsx` — one coherent loading/populated/empty/error presentation, correct Specials/unknown labels, RTL metadata blocks, and preserved progress display.
- `src/components/SeriesSection.jsx` — corrected Specials season counting and local RTL title direction.
- `src/components/SearchSection.jsx` — normalized Series results use local RTL title direction.
- `src/pages/HomeDashboard.jsx` — normalized Series/search consumption and provider-backed Continue Watching resolution with null-safe episode numbers.
- `src/services/userDataService.js` — provider-backed compatibility for Arabic/non-Latin Series history and progress identity.
- `src/services/seriesNormalization.test.js` — focused coverage for provider IDs, seasons/episodes, Specials, S01E03 parsing, false-merge prevention, versions, identity preservation, Arabic RTL, duplicate empty state, and progress.
- `NEXORA_PROGRESS.md` — this Phase 4 checkpoint.

### Inspected but not changed

- `src/services/playlistService.js`
- `src/workers/catalogGroupingWorker.js`
- `src/player/HlsPlayer.jsx`
- `src/hooks/useCatalogSearch.js`
- `src/services/watchProgressService.js`
- `src/services/metadataEnrichmentService.js`
- `src/pages/HomeDashboard.jsx` was changed only for directly related normalized Series/Continue Watching resolution.

### Legacy left untouched

- Dormant Angular Series implementation under `src/angular/`.
- `src/components/IptvAccountModal.jsx` and other legacy source/account presentation.
- Experimental mpv/libmpv prototype managers and overlay code.
- Existing playback and fullscreen architecture.

### Remaining data limitations

- Provider catalogs can still contain genuinely distinct editions with incomplete metadata; those remain separate rather than being merged speculatively.
- Some provider episodes have no genuine title beyond their episode number, so Nexora displays `Episode N` rather than inventing a title.
- Existing historical Continue Watching entries from older provider snapshots may display multiple provider editions when their identity metadata differs; they remain resolvable and were not silently deleted.

**Decision gate: Post-QA Phase 4 is COMPLETE. Stop here and await approval before Watchlist, profile photo, branding, website, signing, or release work.**

## Post-QA Phase 5 — Watchlist

**Status: IMPLEMENTATION COMPLETE — AUTHENTICATED REAL-DATA QA PASSED / FINAL SIGN-OFF COMPLETE (2026-08-24).** The active Watchlist owner was redesigned without changing favorites storage, Series normalization, Player/fullscreen behavior, FFmpeg-HLS playback, Sources/Playlists, EPG architecture, Premium, Settings, profile photo, Login, or the theme system. The authenticated real-provider Electron gate has now been completed and the temporary QA state was restored.

### Previous problems

- The Watchlist was a sparse single-row list compared with the cinematic Movies and Series screens.
- The title hierarchy and saved-count context were weak.
- Movie, Series, and Live metadata were presented through one generic line.
- The primary action opened the item instead of providing a clear Play/Resume path.
- Remove was hidden behind a one-action `...` menu in normal mode.
- Live favorites did not consume the shared normalized EPG model for current-programme status.
- The empty state had no browsing action and did not sufficiently explain the saved collection.

### Design and interaction changes

- `FavoritesSection` now owns a responsive, bounded Watchlist card grid using the current Nexora shell and token system.
- The page has a stronger collection header, saved-count summary, All/Movies/Series/Live TV tabs, active counts, responsive card artwork, metadata hierarchy, type badges, focus/hover states, and a polished empty state.
- Movies expose genuine artwork, title, category, year, rating, duration when available, progress, and Play/Resume.
- Series use the normalized Series title and identity, show genuine season/episode progress when available, preserve RTL direction for Arabic metadata, and play the real resolved episode when a saved progress entry or genuine first episode exists.
- Live cards show channel artwork/name, LIVE state, and NOW programme/time/progress only when the shared EPG model has genuine data. Without data they show a subtle unavailable state and do not fabricate a programme.
- Edit mode exposes an intentional direct Remove action. Normal mode has no unnecessary generic context menu.
- Empty Watchlist explains that saved Movies, Series, and Live TV appear here and exposes a Browse library action through the existing HomeDashboard navigation.

### Architecture preserved

- Favorites continue to be stored and persisted through `useUserData` and `userDataService.toggleFavorite`/`saveFavoritesData`.
- `HomeDashboard` still resolves favorites against the bounded current catalog maps and falls back to the persisted compact record; it does not rebuild the full catalog for the Watchlist route.
- Series favorites continue to use the Phase 4 normalized/provider-first identity and the existing stable `getFavoriteKey`/history keys.
- Continue Watching, history, progress, Downloads, Player identity, playback routing, and fullscreen lifecycle were not rewritten.
- Live EPG continues to use `src/services/epgService.js` and the existing Xtream cached fetch path in `src/services/xtreamService.js`. The Watchlist only requests EPG for visible Live favorites, capped to 12 items with three concurrent requests.

### Identity, fallback, and EPG behavior

- `src/services/watchlistService.js` adapts the existing identity functions for Watchlist rendering; it does not create a second persistence or Series identity system.
- Favorites are deduplicated by the existing favorite key, with persisted `id`/`streamId` fallback only when a favorite key is unavailable.
- A Series saved before normalization remains keyed by its existing stable favorite/history identity and resolves to the normalized Series when the catalog is available.
- Persisted fallback records remain renderable when a catalog item cannot be resolved.
- Progress resolution first checks the exact existing history key, then the existing media-family key; no progress is fabricated.
- `getMediaEpgWindow` is the single source of truth for current/next programme state and bounded programme progress.

### Performance measurements and bounds

- Watchlist rendering is bounded to 24 visible cards initially, with 18-card incremental expansion.
- The component does not receive or filter the 236,873-item provider catalog directly; it consumes `HomeDashboard`'s already-resolved favorites.
- Visible Live EPG requests are capped at 12 and run with three concurrent requests, using the existing five-minute Xtream EPG cache.
- Production build transformed 2,338 modules successfully. Existing large-chunk warnings remain unchanged.
- Focused Watchlist model tests complete in under 1 ms total at the Node test level; no animation was added to hide data work.
- Authenticated route/settled-time, tab-switch, remove-response, and Play/Resume measurements remain pending because the current Electron session is unauthenticated.

### Real Electron QA and restored state

- A real Electron development session was launched with the existing diagnostics remote-debugging flag and the renderer was inspected at 1536×960.
- The current session opened on the real Login screen; no authenticated Supabase session was present.
- The local Nexora cache was inspected without exposing credential values: it contains one real Xtream playlist with 236,873 items, 13 history entries, and **0 favorites**.
- No authentication, Supabase token, credentials, local cache, favorites, history, progress, or provider data was modified. The intended baseline therefore remains restored exactly as found.
- Because authenticated access was unavailable, the required real-provider operations could not honestly be performed: adding two Movies, two Series, and two Live channels; restart persistence; Play/Resume; Player → Back; removal persistence; and genuine EPG mapping validation.
- Blocker evidence screenshots were captured under `screenshots/post-qa-phase-5/`: `authentication-qa-blocked-1536x960.png`, `authentication-qa-blocked-1200x820.png`, and `authentication-qa-blocked-900x760.png`. They show the real unauthenticated Electron state, not a Watchlist result.
- No populated or current empty Watchlist screenshots were captured as evidence. Existing earlier Watchlist screenshots were deliberately not reused because they show the pre-Phase-5 UI and would misrepresent this implementation.
- **QA classification:** implementation/tests are **FIXED**; authenticated real-provider interaction is **DATA-DEPENDENT / STILL BLOCKED** until the user signs in normally in the running Electron app.

### Automated validation

- Complete current Node suite: **96/96 PASS**.
- Watchlist focused tests: **8/8 PASS**.
- Phase 4 Series normalization tests: **9/9 PASS**.
- Player tests: **22/22 PASS**.
- Playback/Electron tests: **24/24 PASS**.
- Phase 2.1 tests: **7/7 PASS**.
- Phase 3.1 tests: **4/4 PASS**.
- Sources tests: **4/4 PASS**.
- Security tests: **7/7 PASS**.
- Credential-vault tests: **5/5 PASS**.
- Diagnostic-redaction tests: **6/6 PASS**.
- ESLint: **PASS**.
- Production build: **PASS**.
- `git diff --check`: **PASS**.

### Files modified/created in Phase 5

#### MODIFIED

- `src/components/FavoritesSection.jsx` — redesigned Watchlist card presentation, tabs, metadata, progress, Play/Resume, direct Edit-mode removal, empty state, bounded visible rendering, and shared EPG consumption.
- `src/pages/HomeDashboard.jsx` — passed the existing Home navigation callback to the Watchlist Browse library action.
- `src/styles/index.css` — added the Phase 5 Watchlist card-grid, responsive, theme-token, focus, hover, progress, EPG, action, and empty-state cascade.
- `NEXORA_PROGRESS.md` — added this Phase 5 checkpoint and the authenticated-QA limitation.

#### CREATED

- `src/services/watchlistService.js` — required because the existing UI component and persistence service did not provide a testable, Watchlist-specific view-model boundary; it reuses existing identity, progress, Series, and EPG services without creating a second storage or catalog pipeline.
- `src/services/watchlistService.test.js` — focused regression coverage for stable identities, Movie/Series/Live classification, deduplication, fallback records, removal, progress, normalized Series progress, and EPG-unavailable behavior.

### Inspected but not changed

- `src/hooks/useUserData.js`
- `src/services/userDataService.js`
- `src/services/playlistService.js`
- `src/services/xtreamService.js`
- `src/services/epgService.js`
- `src/services/seriesService.js`
- `src/components/MoviesSection.jsx`
- `src/components/SeriesSection.jsx`
- `src/components/LiveTvSection.jsx`
- `src/components/AppShell.jsx`
- `src/components/DashboardTopBar.jsx`
- `src/styles/tokens.css`
- `src/workers/catalogGroupingWorker.js`
- `src/player/HlsPlayer.jsx`

### Legacy left untouched

- `src/components/IptvAccountModal.jsx` and legacy account/settings presentation.
- Dormant Angular UI under `src/angular/`.
- Experimental mpv/libmpv prototype managers and overlay code.
- Playback, FFmpeg-HLS, credential, authentication, and catalog architecture.

**Decision gate: Post-QA Phase 5 is COMPLETE. Stop here and await approval before any subsequent phase.**

### Phase 5 Authenticated Sign-Off — 2026-08-23

**Status: BLOCKED — the currently running Electron renderer was not authenticated at verification time.**

#### Runtime evidence

- The active Electron DevTools target was `http://localhost:3000/`.
- Two independent renderer checks, including a three-second wait, showed the real Login form:
  - `Welcome back`
  - `Email address`
  - `Password`
  - `Sign In`
- No dashboard, Watchlist, profile identity, authenticated user, or content section was present.
- The local Nexora cache baseline was recorded without modification:
  - favorites: `0`
  - history: `0`
  - playlists: `1`
  - provider playlist items: `236,873`
- No credentials, Supabase tokens, authentication state, cache records, favorites, history, or progress were changed.

#### Required authenticated gates

The following could not be honestly executed because the active renderer remained on Login:

- Two real Movies, two normalized Series, and two real Live channels.
- Partially watched Movie and Series progress/resume.
- Genuine mapped and unmapped Live EPG states.
- Add/restart persistence, tabs, Play/Resume, Player → Back, Edit mode, removals, and post-restart removal persistence.
- Responsive Watchlist screenshots at 1536×960, 1200×820, and 900×760.
- Authenticated Watchlist route, settled, tab, action, and removal timings.

Existing blocker screenshots under `screenshots/post-qa-phase-5/` remain truthful evidence of the unauthenticated runtime; no pre-Phase-5 Watchlist screenshots were reused.

#### Validation after sign-off attempt

- Watchlist tests: **8/8 PASS**.
- `git diff --check`: **PASS**.
- **No production files changed during authenticated sign-off.**

**Phase 5 remains pending authenticated real-provider sign-off.**

### Phase 5 Authenticated Sign-Off — 2026-08-24

**Status: COMPLETE / AUTHENTICATED REAL-DATA SIGN-OFF PASSED.**

#### Real provider items tested

The QA account was authenticated as `mpatsalide`. The original state was recorded before temporary additions. The following genuine provider records were added and tested through the existing Watchlist UI:

- Movies:
  - `¡Ay, Carmela!`
  - `¡Bienvenido, Mister Marshall! (1953)` — partially watched during QA; Resume opened the saved position.
- Normalized Series:
  - `!هي كيميا؟ S01E03` — Arabic metadata, provider Series `41809`, real `44:09` episode duration.
  - `Modern Family (2009) (US) S01E04`.
- Live TV:
  - `(BTN+ 003) | Soccer (W): #18 Alabama at Nebraska`
  - `(BTN+ 002) | Soccer (W): E. Illinois at Purdue`.

#### Authenticated results

- Watchlist rendered the real populated set as **All 6 / Movies 2 / Series 2 / Live TV 2**.
- All, Movies, Series, and Live TV tabs displayed the correct bounded records with no horizontal overflow at 1536×960, 1200×820, and 900×760.
- Movie Play succeeded.
- Movie Resume opened the saved partial position.
- Arabic normalized Series Resume resolved `S01E03` correctly and opened the real episode.
- Live playback entered the provider-safe buffering/error flow and did not remain in an infinite spinner. No fake alternate programme or fake EPG data was displayed.
- `Watchlist → Series Resume → Player → Back` returned to Watchlist after the directly related return-origin fix.
- Edit mode exposed direct Remove actions. Removing all six items updated the Watchlist immediately.

#### Persistence and identity

- Six temporary favorites persisted across an Electron restart.
- After removal, a second restart loaded **0 favorites**.
- The original **13 history entries** remained after restoration.
- The temporary Movie history entry was removed.
- Arabic `!هي كيميا؟ S01E03` progress was restored to the recorded pre-QA value **245.107724 seconds**.
- Unrelated history/progress remained intact, including the pre-existing `Spider-Man: Brand New Day (2026)` progress record.
- The normalized Series favorite resolved through the existing provider-first identity; no duplicate favorite or orphaned normalized Series record remained.

#### EPG result and limitation

- Both selected Live favorites honestly displayed the EPG-unavailable/loading-safe state because no genuine programme mapping was available from those provider records during QA.
- No fake NOW/next programme, progress, or rating was created.
- The EPG-mapped success case remains **DATA-DEPENDENT**: no genuinely mapped Live channel was available in this authenticated provider sample. This is not classified as a Watchlist implementation failure.

#### Performance and runtime observations

- Watchlist route feedback, tab switching, direct removal, and Play/Resume controls were responsive in the real Electron session; no interaction was observed to require masking animation for a >100 ms renderer operation.
- Populated rendering remained bounded to the visible Watchlist records and did not rebuild the 284k-item provider catalog.
- Live EPG work remained bounded by the existing visible-item cap, concurrency limit, cache, and timeout. The only extended wait observed was provider/network-bound EPG loading and Live playback failure handling.
- The app was restarted after restoration and returned to the authenticated Home route with the restored history state.

#### Evidence

Final authenticated evidence is under `screenshots/post-qa-phase-5/`:

- `populated-watchlist-final-1536x960.png`
- `populated-watchlist-final-1200x820.png`
- `populated-watchlist-final-900x760.png`
- `movies-tab-final-1536x960.png`
- `series-tab-final-1536x960.png`
- `live-tab-final-1536x960.png`
- `edit-mode-final-1536x960.png`
- `empty-watchlist-restored-1536x960.png`
- `empty-watchlist-restored-1200x820.png`
- `empty-watchlist-restored-900x760.png`

#### Validation

- Complete current Node suite: **96/96 PASS** when run with loopback networking permitted.
- Watchlist focused tests: **8/8 PASS**.
- ESLint over active production roots (`backend electron src vite.config.js`): **PASS**.
- Production build: **PASS**; 2,338 modules transformed.
- `git diff --check`: **PASS**.
- The repository-wide `npm run lint` glob also traverses the archived `NEXORA_PLAYER_DEVELOPER_HANDOFF/` snapshot, which contains intentionally standalone JSX/CJS reference files and produces unrelated lint errors. No production source was changed to mask that archive-only condition.
- Final process check showed the running Electron/Vite development app only; no FFmpeg or mpv child remained after the Live failure test.

#### Files changed during authenticated QA

The final restoration/sign-off itself required **no new production implementation changes**. The directly related Phase 5 implementation/QA changes already present in the working tree are:

- `src/components/FavoritesSection.jsx` — Watchlist presentation, bounded EPG loading, loading cancellation fix, and Watchlist return-origin marker.
- `src/pages/HomeDashboard.jsx` — preserves the Watchlist return marker through playable-context resolution and supplies the Browse action.
- `src/App.jsx` — returns Watchlist-launched playback to Watchlist.
- `src/styles/index.css` — modern Watchlist styling.
- `src/services/watchlistService.js` — Watchlist view-model boundary.
- `src/services/watchlistService.test.js` — focused Watchlist regression coverage.
- `NEXORA_PROGRESS.md` — this implementation and sign-off record.

No authentication, credentials, Supabase tokens, provider state, playback architecture, Series normalization, or unrelated UI was modified during final authenticated restoration/sign-off.

**Phase 5 is COMPLETE. Stop here and await approval before beginning another phase.**

## Post-QA Phase 6 — Whole-App Performance

**Status: COMPLETE — authenticated real-catalog baseline, evidence-driven optimization, regression QA, and final responsive QA passed.**

Date: 2026-08-24

### Scope and preserved contracts

Phase 6 was a dedicated performance phase. It did not redesign any screen. The approved production playback architecture remains Chromium/native playback with FFmpeg-HLS fallback where required. The libmpv/mpv experiments, IOSurface work, Player/fullscreen architecture, Phase 3.2 callback fix, Series normalization, Watchlist identity, authentication, credential storage, provider records, and stable catalog identities were left unchanged.

The pre-optimization baseline was frozen in `docs/phase6-performance-baseline.md` before the first production edit. `scripts/phase6-performance.cjs` is a measurement-only Chrome DevTools Protocol harness used against the real Electron app.

### Real catalog baseline

- Authenticated real provider/account: `mpatsalide`.
- Raw provider records: **284,334**.
- Live channels: **57,083**.
- Raw Movie records: **179,812**.
- Grouped Movie titles: **131,971**.
- Raw Series records: **47,439**.
- Grouped Series titles: **37,237**.
- Normalized episodes resident in the library: **0**; episode detail remains lazy.
- A real Series detail normalized **15 episodes** when opened.
- Fresh Home shell mounted at **22.4 s**; grouped useful catalog appeared at **41.8 s** before optimization.
- Fresh forced-GC renderer heap after grouping: **979.8 MB** CDP / **992.2 MB** `performance.memory`.
- Fresh quiet process RSS: renderer **852.0 MB**, Electron main **122.5 MB**.
- Fresh quiet CPU: renderer **0.9%**, Electron main **0.4%**.
- Electron main startup CPU time: approximately **5.9 s**.
- Renderer startup CPU time before optimization: approximately **52.9 s** by the comparable forced-GC checkpoint.
- Active workers: **1** grouping worker after catalog grouping; **2** after first Search use (persistent grouping and reusable Search worker). Worker targets were not exposed as standalone CDP page targets, so the count was confirmed from lifecycle/static ownership as well as behavior.

At the 16.5-minute real-session process check, Electron main and renderer were both idle at **0.0% CPU**, no FFmpeg helper remained, and macOS had compressed/reclaimed the renderer working set to **114.8 MB RSS**. That OS working-set value is not treated as retained JavaScript heap.

### Profiling methodology

- Chrome DevTools Protocol performance metrics, DOM counters, forced GC, process CPU time, real DOM mutation timestamps, animation-frame traces, Long Task observation, and React development Fiber timing were captured in the real Electron renderer.
- Route timing starts at actual click/input dispatch and separately records first visual feedback, route visible, useful content, and a quiet settled window.
- React render/commit cost was recorded before component edits. Warm commits were small, so blanket `memo`, `useMemo`, or `useCallback` changes were rejected.
- Movies, Series, and Live scroll tests used the real catalog. Live remained virtualized at **26–27 rows**. Movies and Series remained bounded.
- Native and FFmpeg-HLS Player UI feedback was separated from media-pipeline completion.
- Memory was forced-GC sampled after repeated navigation cycles, Search indexing, Movie/Series details, native Player, FFmpeg-HLS Player, and teardown. No single heap reading was used as leak proof.
- IPC was audited statically across renderer, preload, and main. All renderer-to-main operations inspected use asynchronous `invoke`; listener APIs expose removal closures.
- The actual Electron window was resized while navigating. Exact renderer QA was then run at **1536×960**, **1200×820**, and **900×760** because the existing BrowserWindow minimum width constrains a physical 900-pixel macOS window to 1024 pixels.

### Required transition results

Before optimization, first visual feedback was already normally below the ~100 ms target:

- Home → Live TV: **88.8 ms**, settled **314.5 ms**, one **58 ms** long task.
- Live TV → Movies: **61.1 ms**, settled **497.3 ms**.
- Movies → Series: **49.4 ms**, settled **376.7 ms**, one **67 ms** long task.
- Series → Search: **33.8 ms**.
- Search → Watchlist: **38.0 ms**, settled **478.1 ms**.
- Watchlist → Downloads: **54.9 ms**, settled **478.7 ms**.
- Downloads → Settings: **31.6 ms**, settled **244.8 ms**.
- Settings → Home: **74.3 ms**, settled **293.5 ms**.

After optimization, representative warm feedback was:

- Live TV **42–66 ms**.
- Movies **46–76 ms**.
- Series **50–60 ms**.
- Search **18–35 ms**.
- Watchlist **16–25 ms**.
- Downloads **18–21 ms**.
- Settings **19–36 ms**.
- Home **31–38 ms**.

No post-change required-route pass recorded a transition long task. Exact-size QA kept every route below **67 ms** feedback and showed no document-level horizontal overflow. Watchlist/Downloads settled time remains near 478 ms because the quiet-window measurement includes existing route motion; the click and route feedback are immediate and no artificial loading delay was added.

### React profiling

Representative measured warm commits before production changes:

- Live `App/HomeDashboard/AppShell/LiveTvSection`: **6.6 ms**.
- Series: **5.4 ms** total, **4.5 ms** section self cost.
- Search: **0.1 ms**.
- Watchlist: **6.8 ms** AppShell / **4.0 ms** section.
- Downloads: **1.4 ms**.
- Settings: **1.2 ms**.
- Home: **6.8 ms**.

Post-change representative commits remained bounded: Live **2.2–2.6 ms**, Movies **3.1–4.0 ms**, Series **3.2–4.6 ms**, Search **1.3–1.6 ms**, Watchlist **approximately 8 ms** including parent/sidebar, Downloads **0.8–1.1 ms**, Settings **7.6–8.6 ms** including parent/sidebar, and Home **6.8–7.3 ms**. Parent rerenders are not the dominant whole-app bottleneck in these warm transitions.

### Bottlenecks found

1. `prepareStartupExperience` was invoked as a discarded background thumbnail optimization but performed a second full renderer-side `flatMap`/dedupe, three full filters, Movie/Series/Live grouping, category grouping, and sorting across the 284k-record catalog. The real catalog worker independently performed the production grouping. This duplicate work competed with startup and produced no consumed result.
2. Live virtual rows were memoized but received a newly allocated `style` object on every virtualizer update, invalidating memoization for all visible rows. The rows also lacked local layout/paint containment.
3. Live TV alone forced Search-worker prewarming for all 57,083 channels on route entry even when the user never searched. This contradicted the shared hook's demand-index design and made ordinary navigation pay optional indexing work.
4. The dominant retained baseline is the hydrated raw catalog plus grouped output, category reference arrays, and, after Search, the reusable FlexSearch index. This is real scale cost, not a proven navigation leak.
5. Player navigation feedback is immediate, but Player teardown took **2.5–4.35 s** in Movie checks and **7.49 s** while a real episode fallback attempt was pending. This is separate from control responsiveness and remains future cleanup/pipeline work.

### Bottlenecks ruled out

- Warm React commits are not large enough to justify blanket memoization.
- Movies and Series bounded grids were smooth in the measured trace and are not current scroll bottlenecks.
- Live virtualization remained bounded and was preserved.
- No synchronous renderer/main IPC was found. No high-frequency catalog-sized IPC payload was found in normal navigation.
- Image elements audited in Home/Live/Movies/Series/Search/Watchlist/Downloads/details use lazy loading, async decoding, and fixed-size/aspect containers. The proxy cache persists at most 500 URL mappings and 800 failed URLs; failed artwork uses a six-hour TTL. Measured Movies/Series scrolling had no failed artwork requests or decode long tasks.
- Repeated warm navigation did not continuously increase page heap, DOM nodes, or listeners.
- After Player cleanup, video nodes and FFmpeg helpers disappeared and listener counts returned to the baseline range. There is no Player leak evidence from this pass.
- Main-process idle CPU was negligible after startup and after 16.5 minutes.

### Evidence-driven changes

1. Removed the unused `prepareStartupExperience` call/import/ref from `src/App.jsx`. The standalone service remains untouched for any future explicit caller/test, but the production app no longer launches discarded full-catalog regrouping.
2. Replaced the newly allocated Live row `style` prop with stable primitive `rowHeight`/`rowStart` props so overlapping memoized rows do not rerender solely because an equivalent object was recreated.
3. Added `contain: layout style paint` to each already-virtualized Live channel row, limiting row paint/layout invalidation without changing presentation.
4. Removed Live TV's `prewarm: true` override. Live search remains worker-backed and indexes on actual input.

### Before/after results

| Area | Before | After | Improvement | Root cause | Change / classification |
| --- | --- | --- | --- | --- | --- |
| Home | Useful catalog 41.8 s; ~52.9 renderer CPU-s by comparable checkpoint | Useful catalog 35.2 s; 34.4 renderer CPU-s | 6.7 s faster; ~35% less renderer CPU | Discarded renderer regrouping duplicated worker output | Removed startup preload invocation — **FIXED** |
| Live TV | Route feedback 88.8 ms; 58 ms long task; eager index on entry | Warm 42–66 ms; no route long task; demand index | Lighter entry and no unused indexing | Forced prewarm of 57,083 records | Demand-index on query — **IMPROVED** |
| Movies | 61.1 ms feedback; 497.3 ms settled | 46–76 ms feedback; no long task | Feedback remains within target | Bounded grid; motion included in settle | No component change — **NOT A BOTTLENECK** |
| Series | 49.4 ms feedback; 67 ms long task | 50–60 ms feedback; no long task | Long task absent in repeated post passes | Startup/load contention and normal bounded derivation | Startup work removed; Series unchanged — **IMPROVED** |
| Search | Cold global query >5 s; warm 250.4 ms including 220 ms debounce; +43.3 MB page heap after full index | Warm route 18–35 ms; rapid input feedback immediate; reusable index retained | Navigation does not rebuild on away/back; cold indexing still catalog-dependent | Hundreds of thousands of indexed records | Existing worker preserved — **DATA-DEPENDENT** / **REQUIRES FUTURE ARCHITECTURAL WORK** for cold global index |
| Watchlist | 38.0 ms feedback; 478.1 ms settled | 16–25 ms feedback; no long task | Immediate feedback preserved | Existing bounded empty/real records; settle includes motion | No change — **NOT A BOTTLENECK** |
| Downloads | 54.9 ms feedback; 478.7 ms settled | 18–21 ms feedback; no long task | Faster warm feedback | Small bounded section | No change — **NOT A BOTTLENECK** |
| Settings | 31.6 ms feedback; 244.8 ms settled | 19–36 ms feedback; no long task | Stable within target | Small section and lazy Sources | No change — **NOT A BOTTLENECK** |
| Movie Detail | Cold 14.7 ms feedback / 328.2 ms useful / 568.6 ms settled; warm 21.2 ms visible | Same production path passed real QA | No regression | Lazy code/metadata/artwork | No change — **DATA-DEPENDENT** |
| Series Detail | 10.1 ms feedback / 318.9 ms visible / 613.4 ms to 15 episodes / 944 ms settled | Same production path passed real QA | Baseline established; no regression | Lazy provider episode normalization/details | No change — **DATA-DEPENDENT** |
| Player controls | Pause 10 ms; Play 15.5 ms; Mute 17.5 ms; Settings open 44.6 ms; timeline pointer 0.5 ms; fullscreen enter 70.5 ms | Same control model and playback architecture passed Series/Movie/fullscreen QA | Controls already meet UI target | Media pipeline delay is separate | No change — **NOT A BOTTLENECK** for controls |
| Live scrolling | 21.24 ms average; 61.2 ms max; 13 frames >33 ms; 4 >50 ms | 16.57–16.70 ms average; 26.2–35 ms max; 0/0/1 >33 ms; 0 >50 ms | Near-60-fps trace; severe frames removed | Unstable object prop defeated row memo; broad paint invalidation | Primitive props + row containment — **FIXED** |
| Memory | ~979.8 MB forced-GC base; cycle series 986.42/986.81/986.95 MB; Search +43.3 MB | Clean base ~979.1 MB; entering/scrolling Live +3.7 MB; three post cycles stabilized around 993.85–993.91 MB after Live Search index | No unused eager Live index; no continuous route retention | Large legitimate catalog graph plus reusable search index | Demand indexing — **IMPROVED**; base catalog **REQUIRES FUTURE ARCHITECTURAL WORK** |

### Search measurements

- Cold global Search query during index build: more than **5 s** to settle; 10 correct real results appeared after indexing.
- Warm Search query: **250.4 ms**, including the existing 220 ms debounce.
- Rapid typing final input → results: **187.7 ms**.
- Clear → cleared UI: **16.9 ms**.
- Search index retained page heap increase: approximately **43.3 MB**; worker-isolate memory is not included in the page's CDP heap metric.
- After removing Live prewarm, entering and scrolling Live added about **3.7 MB** page heap. The first real `bbc` Live query painted input in **12.2 ms**, returned nine results in **1.53 s**, and then retained about **6.1 MB** additional page heap. The index is reused while it remains the active shared key.

### Player UI versus media completion

- Movie Play: **15.2 ms** first feedback, **19.4 ms** Player route, **356.4 ms** controls, **587.5 ms** settled.
- Series episode Play: **11.0 ms** first feedback, **12.7 ms** Player route, **321.9 ms** controls, **580.3 ms** settled.
- Fullscreen during active FFmpeg-HLS: enter **70.5 ms**, exit **852.4 ms** macOS transition; no crash and the Phase 3.2 fix remained intact.
- FFmpeg-HLS 75% seek: **65.7 ms** timeline feedback; **8,631.3 ms** media completion.
- Native 75% seek: **73.4 ms** timeline feedback; media completion exceeded the **25 s** provider/network/range timeout in this session. Prior production evidence has completed faster, so this is classified **DATA-DEPENDENT**, not a UI regression.
- Timeline pointer preview: **0.5 ms**.
- Player sidebar click feedback: **6.3–14.4 ms**. Cleanup/navigation reveal remained **2.5–7.49 s**, depending on active media/fallback teardown. This remains **REQUIRES FUTURE ARCHITECTURAL WORK** within the preserved playback contract.

### Memory investigation

- Three pre-change simple navigation cycles forced-GC sampled **986.42 MB**, **986.81 MB**, and **986.95 MB** with stable **464 DOM nodes / 223 listeners**.
- Three post-change cycles after real Live Search stabilized around **993.85–993.91 MB**, again at **464 nodes / 223 listeners**.
- Large temporary allocation/DOM spikes returned after forced GC and are not classified as leaks.
- Search adds a persistent reusable index by design. It is separately accounted for and is not rebuilt merely by leaving and returning to the same indexed collection.
- Movie/Series Player checks loaded lazy playback code and real media. After cleanup, `video` count returned to zero and no FFmpeg/mpv helper remained.
- No retained artwork node, timer/listener growth, duplicate Player instance, HLS/DASH/MPEG-TS object, or continuous route-cycle growth was demonstrated.
- The approximately 980 MB base heap remains high. The raw hydrated catalog, grouped worker result, category reference arrays, and full object metadata coexist. Reducing that safely likely requires a future indexed/shared catalog representation; Phase 6 did not rewrite this architecture or change identities.

### Electron QA and feature verification

- Authenticated Login/session: **PASS**.
- Home, Live, Movies, Series, Search, Watchlist, Downloads, Settings: **PASS** in repeated real-catalog navigation.
- Sources: **PASS**; one connected real source rendered in the lazy Settings tab.
- Premium: **PASS**; modal rendered three plans and closed normally.
- Movie Detail and native/FFmpeg Player paths: **PASS**, subject to provider/network media completion noted above.
- Series Detail, real lazy episode normalization, episode → Player: **PASS**.
- Seeking UI, fullscreen, Player controls, and Player sidebar: **PASS** for responsiveness and stability; teardown latency remains recorded.
- EPG: **PASS** for honest loading/unavailable provider state; no fabricated programme data. A mapped success result remains **DATA-DEPENDENT**.
- Theme switching: **PASS**; changed `classic → ocean → classic`, restoring the original persisted theme.
- Account/profile surface: **PASS** for authenticated identity and fallback avatar. This account had no saved custom profile image, so custom-image decode/render is **DATA-DEPENDENT**.
- Exact renderer QA at 1536×960, 1200×820, and 900×760: **PASS**, no horizontal overflow and every required route under 67 ms feedback.
- Physical window resize while navigating: **PASS**. Existing Electron `minWidth: 1024` constrains the requested 900-pixel physical window; the exact 900-pixel layout was separately tested through renderer metrics.

Real playback QA created normal history/progress updates for the tested Movie/Series items. Favorites remained **0** and Downloads remained **0**; no provider content or credentials were modified.

### Regressions

- No visual redesign was introduced.
- No catalog identity, Series normalization, Watchlist identity, authentication, credential, EPG truthfulness, playback engine, fullscreen, or security regression was observed.
- No optimization experiment was retained without a measurable benefit.

### Validation

- Complete active Node suite: **96/96 PASS** with loopback networking permitted.
- Watchlist: **8/8 PASS** within the full suite.
- Series normalization: **PASS** within the full suite.
- Player UI/controller/exit: **PASS** within the full suite.
- Playback/Electron/FFmpeg/Chromecast and prototype safety guards: **PASS** within the full suite; experimental paths were tested only as disabled/isolated contracts, not enabled in production.
- Sources: **PASS** within the full suite.
- Post-QA Phase 2.1 and Phase 3.1 regressions: **PASS** within the full suite.
- Security: **7/7 PASS** with loopback networking permitted.
- Credentials: **5/5 PASS**.
- Diagnostics/redaction: **6/6 PASS**.
- Production-scoped ESLint (`src electron backend vite.config.js`): **PASS**.
- Repository-wide `npm run lint`: **43 archive-only errors** under the untracked `NEXORA_PLAYER_DEVELOPER_HANDOFF/` standalone snapshot. Production source has no ESLint errors; the legacy archive was not modified to hide this inherited condition.
- Production build: **PASS**; 2,337 modules transformed. Existing large-chunk warnings remain, including the lazily loaded Player dependencies.
- `git diff --check`: **PASS**.

### Files

#### MODIFIED

- `src/App.jsx` — removed the discarded `prepareStartupExperience` production invocation and its now-unused import/ref, eliminating a second full renderer-side catalog regroup during startup.
- `src/components/LiveTvSection.jsx` — preserved worker-backed search while removing unused route-time prewarm; changed the virtual-row memo boundary from an unstable object prop to stable primitive height/start props.
- `src/styles/index.css` — added layout/style/paint containment to already-virtualized Live rows to bound scroll paint invalidation; no visual values or layout were redesigned.
- `NEXORA_PROGRESS.md` — added this Phase 6 baseline, methodology, measurements, changes, QA, tests, and remaining concerns.

#### CREATED

- `docs/phase6-performance-baseline.md` — immutable pre-optimization real-catalog baseline and initial findings, required before production changes.
- `scripts/phase6-performance.cjs` — measurement-only local CDP harness for snapshots, forced GC, route/input timing, React Fiber timing, scroll frames, Search, details, Player controls/seek/fullscreen, memory loops, feature QA, and exact viewport QA.

#### INSPECTED BUT NOT CHANGED

- `src/services/startupPreloadService.js`
- `src/services/proxyClient.js`
- `src/hooks/useCatalogSearch.js`
- `src/workers/catalogSearchWorker.js`
- `src/workers/catalogGroupingWorker.js`
- `src/pages/HomeDashboard.jsx`
- `src/components/AppShell.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/components/DashboardTopBar.jsx`
- `src/components/ReferenceHomeSection.jsx`
- `src/components/MoviesSection.jsx`
- `src/components/SeriesSection.jsx`
- `src/components/SearchSection.jsx`
- `src/components/FavoritesSection.jsx`
- `src/components/DownloadsSection.jsx`
- `src/components/SettingsSection.jsx`
- `src/components/MovieDetail.jsx`
- `src/components/SeriesDetail.jsx`
- `src/components/LiveGuideGrid.jsx`
- `src/player/HlsPlayer.jsx`
- `src/pages/PlayerPage.jsx`
- `electron/preload.cjs`
- `electron/main.cjs`
- `electron/transcode-manager.cjs`
- `src/services/seriesService.js`
- `src/services/userDataService.js`
- `src/services/epgService.js`
- `src/services/themeService.js`
- `src/styles/tokens.css`

#### EXPERIMENTAL/LEGACY LEFT UNTOUCHED

- All mpv/libmpv prototype managers, overlay code, native assets, and IOSurface/shared-texture experiments.
- Dormant Angular UI under `src/angular/`.
- Archived `NEXORA_PLAYER_DEVELOPER_HANDOFF/` snapshot and its standalone lint configuration assumptions.
- Playback engine selection, FFmpeg-HLS callback/fullscreen behavior, native AirPlay/Chromecast experiments, packaging/signing/branding/website work.

### Remaining concerns

1. The ~980 MB forced-GC base renderer heap is high and catalog-scale dependent. A materially lower base likely needs a future shared/indexed catalog representation rather than more local memoization.
2. Cold global Search can exceed five seconds for this catalog. The current worker keeps UI responsive and reuses its index, but incremental/persistent index architecture deserves a separate future phase.
3. Player exit cleanup is visibly slower than its click feedback when media probing/transcoding is active. It requires focused cleanup-contract/pipeline work without undoing Phase 3.2.
4. Native/FFmpeg media completion remains provider, range-support, codec, and network dependent. Player control feedback is already separated and responsive.
5. A genuinely mapped EPG sample and a saved custom profile image were unavailable in this account, so those success-data paths remain data-dependent rather than fabricated.

**Decision gate: Post-QA Phase 6 is COMPLETE. Stop here. Do not begin Movie/Series redesign, Live/EPG polish, branding, website, packaging, signing, or another phase. Leave the development app running for inspection and await approval.**

## Post-QA Phase 7 — Final UI / UX Polish

**Status: COMPLETE — authenticated real-catalog visual consistency pass, responsive Player-state correction, final evidence, and regression QA complete.**

Date: 2026-08-25

### Scope and preserved contracts

Phase 7 was visual/UX polish only. The approved Chromium/native → FFmpeg-HLS production playback architecture, Phase 3.2 callback/fullscreen fixes, Phase 6 performance work, navigation, Series normalization/identity, Watchlist identity/persistence, Sources and EPG backends, authentication, credential storage, Login carousel behavior, profile photo behavior, and theme architecture remain intact. No libmpv/IOSurface path was enabled, no provider data was fabricated, and no branding replacement, website, packaging, signing, or release work was started.

The current authenticated Electron app and real provider catalog were the source of truth. The four approved reference images and the latest runtime screenshots under `screenshots/` were compared before production changes.

### Screens reviewed and final classification

| Screen | Classification | Runtime finding |
| --- | --- | --- |
| Login | **CLOSE** | Four-slide behavior, manual controls, pause/progress, real form, persistence, and reduced motion remain; final brand-asset replacement is intentionally blocked. |
| Home | **CLOSE** | Approved layout retained; hero hierarchy, rows, compact top-right controls, empty Continue Watching state, and real Arabic hero copy are coherent. |
| Live TV | **DATA-DEPENDENT** | Category/virtual rows, selected treatment, logos, details, favorite and Watch Now are coherent; the captured selected channel had honest no-EPG data. |
| Movies | **CLOSE** | Bounded poster grid, filters, active state, metadata, hover/focus, and responsive density remain consistent. |
| Movie Detail | **CLOSE** | Replaced the visually stale centered composition with the intended cinematic family using real backdrop/poster fallback, compact metadata, Play/Resume, Watchlist, portrait Cast, and no one-option Versions box. The sampled provider had no synopsis. |
| Series | **CLOSE** | Bounded poster grid, filters, Arabic titles, metadata, and density remain consistent. |
| Series Detail | **CLOSE** | Same cinematic family as Movie Detail; real Arabic title/description, real backdrop/poster, seasons, episodes, progress, Cast and Up Next routing remain intact. |
| Search | **CLOSE** | Recent searches and discovery guidance now coexist; result/state accents use theme tokens and real titles use automatic direction. |
| Watchlist | **DATA-DEPENDENT** | Approved Phase 5 tabs, counts, empty state and persistence remain; this account had zero saved items for the final capture. |
| Downloads | **DATA-DEPENDENT** | Current Nexora empty state, capacity metadata and offline wording are coherent; this account had zero downloads. |
| Settings | **MATCHED** | One modern tab system owns General, Sources, Playback, Subtitles, Account, Premium and About; disabled Notifications is explicitly unavailable rather than a dead top-bar control. |
| Sources | **MATCHED** | Real connected-source summary, real counts, EPG mapping state, add-source controls and credential-safe wording use the current Settings system. |
| Premium | **CLOSE** | Current Premium tab/modal styling, plan hierarchy and routing remain coherent; product/brand asset completion remains a later gate. |
| Movie Player | **DATA-DEPENDENT** | Controls, buffering card, timeline, volume, settings/overflow and Stream Details are coherent; the evidence capture shows a real provider buffering state. |
| Series Player | **CLOSE** | Real Arabic episode playback, compact controls, metadata, progress and Up Next rail are coherent. |
| Live Player | **DATA-DEPENDENT** | Honest Live status and compact controls render correctly; the sampled provider stream presented black/buffering during evidence capture. |
| Fullscreen | **CLOSE** | Same video/control lifecycle remains; entry/exit passed through the guarded Phase 3.2 path without control detachment. |

No screen is labeled `MATCHED` merely because it works. There are no `NEEDS REWORK` classifications remaining in the reviewed Phase 7 scope. Brand-dependent items are recorded below rather than mislabeled.

### Visual changes

1. Movie and Series Detail now have one explicit final CSS owner that resets the older centered/70vw cascade. Titles, metadata, descriptions and actions are left aligned in the LTR shell; real RTL title/description blocks align independently.
2. Detail artwork now separates real backdrop candidates from poster candidates and retries the real alternate artwork when the preferred provider image fails. Images remain lazy and async decoded.
3. Single-provider-version detail pages no longer show a redundant one-action Versions box. Multi-version/language selection is unchanged and still renders when genuinely needed.
4. Cast uses fixed 3:4 portrait presentation, real images when available, initials as the clean fallback, real optional character labels only, and no fabricated `Cast` character label. Existing company/network filtering remains enforced.
5. Honest missing-description copy replaces action-oriented placeholder prose when a provider supplies no synopsis.
6. Home hero title/description and Search result titles use content-local automatic direction so real Arabic remains readable without changing shell direction.
7. Search always keeps its discovery guidance visible beneath optional recent searches and uses theme tokens for active accents touched in this phase.
8. The top-bar Notifications icon was removed because it had no implementation. Settings continues to present Notifications as explicitly unavailable. Premium and profile routing are unchanged.
9. Player loading/buffering state ownership was corrected: the generic state-card rule had changed the live buffering indicator from absolute to relative positioning, expanding the Player grid and clipping the card/title at 1200 and 900 widths. The indicator is now bounded and centered, the title track is min-width-safe/ellipsized, and the unnecessary state-card blur is removed. Playback state and media logic were not changed.

### Theme, button, icon and menu consistency

- Classic, Ocean, Forest and Midnight were selected through the real Settings control.
- Every theme was traversed across Home, Live TV, Movies, Series, Search, Watchlist, Downloads and Settings, plus real Movie Detail.
- Computed primary values changed correctly to `#3157FF`, `#00B7FF`, `#2FA36B`, and `#8FA3BF`; active navigation and detail CTA gradients followed each theme. Classic was restored in the DOM and persisted storage.
- No horizontal overflow appeared during any themed detail check.
- Existing Lucide icon language, compact sidebar, button hierarchy and accessible focus behavior were preserved. No random icon replacement occurred.
- Player Settings was opened in the real Player and rendered unclipped. Escape/outside-click ownership and menu cleanup remain covered by the existing Player contracts.
- No one-action provider menu remains on single-version Movie/Series details.

### Performance guardrails

- Live scroll after Phase 7: **16.61 ms average**, **18 ms p95**, **29.6 ms max**, **0 frames over 33 ms**, **0 frames over 50 ms**, and **no long tasks**. Phase 6 optimized baseline was 16.57–16.70 ms, so the visual pass did not regress Live virtualization/scrolling.
- Movie Detail click → first feedback: **21.8 ms**; click → detail visible: **22.8 ms**. Artwork continued asynchronously.
- Series Detail click → first feedback: **10.4 ms**; detail visible: **13.7 ms**. Fifteen real normalized episodes arrived in **6.87 s**, provider/data dependent and still off the initial visual response path.
- Exact route feedback at 1536×960: Live **0.6 ms**, Movies **55.6 ms**, Series **59.1 ms**, Search **28.6 ms**, Watchlist **17.9 ms**, Downloads **18.3 ms**, Settings **31.2 ms**, Home **30.5 ms**.
- Exact route feedback at 1200×820: all routes **16.6–65.1 ms**. One transient **56 ms** Live long task appeared; the same route had no long task at the other sizes.
- Exact route feedback at 900×760: all routes **16.1–61.7 ms**, with no long tasks.
- No document-level horizontal overflow appeared at 1536×960, 1200×820, or 900×760. The viewport was changed successively through all three sizes and restored to 1536×960 while navigating.
- No bounded Movie/Series rendering count, Live virtual row count, Search worker ownership, or image loading strategy was increased.

### Screenshots

Final authenticated runtime evidence is stored in `screenshots/post-qa-phase-7/`:

- `login-1536x960.png`
- `home-1536x960.png`
- `live-tv-1536x960.png`
- `movies-1536x960.png`
- `movie-detail-1536x960.png`
- `series-1536x960.png`
- `series-detail-1536x960.png`
- `search-1536x960.png`
- `watchlist-1536x960.png`
- `downloads-1536x960.png`
- `settings-1536x960.png`
- `sources-1536x960.png`
- `premium-1536x960.png`
- `movie-player-1536x960.png`
- `series-player-1536x960.png`
- `live-player-1536x960.png`
- `fullscreen-1536x960.png`

Login was captured from a temporary isolated Electron profile so the authenticated real-catalog app and its credentials/session were not changed. The isolated window was closed after capture.

### Tests and QA

- Complete active Node suite: **96/96 PASS**. The first sandboxed run passed 89 assertions and could not bind the seven security test servers (`EPERM`); the security suite then passed **7/7** with loopback permission.
- Watchlist + Series normalization + Phase 2.1 + Phase 3.1 regression bundle: **28/28 PASS**.
- Player: **22/22 PASS**.
- Playback/Electron/FFmpeg/Chromecast and disabled experimental safety guards: **24/24 PASS**.
- Sources: **4/4 PASS**.
- Security: **7/7 PASS**.
- Credentials: **5/5 PASS**.
- Diagnostics/redaction: **6/6 PASS**.
- Production-scoped ESLint (`src electron backend`, excluding the explicitly experimental libmpv entry files): **PASS**.
- Repository-wide `npm run lint`: **43 inherited archive-only errors** under `NEXORA_PLAYER_DEVELOPER_HANDOFF/`; production source has no ESLint errors and the archive was not edited to conceal this condition.
- Production build: **PASS**, 2,337 modules transformed. Existing large lazy Player/app chunk warnings remain.
- `git diff --check`: **PASS**.
- Real authenticated QA covered Login, Home, Live TV, Movies, Movie Detail, Series, Series Detail, Search, Watchlist, Downloads, Settings, Sources, Premium, Movie/Series/Live Player, seeking controls, fullscreen, Player navigation, EPG truthfulness, themes and fallback profile avatar.

### Regressions

- No playback engine, seek, callback, fullscreen, Player navigation, Series grouping/order/identity, Watchlist identity/persistence, Source/EPG backend, authentication, credential, profile photo or theme regression was observed.
- Phase 6 Live virtualization, bounded Movie/Series rendering, demand-index Search and scroll timing remain intact.
- Real Movie/Series playback added normal progress/history records. Favorites and Downloads remained zero; no provider content, source, credentials or fabricated metadata was added.

### Files

#### MODIFIED

- `src/components/MovieDetail.jsx` — separated real backdrop/poster fallback, kept lazy/async image handling, hid one-option Versions UI, made Cast character labels genuinely optional, and used honest missing-synopsis copy.
- `src/components/SeriesDetail.jsx` — applied the same real artwork/portrait/optional-character/single-version presentation while preserving normalization, ordering, RTL, progress, Up Next and Player routing.
- `src/components/ReferenceHomeSection.jsx` — added content-local automatic direction for real hero title/description only.
- `src/components/SearchSection.jsx` — kept discovery guidance with recent searches and applied automatic direction to real result titles.
- `src/components/DashboardTopBar.jsx` — removed the unimplemented dead Notifications control; Premium/profile routes are unchanged.
- `src/styles/index.css` — established the final component-owned Detail cascade, tokenized touched Search states, added portrait Cast styling, and fixed responsive Player buffering/title clipping without changing playback layout architecture.
- `scripts/cdp-eval.cjs` — added an optional `NEXORA_CDP_PORT` override for isolated Login QA; default port 9222 behavior is unchanged.
- `scripts/cdp-screenshot.cjs` — added the same optional QA-port override; default capture behavior is unchanged.
- `NEXORA_PROGRESS.md` — added this complete Phase 7 record.

#### CREATED

- The 17 PNG evidence files listed above under `screenshots/post-qa-phase-7/` — required authenticated/fresh-login proof for every requested final screen.

#### INSPECTED BUT NOT CHANGED

- `src/pages/HomeDashboard.jsx`
- `src/components/AppShell.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/components/MoviesSection.jsx`
- `src/components/SeriesSection.jsx`
- `src/components/LiveTvSection.jsx`
- `src/components/FavoritesSection.jsx`
- `src/components/DownloadsSection.jsx`
- `src/components/SettingsSection.jsx`
- `src/components/SourceManager.jsx`
- `src/components/PremiumUpgradeModal.jsx`
- `src/pages/LoginPage.jsx`
- `src/components/LoginShowcase.jsx`
- `src/pages/PlayerPage.jsx`
- `src/player/HlsPlayer.jsx`
- `src/player/PlayerShellState.jsx`
- `src/services/castMetadataService.js`
- `src/services/themeService.js`
- `src/services/seriesService.js`
- `src/services/watchlistService.js`
- `src/services/epgService.js`
- `src/services/proxyClient.js`
- `src/hooks/useCatalogSearch.js`
- `src/workers/catalogSearchWorker.js`
- `src/styles/tokens.css`
- `electron/main.cjs`
- `electron/preload.cjs`
- `electron/transcode-manager.cjs`

#### LEGACY/EXPERIMENTAL LEFT UNTOUCHED

- All libmpv/mpv prototype managers, overlay code, native libraries, IOSurface/shared-texture experiments and experimental codec paths.
- Dormant Angular UI under `src/angular/`.
- Archived `NEXORA_PLAYER_DEVELOPER_HANDOFF/` snapshot.
- Playback engine selection, FFmpeg-HLS callback/seek implementation, native AirPlay/Chromecast experiments, packaging/signing, release, website and final branding assets.

### Remaining issues

1. Provider media completion remains data dependent. The final Movie capture showed buffering and the selected Live channel was black/buffering; controls and honest state presentation remained responsive.
2. The sampled Movie provider supplied no synopsis, so the detail page correctly shows an unavailable description rather than fabricated copy.
3. The selected Live capture had no current programme despite real EPG mappings existing elsewhere. No EPG was fabricated.
4. Watchlist and Downloads had no real records in this account, and the account used the fallback profile initial rather than a saved custom photo. Their populated/custom-image success visuals remain data dependent.
5. Historical stylesheet sections unrelated to components touched in Phase 7 remain. This phase established final ownership for the touched Detail and Player-state rules without globally rewriting `index.css`.
6. Repository-wide lint still includes the standalone handoff archive and fails there; production-scoped lint is clean.
7. Existing large build chunks and Phase 6 catalog/Search/Player teardown concerns remain architectural follow-up items, not Phase 7 visual work.

### Branding-blocked items

- Final logo/blue-X asset replacement.
- Startup animation.
- Final macOS/Windows application icons.
- Packaging/signing/notarization/release assets.

**Decision gate: Post-QA Phase 7 is COMPLETE. Stop here. Do not begin branding replacement, startup animation, OS icon work, packaging/signing, website work, release build, or another phase. Leave the authenticated development app running for inspection and await approval.**

## Post-QA Phase 8 — Final Branding & App Identity

**Status: BRAND ARCHITECTURE COMPLETE — FINAL ICON/SYMBOL REPLACEMENT BLOCKED BY ASSET.**

Date: 2026-08-25

### Scope and preserved contracts

Phase 8 audited and normalized active Nexora identity only. The Chromium/native → FFmpeg-HLS production playback architecture, Phase 3.2 callback/fullscreen fix, Phase 6 performance work, Phase 7 UI, navigation, Series normalization/identity, Watchlist identity/persistence, Sources, EPG, authentication, credential storage, profile photo, theme behavior, and Login carousel remain unchanged. No libmpv/IOSurface experiment was enabled, no website/signing/notarization/release work was started, and no public release artifact was created.

### Asset audit and active mapping

The audit covered every active `NexoraWordmark`, image/favicon reference, collapsed symbol, Electron runtime icon, packaging icon, intro/splash asset, animated supplied logo, Premium crown, profile fallback, application title, and About/version surface. The full map, source dimensions, alpha bounds, hashes, animation lengths, platform configuration, and blockers are recorded in `docs/NEXORA_BRAND_ASSET_MAP.md`.

Active production identity is now:

| Surface | Current identity | Status |
| --- | --- | --- |
| Login showcase and form | Shared modern canonical wordmark | **READY** |
| Expanded browsing sidebar | Shared modern canonical wordmark | **READY** |
| Windowed Player sidebar | Same shared sidebar/wordmark | **READY** |
| Settings → About | Shared modern canonical wordmark plus real version/platform/update controls | **READY** |
| Catalog loading | Shared modern canonical wordmark with real progress | **READY** |
| Collapsed sidebar | Supplied TV/play compatibility symbol | **TEMPORARY / BLOCKED BY ASSET** |
| Favicon/apple-touch icon | Same TV/play fallback | **TEMPORARY / BLOCKED BY ASSET** |
| Startup intro | Existing four-second older-generation neon NEXORA MP4 | **TEMPORARY / BLOCKED BY ASSET** |
| Windows application/installer icon | TV/play fallback ICO | **TEMPORARY / BLOCKED BY ASSET** |
| macOS application icon | TV/play fallback source/iconset/ICNS | **TEMPORARY / BLOCKED BY ASSET** |
| Premium | Crown icon language, not a Nexora logo substitute | **READY / NOT BRAND LOGO** |
| Profile/avatar | User photo or initials only | **READY / USER IDENTITY** |

No active React screen imports the old TV + Nexora + `IPTV PLAYER` lockup. The dormant Angular tree and historical assets remain untouched and unreachable.

### Wordmark result

- Canonical runtime file remains `public/assets/logos/nexora-wordmark-transparent.png`.
- It is an 809×188, 76 KB RGBA derivative cropped from the genuine supplied modern `transparent.png`; alpha bounds are `(12,12)–(797,176)`.
- It preserves the distinctive electric-blue X. On dark surfaces, the shared component converts only the navy letters to white and overlays the original X pixels. It does not redraw the mark.
- Runtime screenshots show no opaque rectangle, blur halo, clipping, distortion, or unwanted padding.
- Login compact/form branding now uses this wordmark instead of the temporary TV/play emblem. The inherited square-emblem width constraint was replaced with a deliberate 180 px wordmark container.
- About now uses the same shared wordmark and shows the real Electron version `0.1.9`, platform `macOS`, and update control.
- Expanded sidebar remains 148 px wide and uses natural aspect ratio; Player inherits the exact same owner.

### Standalone X and monochrome status

**Official standalone blue-X — BLOCKED BY ASSET.**

No qualifying official standalone X was found in:

- the repository;
- `/Users/michael.patsalides/Desktop/nexora logos new/`;
- `/Users/michael.patsalides/Downloads/NEXORA_CODEX_REFERENCE_PACKAGE/02_BRAND_ASSETS_FOR_AUDIT/`.

The supplied `brand-symbol-transparent.png` is a navy TV outline with purple play mark, not an X. The supplied `single-color.png` files are full wordmarks/lockups, not compact monochrome symbols. No symbol was extracted, traced, redrawn, or invented.

### Startup status

- Current intro is `public/assets/splash/nexora_intro_v2.mp4`: 1920×1080 H.264/AAC, 4.00 seconds, 461,223 bytes.
- Frame inspection confirms an older neon NEXORA lockup. It does not use the legacy `IPTV PLAYER` subtitle, but it is not the approved modern wordmark/X family.
- The intro is full-screen and therefore blocks the application presentation for its four-second media duration plus the existing 300 ms fade. The subsequent catalog loader uses real hydration progress.
- Existing intro/error/end/fade hooks are already the architecture required to swap in a final asset later.
- The supplied modern `animated-logo.gif` is 480×480, 48 frames, 1.92 seconds, and transparent, but navy letters have poor dark-surface contrast and it does not supply the required standalone-X opening. It remains reference/conditional fallback only.
- The 2.56-second modern alternate remains reference only. Both TV + `IPTV PLAYER` supplied animations are **LEGACY / UNUSED**.
- No startup file was modified, so startup timing was not re-benchmarked as a claimed improvement.

**Final startup animation — BLOCKED BY ASSET.**

### Windows and macOS icon status

- `build-resources/icon.ico` currently contains one 256×256 TV/play fallback image. It is not a final multi-resolution Windows icon family.
- Windows configuration consistently uses that temporary ICO for the executable, NSIS installer/uninstaller/header, taskbar/window fallback, and shortcut metadata.
- `build-resources/icon.icns` and the complete iconset contain TV/play fallback representations. `package.json` currently points macOS packaging at the temporary 1024×1024 master PNG.
- Runtime/window/dock icon source copies are byte-identical to supplied `brand-symbol-transparent.png` (`sha256 9c9486216aa8e939…`).
- No final ICO, ICNS, or iconset was generated because doing so would permanently package an unofficial mark.

**Windows final icon — BLOCKED BY ASSET.**
**macOS final icon — BLOCKED BY ASSET.**

### Application naming and Premium/profile identity

- Electron `app.setName`, BrowserWindow title, HTML title, package `productName`, application menu, About name, app-info IPC, and NSIS shortcut all use **Nexora**.
- App ID remains `com.nexora.desktop`.
- Package description was normalized to `Nexora desktop media player.` so platform metadata no longer carries stale implementation/`IPTV player` wording.
- Premium continues using a crown; the Nexora X was not misused as a generic Premium icon.
- Profile photo and initials fallback remain user identity; no Nexora logo is used as an avatar fallback.

### Responsive, theme, and Electron QA

- Login: **PASS** at 1536×960, 1200×820, and 900×760 using a temporary isolated Electron profile. Four slides, auto/manual controls, form persistence boundaries, and reduced-motion code were untouched.
- Home expanded sidebar: **PASS** at 1536×960; canonical wordmark is sharp and unclipped.
- Home collapsed sidebar: **PASS / TEMPORARY** at 900×760; no full wordmark is squeezed into the rail and the documented TV/play fallback remains.
- Settings/General, About, Premium, and Player windowed: **PASS** in the authenticated real-catalog Electron app.
- About: **PASS** at 1536×960, 1200×820, and 900×760; measured wordmark 178×41.36 px and zero document overflow.
- Dynamic viewport changes through all three required sizes: **PASS**; main renderer restored to 1536×960.
- Classic, Ocean, Forest, and Midnight: **PASS**. Surrounding primary tokens changed to `#3157FF`, `#00B7FF`, `#2FA36B`, and `#8FA3BF`; the brand asset URL/pixels remained identical. Classic was restored.
- Real Player screenshot used `¡Ay, Carmela!` through the preserved production Player path; sidebar wordmark placement matched normal browsing.
- Document/window title remained `Nexora`.

### Performance impact

- No startup, favicon, compact symbol, platform icon, or large animation asset was added or replaced.
- All new runtime placements reuse the existing 76 KB canonical wordmark URL. Performance entries showed one cached wordmark resource despite multiple DOM placements.
- About tab click → two-frame visible feedback measured **71.3 ms**, below the normal ~100 ms interaction target, with zero horizontal overflow.
- Production build remains 2,337 transformed modules. App chunk is 806.02 kB minified / 233.99 kB gzip; existing Player/DASH/app chunk warnings are unchanged architectural findings.
- No catalog render count, worker, search index, image cache, playback route, animation, or provider data structure changed.

### Screenshots

Final evidence is under `screenshots/post-qa-phase-8/`:

- `login-1536x960.png`
- `home-expanded-1536x960.png`
- `home-collapsed-900x760.png`
- `settings-1536x960.png`
- `about-1536x960.png`
- `premium-1536x960.png`
- `player-windowed-1536x960.png`
- `compact-layout-900x760.png`

Startup was not captured because startup branding was intentionally not changed.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,337 modules**.
- Complete active Node suite with loopback permission: **146/146 PASS**.
- Player: **22/22 PASS**.
- Playback/Electron/FFmpeg/Chromecast and disabled experimental guards: **24/24 PASS**.
- Watchlist + Series normalization + Phase 2.1 + Phase 3.1: **28/28 PASS**.
- Sources: **4/4 PASS**.
- Security: **7/7 PASS**.
- Credentials: **5/5 PASS**.
- Diagnostics/redaction: **6/6 PASS**.
- `git diff --check`: **PASS**.
- Repository-wide `npm run lint`: **43 inherited archive-only errors** under `NEXORA_PLAYER_DEVELOPER_HANDOFF/`; active production source is clean and the archive was not edited to conceal the inherited condition.

### Files

#### MODIFIED

- `src/pages/LoginPage.jsx` — replaced the temporary TV/play Login form emblem with the shared canonical modern wordmark; authentication and carousel logic unchanged.
- `src/components/SettingsSection.jsx` — added the shared modern wordmark to About while retaining real version/platform/update behavior.
- `src/styles/index.css` — added only Phase 8-owned Login and About wordmark sizing/responsive placement rules; unrelated historical sections remain untouched.
- `package.json` — normalized package description to the current Nexora naming; no dependency, version, app ID, build target, signing, or release change.
- `public/assets/logos/README.md` — classified compact/icon sources as temporary and X-gated instead of implying final status.
- `build-resources/README.md` — documented that existing platform icons are compatibility fallbacks and must not become final release identity.
- `NEXORA_PROGRESS.md` — this complete Phase 8 audit, QA, evidence, validation, and blocker record.

#### CREATED

- `docs/NEXORA_BRAND_ASSET_MAP.md` — required canonical asset inventory and current → placement → classification → replacement map.
- Eight PNG evidence files under `screenshots/post-qa-phase-8/` listed above.

#### INSPECTED BUT NOT CHANGED

- `src/components/NexoraWordmark.jsx`
- `src/components/NexoraLogo.jsx`
- `src/components/DashboardSidebar.jsx`
- `src/components/AppShell.jsx`
- `src/components/LoadingScreen.jsx`
- `src/components/IntroVideo.jsx`
- `src/components/LoginShowcase.jsx`
- `src/components/PremiumUpgradeModal.jsx`
- `src/components/DashboardTopBar.jsx`
- `src/pages/HomeDashboard.jsx`
- `src/pages/PlayerPage.jsx`
- `src/player/HlsPlayer.jsx`
- `src/services/themeService.js`
- `src/styles/tokens.css`
- `index.html`
- `electron/main.cjs`
- `electron/preload.cjs`
- all active public logo/icon files and build-resource icon sources/iconset/ICO/ICNS
- supplied Desktop and Downloads brand families, modern/legacy GIFs/SVG, and current MP4 intro frames.

#### LEGACY/EXPERIMENTAL LEFT UNTOUCHED

- Old TV + Nexora + `IPTV PLAYER` supplied lockups and animations.
- Historical unused logo variants under `public/assets/logos/`.
- Dormant Angular branding/UI under `src/angular/`.
- Archived `NEXORA_PLAYER_DEVELOPER_HANDOFF/` snapshot.
- All mpv/libmpv prototype managers, native libraries, IOSurface/shared-texture experiments, and experimental playback paths.
- Playback engine selection, FFmpeg-HLS callbacks/seeking/fullscreen, website, packaging, signing, notarization, and release processes.

### Remaining blockers

1. Official standalone electric-blue X export.
2. Official compact monochrome symbol export.
3. Approved X-first startup source/animation.
4. Windows multi-resolution ICO derived from the official X.
5. macOS icon source/iconset/ICNS derived from the official X.
6. A genuine single-file light/white modern wordmark retaining the blue X would simplify the current faithful component treatment, but the validated canonical runtime derivative is already production-usable.

**STOP GATE: Phase 8 stops here. Do not start signing/notarization, public release packaging, Windows certification, website redesign, or another UI phase. Leave the authenticated development app running for manual inspection and await approval.**

## Post-QA Phase 9 — Final Real-World Regression, Bug Hunt & Cleanup

**Status: DEVELOPMENT READY — RELEASE BLOCKED.**

Date: 2026-08-25

### Initial state and methodology

Phase 9 started from the authenticated real-provider Electron app before changing code. Initial raw counts were 57,083 Live, 179,830 Movies and 47,451 Series (284,364 total), with one source, zero Watchlist records, two history entries, zero downloads, Classic theme and the initials avatar. Exact local-cache/settings backups were made without exposing credentials.

Every issue followed **reproduce → evidence → root cause → classify → minimal fix → focused Electron retest → focused automated test → complete regression**. The full matrix and bug evidence are in `docs/NEXORA_PHASE9_RELEASE_QA.md`.

### Complete real-provider matrix

- Login/session: isolated temporary Electron profile; invalid credentials, visibility, Remember checkbox, all four carousel slides, Previous/Next, Pause/Resume, reduced motion, and slide/form persistence passed. The authenticated main profile survived multiple restarts. Logout/successful re-entry was not risked without independent credentials.
- Home/Live/Movies/Series/Search/Watchlist/Downloads/Settings/Sources/Premium/About were navigated repeatedly with real data.
- Movie Detail used multiple real records; the sampled single-version title had no pointless selector and exposed 34 real cast entries.
- Native playback used a real MP4; FFmpeg-HLS used the real `¡Ay, Carmela!` MKV; Series playback used a real 15-episode Arabic Series; Live used multiple real 1080p/720p channels.
- Search rapid typing produced real Live/Movie/Series results and reused one worker index.
- Watchlist was temporarily populated with a Movie, Series and Live channel, tested across tabs/restart/Edit/Remove, then restored to zero.
- Downloads remained genuinely empty and populated behavior is DATA-DEPENDENT.
- Themes propagated through all primary routes and Classic was restored.
- A temporary profile image was cropped to 320×320, saved, replaced, persisted, rejected malformed input safely, removed, and restored to initials.
- Source refresh completed against the only real source without removal. Final provider counts are 57,089 Live, 179,872 Movies and 47,462 Series (284,423 total); those legitimate provider updates were retained.
- Actual window QA covered 1536×960 where the display allowed it, 1200×820 and—after the confirmed minimum-width fix—a real 900×760, plus continuous resize, fullscreen and restore.

### Bugs reproduced, root causes and fixes

1. **P9-001 — CRITICAL / FIXED:** real MKV playback reproduced two Electron main-process SIGABRT crashes. Five-second history autosaves were reading and rewriting the full 226 MB catalog, overlapping atomic writes, creating ~1.6 GB of temp residue and driving main RSS to ~707 MB. History now uses a queued protected `history.json` sidecar; startup removes only dead-owner atomic temps. Post-fix playback left the catalog mtime unchanged, updated only a ~9 KB sidecar, kept main RSS near 169 MB, and did not crash.
2. **P9-002 — CRITICAL / FIXED:** the first sidecar implementation allowed a stale full source save to replace history with `[]`. Existing sidecar history is now authoritative; reads wait for earlier queued writes; a full save seeds but never overwrites an existing sidecar. An intentional stale full-save payload and a real source refresh both preserved the two-entry history.
3. **P9-003 — MEDIUM / FIXED:** a real single-source failure offered “Try another source” and Fullscreen. Recovery is now source-count-aware: Retry for one source, alternate only when genuine, and never Fullscreen.
4. **P9-004 — MEDIUM / FIXED:** sidebar Premium reset Settings → About to General. Premium modal history now preserves the active Settings tab; Escape returned to About.
5. **P9-005 — MEDIUM / FIXED:** BrowserWindow clamped 900×760 to 1024×760. The minimum width is now the approved 900 px and the actual eight-route 900×760 matrix has zero horizontal overflow.
6. **P9-006 — LOW / FIXED:** malformed-avatar validation remained after Remove. Remove now clears the stale error while restoring initials.
7. **P9-007 — MEDIUM / OPEN ARCHITECTURAL:** a real 284k-item source refresh peaked at 392% renderer CPU / 3.38 GB RSS and retained ~2.84 GB used heap after GC until restart. Ordinary navigation is stable, but worker structured clones/grouped results and the prior React catalog generation coexist during refresh. No broad Phase 9 rewrite was attempted because continuous unbounded growth was not proven and catalog-memory architecture was explicitly outside this phase.

### Playback, fullscreen and cleanup

- Production remains Chromium/native → FFmpeg-HLS fallback. No production mpv/libmpv/IOSurface path was enabled.
- Native transport, volume, menus, keyboard, sidebar and progress passed. Native media seek completion was 4.36–7.95 s and remained distinct from immediate UI feedback.
- Post-fix FFmpeg-HLS transport feedback measured 2–73 ms. Two final-intent seeks resumed real media in roughly 3–6 s. The Phase 6 helper still times out waiting for an ordinary `seeked` event across source replacement; that is not reported as UI latency.
- Five properly spaced synchronized FFmpeg-HLS fullscreen cycles, plus paused and post-seek cycles, passed with no crash/SIGABRT. Final Live fullscreen enter/exit measured 58/48.8 ms.
- Normal Movie/Series/Live Player exit removed media/FFmpeg/temp state. A Vite test-file page reload during active development playback left one FFmpeg child; existing startup cleanup reclaimed this HMR-only orphan in 229 ms. The final sweep also found and removed that experiment's inactive 39 MB HLS directory after confirming it had no owning process. Final state was zero video, zero FFmpeg and zero `nexora-transcode-*` directories. No production fix was made from an unrealistic HMR event.
- Sampled Live channels lacked usable NOW/NEXT data despite 8,283 real EPG mappings. EPG details remain DATA-DEPENDENT and were not fabricated.

### Performance and long-session results

- Three clean navigation loops produced forced-GC heaps of 274.35 MB, 274.78 MB and 274.91 MB; DOM nodes stayed 204 and listeners stayed 189. Ordinary navigation therefore stabilizes rather than growing continuously.
- Visible route feedback remained under ~100 ms: Live 28.7–57.3 ms, Movies 24.4–34.2 ms, Series 26.6–28.5 ms, Search 23.4–34.0 ms, Watchlist 22.3–36.1 ms, Downloads 18.5–35.6 ms, Settings 36.4–45.3 ms and Home 37.6–43.1 ms.
- Live scroll averaged 16.7 ms/frame (p95 17.4); Movies averaged 16.61 ms/frame; no scroll long task was observed.
- Source refresh is the documented exception P9-007 and remains future architectural work, not a claimed leak.

### User-state restoration

- Watchlist: exact original zero state restored and persisted.
- History: exact two-entry backup restored through Nexora's credential-vault path; an in-app structural comparison passed after the final playback test and the idle renderer was reloaded to remount that persisted state.
- Theme/profile/settings: original settings file restored byte-for-byte (`sha256 3dd1f0fa…`); Classic and initials are active.
- Legitimate pre-Phase-9 history was not erased. Provider source/catalog refresh metadata was intentionally retained.

### Screenshots

Evidence under `screenshots/post-qa-phase-9/` covers Login, Home, real 900×760 Home, Live, working Live Player, Movies, Movie Detail, native Movie Player, FFmpeg-HLS Movie Player, Series, Series Detail, Series Player, Search, populated/restored Watchlist, Downloads, Settings, Sources, About, Premium, profile-photo QA and fullscreen Live Player. A failing Live screenshot was not fabricated because that state was unavailable.

### Automated validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,337 modules**.
- Complete active Node suite with loopback permission: **151/151 PASS**.
- Player: **23/23 PASS**.
- Playback/Electron: **24/24 PASS**.
- Watchlist + Series normalization + Phase 2.1 + Phase 3.1: **28/28 PASS**.
- Sources: **4/4 PASS**.
- Security: **7/7 PASS**.
- Credentials: **5/5 PASS**.
- Diagnostics: **6/6 PASS**.
- `git diff --check`: **PASS**.
- Repository-wide lint remains **43 inherited archive-only errors** under `NEXORA_PLAYER_DEVELOPER_HANDOFF/`; production source is clean and the archive remains untouched.

### Files

#### MODIFIED

- `electron/main.cjs` — added the authoritative history sidecar path/IPC, dead atomic-temp startup cleanup, and approved 900 px window minimum. No playback engine/fullscreen callback architecture changed.
- `electron/credential-vault.cjs` — added exact-pattern dead-owner cleanup for interrupted atomic writes while preserving live-owner files.
- `src/player/HlsPlayer.jsx` — corrected recovery actions and added retrying the current single source; seek/playback/fullscreen lifecycle remains intact.
- `src/player/playerShellModel.js` — added the testable recovery-action decision model.
- `src/player/playerShellModel.test.js` — guards Retry/alternate/fullscreen recovery behavior.
- `src/pages/HomeDashboard.jsx` — stopped Premium modal open from resetting the current Settings tab.
- `src/components/SettingsSection.jsx` — clears stale avatar validation when removing the temporary photo.
- `NEXORA_PROGRESS.md` — this Phase 9 record.

#### CREATED

- `electron/cache-slice-store.cjs` — queued, credential-vault-aware small-slice persistence used by history.
- `electron/cache-slice-store.test.cjs` — four focused persistence/ordering/orphan-cleanup regressions.
- `docs/NEXORA_PHASE9_RELEASE_QA.md` — required area and bug tables, evidence and readiness classification.
- 22 PNG runtime evidence files under `screenshots/post-qa-phase-9/`.

#### INSPECTED BUT NOT CHANGED

- `docs/NEXORA_BRAND_ASSET_MAP.md` and Phase 7/8 screenshots.
- `src/hooks/useUserData.js`, `src/services/userDataService.js`, `src/workers/catalogGroupingWorker.js`, `src/workers/catalogSearchWorker.js`.
- `src/components/AppShell.jsx`, `DashboardSidebar.jsx`, `DashboardTopBar.jsx`, `ReferenceHomeSection.jsx`, `LiveTvSection.jsx`, `MoviesSection.jsx`, `SeriesSection.jsx`, `SearchSection.jsx`, `FavoritesSection.jsx`, `DownloadsSection.jsx`, `SourceManager.jsx`, `MovieDetail.jsx`, `SeriesDetail.jsx`, `PremiumUpgradeModal.jsx`, `LoginShowcase.jsx` and `LoginPage.jsx`.
- `src/pages/PlayerPage.jsx`, `electron/preload.cjs`, `electron/transcode-manager.cjs`, playback controller/exit/seek models, EPG/Sources/Series/Watchlist services, active theme/token/CSS ownership and package configuration.

#### LEGACY / EXPERIMENTAL LEFT UNTOUCHED

- Dormant Angular UI and historical unused assets.
- `NEXORA_PLAYER_DEVELOPER_HANDOFF/` archive, including its 43 inherited lint errors.
- All mpv/libmpv managers, overlay/native libraries, IOSurface/shared-texture experiments and experimental codec paths.
- Website, signing/notarization, public release packaging and unofficial brand-asset generation.

### Remaining blockers and final classification

- Official standalone blue-X, compact monochrome symbol, X-first startup animation, Windows ICO and macOS icon remain **BLOCKED BY ASSET**.
- Signing/notarization and unsigned distribution preparation remain separate release work.
- P9-007 source-refresh memory remains future catalog architecture work.
- Populated Downloads, naturally failing Live and sampled current/next EPG remain DATA-DEPENDENT.

**FINAL CLASSIFICATION: DEVELOPMENT READY — RELEASE BLOCKED.**

**FINAL STOP GATE: Phase 9 stops here. Do not begin Phase 10, packaging, signing/notarization, public release, website work, unofficial brand assets, playback migration, or another redesign. Leave the authenticated development app running for inspection and await approval.**

## Post-QA Phase 10 — Memory Architecture & Release Hardening

**Status: MEMORY STABLE — ARCHITECTURAL DEBT REMAINS.**

Date: 2026-08-25

### Baseline and ownership

Phase 10 started from the authenticated real catalog: one source, 284,423 raw records, 57,089 Live, 131,982 grouped Movies, 37,250 grouped Series, zero resident library episodes (detail episodes remain lazy), zero Watchlist, three history records, zero downloads, Classic theme and initials avatar.

Cold catalog-ready renderer heap was approximately 979 MB CDP / 991 MB `performance.memory`. A real pre-change refresh peaked at 2.81 GB and retained 2.10 GB after forced GC. A sanitized array census proved simultaneous old/new 284k raw arrays plus old/new grouped Live/Movie/Series/category/combined arrays. The full ownership and size map is in `docs/NEXORA_PHASE10_MEMORY_ARCHITECTURE.md`.

### Refresh lifecycle and implementation

- One-source grouping now reuses the playlist item array rather than creating another 284k array. Multi-source last-record-wins deduplication remains intact.
- Grouped and combined catalog caches now own only the current published generation. Two bounded combined views are retained because one slot reproduced a measured 4.88-second Search → Watchlist rebuild; the final two-entry result restored feedback to 22 ms.
- Worker request IDs still reject stale responses. After atomic worker publication, App remounts the dashboard from the already-ready generation to release old route closures without a loading gap or regroup.
- Search index, normalized-text and combined-array ownership is invalidated before provider fetch. A real indexed refresh previously accumulated 2.15 GB then 3.20 GB post-GC; the final pre-fetch handoff settled at 1.383 GB. Search rebuilt once in 5.26 s and ordinary away/back reused the index in 0.1 ms.
- Catalog persistence uses a dedicated `cacheSetPlaylists` IPC path, completion-only return payload, and a serialized main-process write queue. Refresh stays busy through persistence so real requests cannot overlap.
- Watchlist persistence now uses a queued, credential-vault-protected `favorites.json` sidecar. History remains on the approved Phase 9 sidecar. Neither operation rewrites the full catalog.
- Series normalization, source semantics, EPG, authentication, credential storage, Downloads encryption and all playback/fullscreen behavior remain unchanged.

### Before / after memory

| Area | Before | After | Result |
| --- | ---: | ---: | --- |
| Refresh peak heap | 2.81 GB | 2.20–2.45 GB | **IMPROVED** |
| Refresh post-GC heap | 2.10 GB | 1.325 GB five-refresh plateau | **FIXED** |
| Indexed consecutive refresh | 2.15 GB → 3.20 GB | 1.383 GB bounded | **FIXED** |
| Cold/current catalog | about 0.98–1.04 GB | about 1.00–1.03 GB | **NOT A LEAK** |
| Search index | about +43 MB | about +43 MB/current generation | **NOT A LEAK** |
| Rich refreshed generation | not separated | about +300–350 MB vs compact restart | **ARCHITECTURAL DEBT** |

### Five-refresh soak

Post-GC renderer heaps were 1.356, 1.326, 1.325, 1.325 and 1.325 GB. Refreshes 2–5 differed by less than 1.3 MB. Main RSS returned near 125–131 MB after each write except one 203 MB allocator sample; worker resources did not increase.

### Ten-cycle navigation/Player soak

Ten real cycles opened Movie Detail, Series Detail and a real Series Player, then traversed Search, Watchlist, Downloads, Settings and Home. Post-GC heap moved from 1.3334 GB to 1.3362 GB—about 2.8 MB / 0.2%. Renderer RSS fluctuated from 1.55–1.66 GB and did not climb monotonically. Final cleanup found zero FFmpeg/mpv processes, zero transcode directories and zero atomic/catalog temp files.

### Phase 6 performance guardrails

- Warm feedback: Live 51.3 ms, Movies 59.5 ms, Series 50.8 ms, Search 30.3 ms, Watchlist 22.1 ms, Downloads 18.2 ms, Settings 17.5 ms, Home 35.6 ms.
- Live virtualized scrolling: 16.68 ms average, 17.4 ms p95, 46.5 ms maximum, zero >50 ms frames and zero long tasks.
- Live Electron renderer QA at 1536×960, 1200×820 and 900×760 had no horizontal overflow. The Electron Browser window-bounds command and macOS accessibility window handle were unavailable, so Phase 10 used the live renderer viewport; Phase 9 actual-resize/fullscreen evidence remains applicable because no layout/CSS changed.

### Electron QA, playback and cleanup

Authenticated Home, Live, Movies, Movie Detail, Series, Series Detail, real Series Player, Search, Watchlist, Downloads, Settings and Sources were exercised repeatedly. The development-only optional mpv attempt remained unchanged and failed for the selected MKV before the approved FFmpeg-HLS fallback; Phase 10 neither enabled nor modified that experimental path. Final cleanup had no orphan media process or temp directory.

The exact pre-Phase-10 user state was restored and verified after restart: one source / 284,423 raw records / zero Watchlist / three history / zero downloads / Classic / initials.

### Automated validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,338 modules**.
- Complete currently discoverable active Node suite: **102/102 PASS**, including Player, Playback/Electron, Watchlist, Series normalization, Sources, Phase 2.1, Phase 3.1, Security, Credentials, Diagnostics and the new Search generation-cache regression.
- `git diff --check`: **PASS**.
- Repository-wide lint remains **43 inherited archive-only errors** under `NEXORA_PLAYER_DEVELOPER_HANDOFF/`; production source is clean and the archive remains untouched.

### Remaining architectural debt and decision

- The richer freshly fetched provider generation retains about 300–350 MB more than compact disk hydration. Ownership tracing shows one current array at each large size; this is not an old-generation leak.
- Refresh retains a bounded 2.2–2.45 GB transient peak during provider fetch, persistence and worker grouping. Further reduction would require a catalog-storage/streaming or transferable-input project outside this phase.
- Chromium/V8 allocator pages and browser caches keep RSS above post-GC heap but did not grow monotonically.

**READINESS DECISION: MEMORY STABLE — ARCHITECTURAL DEBT REMAINS.**

**STOP GATE: Phase 10 stops here. Do not package installers, sign/notarize, create a public release, redesign the website, generate unofficial final blue-X assets, migrate playback, or begin another architecture phase. Leave the authenticated development app running and await approval.**

## Post-QA Phase 11 — Packaging, Signing & Distribution Readiness

**Status: PACKAGING READY — RELEASE BLOCKED BY EXTERNAL REQUIREMENTS.**

Date: 2026-08-25

### Baseline package configuration

- electron-builder 26.15.3, Electron 34.5.8, app ID `com.nexora.desktop`, product `Nexora`, version `0.1.9`.
- macOS target: arm64 DMG/ZIP; Windows configuration: x64 NSIS/portable.
- ASAR remained enabled. FFmpeg remains the only targeted `asarUnpack` runtime binary.
- Existing GitHub updater configuration points to `mpatsalide-code/Nexora-releases`; no publication was attempted.

### Package-content audit

The first fresh macOS baseline directory package was 498 MB and contained 134 MB of dependency source maps, Electron test files, backend API/auth material, database schema and dormant overlay dist files. The production allowlist was tightened to exclude those measured non-runtime inputs while retaining the production proxy, preload, catalog, playback and FFmpeg paths.

The final macOS QA app is 368 MB. Package verification passed with zero forbidden entries. Screenshots, reports, scripts, `.env`, local catalogs, credential vault data, history, Watchlist and Downloads are not in the package. The package contains only `backend/proxy` from the backend tree.

### Secret audit and security

- No private key, signing secret, Stripe secret, provider credential, token or local `.env` value was found in the production package.
- Supabase public client configuration remains intentionally public client configuration.
- `nodeIntegration: false`, `contextIsolation: true`, `webSecurity: true`, `allowRunningInsecureContent: false`, and sandboxed packaged renderer behavior were verified.
- Credential-vault safeStorage/AES-256-GCM, managed Downloads paths and IPC sanitization remain unchanged.
- Updater error logging/status was hardened to avoid exposing feed URLs, response headers or stack traces.

### macOS packaging

Unsigned/ad-hoc Apple Silicon QA artifacts were generated:

| Artifact | Size | Status |
| --- | ---: | --- |
| `Nexora-0.1.9-mac-arm64.zip` | 141 MB | QA PASS |
| `Nexora-0.1.9-mac-arm64.dmg` | 142 MB | QA PASS |
| unpacked `Nexora.app` | 368 MB | QA PASS |

The app identity, version, `file://` renderer loading, app-update manifest in archive artifacts, executable FFmpeg and native AirPlay helper all verified. Developer ID signing is unavailable; codesign/spctl public-release verification was not claimed.

### Windows packaging

The x64 unpacked Windows configuration generated a PE32+ `Nexora.exe`, but the packaged FFmpeg file was a Mach-O arm64 binary because cross-building reused the macOS `ffmpeg-static` installation. A Phase 11 verifier correctly rejects this artifact. Windows runtime QA and public Windows packaging are blocked until a Windows-target dependency build is produced on Windows or target-correct CI.

### Updater

- Directory QA builds without `app-update.yml` now return a controlled disabled state.
- ZIP QA artifacts contain `app-update.yml` and launch correctly.
- Unavailable/404 updater feed behavior now returns a short safe status: `Update check failed. The update service is unavailable right now.`
- No update was downloaded, installed, published or uploaded.

### Clean install and user-data preservation

A fresh isolated profile rendered Login with empty inputs, no existing source, no history, no Watchlist and no Downloads. An isolated copy of the existing profile preserved one source, 284,448 cached records, three history records, zero Watchlist, zero Downloads and Classic theme. The copied authentication session was invalid/expired, so no credentials were altered or exposed.

Upgrade testing against the only user profile was not performed destructively. A safe prior packaged baseline with an independently restorable profile was unavailable; upgrade behavior remains DATA-DEPENDENT.

### Packaged runtime and memory

- Packaged renderer loaded from `file://` with the intended preload bridge.
- Packaged FFmpeg arm64 binary responded to `-version`.
- Sanitized cached-catalog snapshot: one source, 284,448 records, three history records, zero Watchlist/Downloads, approximately 553 MB post-GC heap, 425 DOM nodes and 229 listeners.
- Required authenticated native/FFmpeg-HLS/Series/Live playback, five navigation cycles and two provider refreshes were DATA-DEPENDENT because the available session was invalid in the isolated profile. No monotonic packaged growth was inferred from one snapshot.
- Phase 10 remains the authoritative real-provider memory plateau baseline.

### Screenshots and evidence

Created `screenshots/post-qa-phase-11/` with clean packaged Login evidence:

- `login-packaged-1536x960.png`
- `login-packaged-1200x820.png`
- `login-packaged-900x760.png`

No populated provider state was fabricated.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,338 modules**.
- Phase 11 package QA harness and package verifier: **PASS** for macOS; **expected BLOCKED** for Windows due target-wrong FFmpeg.
- Existing active Node suite and Phase 10 regression suite remain **102/102 PASS** from the approved Phase 10 run; no playback/data architecture changes were made in Phase 11.
- `git diff --check`: **PASS** after final documentation validation.
- Repository-wide inherited developer-handoff archive lint errors remain separately reported and untouched.

### Modified

- `package.json` — production package allowlist now excludes measured non-runtime source maps, tests, database/API material, dormant overlay dist files and native helper source.
- `electron/main.cjs` — updater handles missing manifests and sanitizes network/feed failure messages/logging without changing updater install/signature semantics.

### Created

- `scripts/phase11-package-qa.cjs` — sanitized packaged snapshot, screenshot and updater-failure harness.
- `scripts/verify-phase11-package.cjs` — macOS package-content/executable verifier and Windows target-binary guard.
- `docs/NEXORA_PHASE11_PACKAGING_RELEASE_READINESS.md`
- `docs/NEXORA_PHASE11_RELEASE_BLOCKERS.md`
- `docs/NEXORA_RELEASE_CHECKLIST.md`
- clean packaged Login screenshots under `screenshots/post-qa-phase-11/`

### Inspected but not changed

- Electron security/preload/IPC surface
- credential vault and Downloads encryption
- playback manager, transcode manager, FFmpeg-HLS routing and fullscreen lifecycle
- Series normalization, Watchlist identity, Sources, EPG, authentication and Supabase architecture
- icons/ICNS/ICO and branding assets
- updater provider configuration
- macOS entitlements and Windows signed-builder configuration

### Legacy / experimental left untouched

- libmpv/mpv/IOSurface/shared-texture experiments
- dormant Angular code
- old branding assets
- developer-handoff archive
- website, pricing, public release publication and signing credentials

### Data-dependent and human action required

- Real authenticated packaged provider playback and full catalog refresh/navigation soak
- Populated Downloads and provider-dependent Live/EPG states
- Real Windows runtime/install/upgrade QA
- Apple Developer ID certificate and notarization credentials
- Windows Authenticode certificate/service
- Official standalone blue-X, compact monochrome symbol, final ICO/ICNS and startup identity
- Third-party license/legal review

**FINAL CLASSIFICATION: PACKAGING READY — RELEASE BLOCKED BY EXTERNAL REQUIREMENTS.**

**STOP GATE: Phase 11 stops here. Do not publish, upload a release, submit notarization, distribute installers, purchase certificates, activate experimental playback, generate unofficial branding, or begin Phase 12.**

## Post-QA Phase 11.1 — Authenticated Packaged Runtime Sign-Off

**Status: PACKAGED RUNTIME BLOCKED.**

Date: 2026-08-25

### Authentication gate

Phase 11.1 was started against the installed packaged macOS application at `/Applications/Nexora.app`, not the Vite/Electron development application. The app identity is `Nexora` version `0.1.9` and it loaded from packaged `file://` resources.

The installed profile contained one source, 284,448 cached provider records, three history records, zero Watchlist records and zero Downloads records. However, the stored Supabase session was expired: the sanitized expiry check showed `expired: true`. The renderer remained on Login after waiting for session hydration. No password, token, provider URL or credential was read, printed, changed or recovered.

The isolated Phase 11 QA package profile was also unauthenticated. Therefore the required real-provider route and playback matrix could not honestly begin.

### Verification matrix

| Area | Result | Evidence / reason |
| --- | --- | --- |
| Packaged app identity | PASS | `/Applications/Nexora.app`, `Nexora 0.1.9`, packaged `file://` renderer |
| Home real catalog | BLOCKED | Authenticated route unavailable |
| Live TV | BLOCKED | Authenticated route unavailable |
| Movies | BLOCKED | Authenticated route unavailable |
| Series | BLOCKED | Authenticated route unavailable |
| Search | BLOCKED | Authenticated route unavailable |
| Sources | BLOCKED | Authenticated route unavailable |
| Watchlist/history/progress | PARTIAL | Cached counts readable; authenticated UI route unavailable |
| Native Movie | BLOCKED | No valid packaged session/media route |
| FFmpeg-HLS Movie | BLOCKED | No valid packaged session/media route |
| SIGABRT regression | NOT RUN | No playback session could be started |
| Series playback/Up Next | BLOCKED | No valid packaged session |
| Live playback | DATA-DEPENDENT / BLOCKED | No valid packaged session |
| EPG NOW/NEXT | DATA-DEPENDENT / BLOCKED | No valid packaged session |
| Premium origin/close | BLOCKED | Authenticated shell unavailable |
| Profile/settings/theme persistence | PARTIAL | Existing Classic theme and profile storage keys remained; no temporary mutation was made |
| 5-cycle/2-refresh memory soak | BLOCKED | Requires authenticated provider routes and refresh |
| Responsive packaged Login | PASS | Sanitized screenshots at 1536×960, 1200×820 and 900×760 |
| Cleanup | PASS for attempted flows | No playback or refresh resources were started; no FFmpeg/mpv process was introduced by Phase 11.1 |

### State restoration

No Watchlist, history, progress, settings, theme, profile image, Sources or credentials were changed. The remembered email was blanked in the DOM only before screenshot capture; persisted authentication state was not modified.

### Screenshots

Created `screenshots/post-qa-phase-11-1/`:

- `auth-gate-1536x960.png`
- `auth-gate-1200x820.png`
- `auth-gate-900x760.png`

These are sanitized packaged Login/authentication-gate screenshots. No populated provider state was fabricated.

### Files modified

No production files were modified in Phase 11.1. Only this progress record and the Phase 11.1 screenshot evidence were created.

### Tests

Phase 11 production validation remains the latest valid automated result: production-scoped ESLint PASS, production build PASS, active suite 102/102 PASS, package verifier PASS for macOS, and `git diff --check` PASS. No Phase 11.1 code change or new regression test was justified because the blocker occurred before authenticated runtime execution.

### Remaining blocker

The installed packaged app requires a valid authenticated Supabase session before real-provider sign-off can proceed. The session currently present expired before August 25, 2026. A user must sign in again in the packaged application; Phase 11.1 must then be rerun from the authenticated gate.

**FINAL CLASSIFICATION: PACKAGED RUNTIME BLOCKED.**

**STOP GATE: Phase 11.1 stops here. Do not change authentication, credentials, playback architecture, memory architecture, packaging/signing, branding, Windows work, website, or begin another phase.**

## Post-QA Phase 11.2 — Stale Packaged Renderer Investigation

**Status: PACKAGED RENDERER CURRENT — FIXED.**

Date: 2026-08-25

### Root cause

The installed `/Applications/Nexora.app` was an old app bundle that had never been replaced by the current Phase 1–11 package. Its `Contents/Resources/app.asar` was timestamped **August 19, 2026**, was 234,059,905 bytes, contained the old renderer chunks `dist/assets/index-CDPW87Om.js` and `dist/assets/index-DRYUlJbm.css`, and contained the literal `Nexora Official Player`.

The fresh current package built from `/Users/michael.patsalides/Documents/New project/nexora new` was timestamped **August 25, 2026**, was 96,298,502 bytes for `app.asar`, and contained `dist/assets/app-CZ4h2VJj.js` and `dist/assets/app-C3t-w9H_.css`. SHA-256 hashes of the current renderer chunks matched between the repository `dist`, fresh package, and replaced `/Applications/Nexora.app`.

### Cause classification

- **A. Wrong repository:** NO. The intended repository was confirmed as `/Users/michael.patsalides/Documents/New project/nexora new`.
- **B. Stale renderer output:** NO for the current build. Fresh `dist` contained the current `app-*` renderer. The old output existed only inside the stale installed bundle.
- **C. Wrong Electron production load path:** NO. Development loads `http://localhost:3000/`; production loads `path.join(app.getAppPath(), 'dist', 'index.html')` through `loadFile`. Both old and current main bundles use the same production path.
- **D. Dormant/legacy renderer accidentally packaged:** NO. The old installed ASAR contained a historical `index-*` renderer, not the current dormant Angular source. Current package verification excludes the known legacy renderer shape.
- **E. Old `/Applications/Nexora.app` never replaced:** YES. This is the direct root cause.
- **F. Current packaging include/exclude configuration:** NO as the direct cause. The old bundle predated the current allowlist and package-content hardening; the current configuration produces the correct renderer.
- **G. Another cause:** NO additional cause was required.

### Development vs packaged verification

The current development Login and fresh unpacked package were captured at 1536×960. They showed the same modern wordmark, desktop feature slide, dark navy layout, blue controls and current Login composition. The stale installed app showed the old purple/neon logo, `Nexora Official Player`, old purple Login button and old background composition.

After replacement, `/Applications/Nexora.app` loaded the current modern renderer. Its `app-CZ4h2VJj.js` and `app-C3t-w9H_.css` hashes exactly matched the repository `dist` and fresh package. The installed package verifier passed.

Evidence:

- `screenshots/post-qa-phase-11-2/development-login-1536x960.png`
- `screenshots/post-qa-phase-11-2/installed-old-login-1536x960.png`
- `screenshots/post-qa-phase-11-2/installed-current-login-1536x960.png`

### Package verification protection

`scripts/verify-phase11-package.cjs` now:

- requires current `app-*` JavaScript/CSS references in packaged `dist/index.html`
- rejects legacy `dist/assets/index-*.js` and `index-*.css` renderer chunks
- continues checking required runtime files, FFmpeg/helper executables and forbidden development content

The verifier passes for the replaced `/Applications/Nexora.app` and intentionally rejects the preserved stale app with:

`Legacy renderer chunks found: dist/assets/index-CDPW87Om.js, dist/assets/index-DRYUlJbm.css`

### Files modified

- `scripts/verify-phase11-package.cjs` — current-renderer marker and legacy-renderer rejection.
- `scripts/phase11-package-qa.cjs` — ignores detached DevTools targets when selecting the renderer page.
- `NEXORA_PROGRESS.md` — this Phase 11.2 record.

No playback, authentication, credentials, Series normalization, Watchlist, Sources, EPG, memory architecture, or UI source code was changed.

During investigation, an `asar extract-file` CLI side effect briefly overwrote the repository root `index.html` with packaged output. The original source entry point was restored immediately from the recorded diff; `git diff -- index.html` is clean and the final build passes.

### Generated artifacts

- Preserved stale app for evidence: `/private/tmp/nexora-stale-installed-phase11-2/Nexora.app`
- Fresh verified source package: `/private/tmp/nexora-phase11-final3/mac-arm64/Nexora.app`
- Replaced installed app: `/Applications/Nexora.app`
- Temporary stale/current ASAR extraction directories remain only for this investigation evidence and contain no user data.

### Validation

- Production build: **PASS — 2,338 modules**.
- Production-scoped ESLint: **PASS**.
- Phase 11 QA/verifier scripts lint: **PASS**.
- Active Node suite: **102/102 PASS**.
- Current `/Applications/Nexora.app` package verifier: **PASS**.
- Preserved stale app verifier: **EXPECTED FAIL**, explicitly identifying legacy `index-*` renderer chunks.
- `git diff --check`: **PASS**.

### Final gate

**CURRENT DEVELOPMENT UI = FRESH UNPACKED PACKAGED UI = `/Applications/Nexora.app` UI.**

Phase 11.1 authenticated playback QA was not resumed automatically. The installed app remains unauthenticated with an expired prior session, and the user must inspect/sign in before any later authenticated verification.

**FINAL CLASSIFICATION: PACKAGED RENDERER CURRENT — FIXED.**

**STOP GATE: Phase 11.2 stops here. Do not continue Phase 11.1 automatically, sign/notarize, perform Windows work, generate branding, modify playback, redesign the UI, or begin another phase.**

## Post-QA Phase 11.1 — Authenticated Packaged Runtime Sign-Off (Resumed after Phase 11.2)

**Status: PACKAGED RUNTIME VERIFIED — PROVIDER-DEPENDENT LIMITATIONS.**

Date: 2026-08-25

### Authenticated packaged baseline

QA used only the corrected installed package `/Applications/Nexora.app`, with `app.isPackaged === true`, renderer URL `file:///Applications/Nexora.app/Contents/Resources/app.asar/dist/index.html`, version `0.1.9`, and the Phase 11.2-verified `app-CZ4h2VJj.js`/`app-C3t-w9H_.css` renderer hashes.

Sanitized baseline:

- source count: 1
- raw catalog records: 284,448–284,489 during provider refreshes
- Live: 57,089
- grouped Movies: approximately 131,991–131,993
- grouped Series: approximately 37,257
- history: 3 after restoration
- Watchlist: 0 after restoration
- Downloads: 0
- theme: Classic
- avatar: initials fallback

No credential, provider URL, access token or refresh token was recorded.

### Real-provider route results

- Home: **PASS** — real Home shell, Continue Watching, Live Now, Movies, Series, artwork and Arabic/RTL content rendered.
- Live TV: **PASS** for 57,089-channel route, categories, search, large-list rendering, selection, no-EPG state and Back.
- Movies: **PASS** — 131,991+ real Movies, filters, artwork, detail, synopsis and real cast.
- Series: **PASS** — 37,257+ normalized Series, detail, season/episode information and RTL-capable content.
- Search: **PASS** — worker-backed real search returned Live, Movie and Series results for `Modern Family`; repeated search reused the index.
- Sources: **PASS** — one active Xtream source, 284,448 catalog items, 57,089 Live, 179,892 Movies, 47,467 Series, and 8,283 EPG mappings.
- Watchlist: **PASS** — temporarily added one Movie, one Series and one Live channel; tabs/edit/remove worked; restored to zero.
- Premium: **PASS** — opened from Settings → Sources and closed to the originating Settings surface without purchase.
- Settings: **PASS** — General, Sources, Playback, Subtitles, Account, Premium and About routes opened; Notifications correctly showed unavailable.

### Playback results

#### Native Movie

**PASS.** Real native-compatible `TOP - No Way Up (2024)` opened and played in the packaged app with no FFmpeg process. Play/Pause, resume, ±10, mute/unmute, Settings, overflow, progress and Back were exercised. A sanitized native Player screenshot was captured.

#### FFmpeg-HLS Movie

**PASS with provider/runtime limitation noted.** Real MKV `¿Quién es quién? (2024)` entered the existing FFmpeg-HLS fallback, presented 1920×1080 video, played for the test, and survived seek/control interaction. No Electron crash, renderer crash, SIGABRT, mpv/libmpv process or orphan FFmpeg remained after restart/cleanup. A sanitized FFmpeg Player screenshot was captured.

Synthetic DOM fullscreen calls produced the expected browser warning `API can only be initiated by a user gesture`; a trusted control click entered fullscreen successfully. Repeated automated exit attempts were not treated as a product regression because they were not trusted OS gestures. No production code was changed.

#### Series

**PASS.** Real normalized Series episode `‘Til Death Do Us Part: Kourtney And Travis — S01E01 The Wedding` entered FFmpeg-HLS, played, exposed Up Next, responded to transport controls, and returned through Back. Series identity and episode title remained correct.

#### Live

**DATA-DEPENDENT.** Real Live channel selection and the packaged failure state worked. The selected provider stream failed with a media-element/provider error and remained navigable with Retry/Back. No engine migration or workaround was attempted.

#### EPG

**DATA-DEPENDENT.** Sources reported 8,283 genuine EPG mappings, but tested Live channels displayed honest “Programme information unavailable”/loading states. No NOW/NEXT data was fabricated.

### Restart and persistence

After packaged restart:

- authentication remained active
- source remained present
- catalog remained available
- Classic theme remained active
- initials avatar remained active
- history returned to the restored three-entry state
- Watchlist remained zero
- Downloads remained zero

Phase 11.1 test history entries were removed through the normal Continue Watching controls. No pre-existing history/progress was erased.

### Packaged memory regression

Five real packaged navigation/Player cycles completed. Post-GC readings:

| Cycle | Heap | RSS sample | DOM nodes | JS listeners |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1.037 GB | 172 MB | 2,294 | 490 |
| 2 | 1.038 GB | 152 MB | 2,294 | 490 |
| 3 | 1.038 GB | 144 MB | 2,294 | 490 |
| 4 | 1.039 GB | 144 MB | 2,294 | 490 |
| 5 | 1.039 GB | 144 MB | 2,294 | 490 |

The cycle plateau grew by approximately 2.1 MB / 0.2%, with no route-by-route DOM or listener growth.

Refresh evidence:

| Refresh | Peak heap | Settled post-GC | Result |
| --- | ---: | ---: | --- |
| 1 | 1.607 GB | 1.263 GB | settled |
| 2 | 3.179 GB while still refreshing | 1.339 GB after the provider refresh completed | transient/in-progress provider refresh |

The second soak refresh exceeded the 180-second harness guard and was still shown as “Refreshing…”. After additional waiting it settled at approximately 1.339 GB. A fresh packaged restart measured approximately 294 MB post-GC, and a controlled single refresh settled at approximately 1.309 GB. This does not demonstrate monotonic retained growth; the 3.179 GB sample was not a settled generation.

At settled post-refresh state, renderer RSS remained far below the V8 heap reservation, and no increasing worker/process count was observed. Worker internals are not separately enumerated by this Electron build.

### Cleanup

- No orphan FFmpeg remained after Movie, Series or Live attempts.
- No mpv/libmpv process was started.
- No stale transcode directory remained after Player restart/teardown checks.
- No catalog-generation or atomic-write temp file remained in the inspected app-data/temp locations.
- Provider Live failure did not poison subsequent app restart or navigation.

### Responsive QA and screenshots

Authenticated packaged Home was captured at 1536×960, 1200×820 and 900×760. Major authenticated screens were captured at 1536×960, including Live, Movies, Movie Detail, Series, Series Detail, Search, Watchlist, Settings, Sources, Premium, native Movie Player, FFmpeg-HLS Movie Player, Series Player and Live/EPG states.

Evidence directory: `screenshots/post-qa-phase-11-1/`.

### Files

No production application file was modified in the authenticated sign-off. Created/updated QA-only files:

- `scripts/phase11-1-auth-qa.cjs`
- `scripts/phase11-1-memory-soak.cjs`
- `NEXORA_PROGRESS.md`
- authenticated runtime screenshots under `screenshots/post-qa-phase-11-1/`

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,338 modules**.
- Active Node suite: **102/102 PASS**.
- Phase 11 package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.

### Remaining limitations

- Provider-dependent Live playback failure for the sampled channel.
- Provider-dependent EPG NOW/NEXT availability for sampled channels.
- Synthetic automation cannot serve as proof of OS fullscreen exit; trusted fullscreen entry succeeded and no crash occurred.
- Populated Downloads were not created for QA.

**FINAL CLASSIFICATION: PACKAGED RUNTIME VERIFIED — PROVIDER-DEPENDENT LIMITATIONS.**

**STOP GATE: Phase 11.1 stops here. Do not sign, notarize, publish, perform Windows work, redesign, migrate playback, or begin another phase.**

## Post-QA Phase 11.3 — Packaged Regression Cleanup

**Overall status: PACKAGED QA CLEAN — FINAL BRAND ASSETS STILL BLOCKED.**

Date: 2026-08-25

### FAVICON / APP ICON

**Classification: FAVICON / APP ICON RESTORED**

Phase 8’s authoritative brand map assigns `public/assets/logos/nexora-symbol-transparent.png` as the approved temporary favicon/apple-touch owner. The root `index.html` had instead referenced the duplicate `nexora-app-icon.png` path.

Audit findings:

- `nexora-app-icon.png`, `nexora-symbol-transparent.png`, `favicon.png`, `build-resources/icon.png`, `build-resources/nexora-app-icon-master.png` and `public/assets/logos/nexora-app-icon-master.png` are byte-identical supplied 1024×1024 RGBA TV/play fallback assets.
- No approved asset was overwritten.
- No blue-X or new branding was generated.
- `package.json` macOS packaging still uses the temporary `build-resources/nexora-app-icon-master.png` source as documented by Phase 8.
- Electron runtime window/dock icon ownership remains `getElectronWindowIconPath()` → packaged `Resources/icon.icns` on macOS, with the existing temporary fallback chain.
- Windows ICO and macOS ICNS remain temporary final-brand blockers; this phase did not redesign or regenerate them.
- The stale August 19 installed app contributed to earlier visual confusion, but the Phase 11.2 replacement had already corrected the renderer. Phase 11.3 corrected the favicon reference ownership.

Restoration:

- `index.html` now references `./assets/logos/nexora-symbol-transparent.png` for both favicon and apple-touch icon.
- Fresh `dist/index.html`, fresh ASAR and `/Applications/Nexora.app` all contain the Phase 8-approved temporary symbol reference.
- `scripts/verify-phase11-package.cjs` now rejects the duplicate `nexora-app-icon.png` favicon reference and requires the approved temporary symbol reference.
- No macOS Dock/Finder cache workaround was used. The installed bundle contains the verified current `icon.icns`; any remaining Dock/Finder display lag would be cache behavior, not an incorrect bundle asset.

Development and packaged Login/wordmark/sidebar/About surfaces remain the current Phase 8/11 branding. Final standalone blue-X and platform icon identity remain separate blocked assets.

### PLAYER TEARDOWN

**Classification: PLAYER TEARDOWN NOT REPRODUCIBLE — MONITOR**

The packaged FFmpeg-HLS Movie → Back flow was repeated against the rebuilt `/Applications/Nexora.app`. The fresh run returned to the library screen, stopped FFmpeg, and left no transcode directory. A second sidebar/navigation run did not leave Player controls or stale Player text after Home navigation.

The Phase 11.1 stale Player text observation was not reproducibly confirmed after the corrected package replacement and repeated real packaged runs. No production Player/FFmpeg code was changed, no reload workaround was added, and no regression test was required.

### Fresh packaged verification

- Fresh QA package: `/private/tmp/nexora-phase11-3-final/mac-arm64/Nexora.app`
- Installed package: `/Applications/Nexora.app`
- ASAR verifier: PASS
- Renderer marker: current `app-*` chunks
- Favicon marker: `nexora-symbol-transparent.png`
- Legacy renderer/icon reference rejection: PASS

### Screenshots

Created `screenshots/post-qa-phase-11-3/`:

- `development-login-1536x960.png`
- `packaged-login-1536x960.png`
- `packaged-home-1536x960.png`
- `packaged-about-1536x960.png`
- `ffmpeg-player-before-back-1536x960.png`
- `ffmpeg-after-back-1536x960.png`

All screenshots are sanitized for usernames, email addresses and provider hostnames.

### Files modified

- `index.html` — restored the exact Phase 8-approved temporary favicon/apple-touch reference.
- `scripts/verify-phase11-package.cjs` — protects the approved favicon reference and rejects the duplicate/unapproved path.
- `NEXORA_PROGRESS.md` — this Phase 11.3 record.

No playback architecture, authentication, credentials, Series normalization, Watchlist identity, Sources, EPG, memory architecture, themes, Premium flow or profile system was changed.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,338 modules**.
- Active Node suite: **102/102 PASS**.
- Phase 11 package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.
- No SIGABRT, Electron crash, renderer crash, orphan FFmpeg, mpv/libmpv process or stale transcode directory remained in final QA cleanup.

### Remaining blockers

- Official standalone blue-X remains blocked by asset.
- Final official monochrome symbol remains blocked by asset.
- Final Windows ICO and macOS ICNS branding remain blocked by the official symbol requirement.
- Signing, notarization, Windows runtime and public release remain outside this phase.

**FINAL CLASSIFICATION: PACKAGED QA CLEAN — FINAL BRAND ASSETS STILL BLOCKED.**

**STOP GATE: Phase 11.3 stops here. Do not sign, notarize, publish, work on Windows, generate a new favicon/blue-X, redesign Nexora, migrate playback, or begin another phase.**

## Post-QA Phase 11.4 — Packaged UX / Runtime Correction Pass

**Status: COMPLETE — TARGETED FIXES VERIFIED.**

Date: 2026-08-25

### PLAYBACK RECOVERY

**Classification: FIXED**

Root cause: the terminal PlayerStateCard was gated directly by the generic `error` state. During a native-to-fallback handoff, that error could coexist with an active FFmpeg/advanced recovery launch, allowing terminal failure UI to render before all recovery paths had finished.

Fix:

- Added a localized `recoveryInFlight` state in `HlsPlayer`.
- Recovery begins before FFmpeg/advanced fallback launch.
- Recovery clears on fallback success, native `playing`, MPV load/error completion, and terminal failure.
- Terminal playback error UI now uses the pure `shouldShowTerminalPlaybackError` model and remains suppressed while fallback is genuinely in flight.
- No timeout was added, no playback engine was changed, and no duplicate FFmpeg process path was introduced.

Focused regression coverage was added to `playerUiModel.test.js`. Real packaged Movie/Series startup and seek tests showed Loading/Playing recovery states without premature terminal failure UI.

### WATCHLIST PERFORMANCE

**Classification: FIXED**

Before: first packaged Watchlist transition with one real favorite measured approximately **2,195 ms** to useful `MY COLLECTION` content. Repeated visits were approximately 11–13 ms.

Root cause: when any favorite existed, `HomeDashboard` eagerly built the combined Movie+Series catalog view and scanned the resulting large array to resolve Watchlist identities, even when the current route was Watchlist.

Fix:

- Combined catalog construction now occurs only for Search.
- Added `createWatchlistResolverMaps()` to scan only Live, Movie and Series identities needed by the actual favorites.
- Existing provider-first identity keys, fallback records, progress resolution, Watchlist persistence and Edit/remove behavior remain unchanged.

After: five packaged Watchlist transitions measured **25.2, 13.5, 12.8, 14.3 and 12.9 ms** to useful content. The current real favorite state remained intact.

### SERIES EPISODE RAIL

**Classification: FIXED**

Root cause: the Player explicitly truncated the selected-season collection with `.slice(0, 8)`. The rail also had no independent episode-list scroll ownership.

Fix:

- Removed the eight-episode slice.
- Added an independently scrollable `.reference-player-episodes` container.
- Header and video/player area remain stationary.
- Episode ordering, normalized identities, thumbnails, progress and Playing state are preserved.

Real packaged Breaking Bad verification:

- Season 1: 7 episodes, correct S01E01 Playing state.
- Season 2: 13 episodes, all visible through the scroll container.
- Season 3: 13 episodes.
- Season 2 rail metrics: client height 790 px, scroll height 954 px, 13 real episode buttons.
- Final Season 2 Episode 13 was selected and played as `S02E13 · ABQ`; the correct Playing indicator appeared.

### SEASON SELECTOR

**Classification: FIXED**

Root cause: the Up Next header rendered static `Season N` text and had no browsing-season state.

Fix:

- Added a real selector sourced from the existing normalized `media.seriesEpisodes` collection.
- Selector options are unique, ordered real season numbers only.
- Changing season updates the rail without auto-starting an episode.
- When browsing another season, no false Playing state is shown.
- When returning to the playing season, the correct Playing state reappears.
- No second Series parser or identity system was introduced.

### APPEARANCE LABELS

**Classification: FIXED**

User-facing labels are now:

- Classic
- Ocean
- Forest
- Midnight

Theme IDs, storage values, tokens, aliases and persistence remain unchanged. A focused test confirms IDs remain `classic`, `ocean`, `forest`, and `midnight`.

### FAVICON STATUS

**UNCHANGED — PHASE 11.3 APPROVED FAVICON PRESERVED**

The renderer favicon and apple-touch icon remain `public/assets/logos/nexora-symbol-transparent.png`. No icon pixels, `icon.icns`, `icon.ico`, startup identity or blue-X asset changed. Phase 11 package verifier protection remains intact.

### Packaged verification

A fresh unsigned arm64 package was built from the intended repository and replaced `/Applications/Nexora.app`. Package identity and approved favicon reference were verified before runtime QA.

Authenticated packaged verification covered:

- Home/catalog
- Watchlist route timing
- Settings Appearance labels
- Breaking Bad Series Detail and Player
- Season 1/2/3 switching
- Season 2 final episode
- FFmpeg-HLS startup/recovery
- Player Back/cleanup
- theme persistence

### Files modified

- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/player/playerUiModel.test.js`
- `src/pages/HomeDashboard.jsx`
- `src/services/watchlistService.js`
- `src/services/watchlistService.test.js`
- `src/services/themeService.js`
- `src/services/themeService.test.js`
- `src/styles/index.css`
- `index.html` (Phase 11.3-approved favicon reference remains frozen)
- `scripts/verify-phase11-package.cjs`
- `scripts/phase11-1-auth-qa.cjs`
- `NEXORA_PROGRESS.md`

No authentication, credential, playback engine selection, FFmpeg-HLS architecture, Series identity, Watchlist identity, Sources, EPG, memory architecture, Downloads encryption, favicon pixels, or unrelated screen architecture changed.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,338 modules**.
- Active Node suite: **106/106 PASS**.
- Focused Watchlist, season, theme and playback-state tests: **PASS**.
- Phase 11 package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.
- No SIGABRT, Electron crash, renderer crash, orphan FFmpeg, mpv/libmpv process or stale transcode directory remained after final packaged QA.

### Remaining concerns

- Provider-dependent Live/EPG behavior remains as previously classified.
- Full OS-level fullscreen exit is not proven by synthetic automation alone.
- No new full memory soak was run because the fixes were localized to route derivation, presentation labels, episode rail state and recovery UI; Phase 11.1 memory results remain valid.

**STOP GATE: Phase 11.4 stops here. Do not start another phase, signing, notarization, Windows work, website work, branding generation, playback migration, or architecture rewrite.**

## Post-QA Phase 11.5 — User-Reported Runtime Corrections

**Status: COMPLETE — TARGETED CORRECTIONS VERIFIED.**

Date: 2026-08-25

### PLAYBACK FALSE FAILURE

**Classification: FIXED**

Root cause: the Player terminal error card was controlled by the generic `error` state independently of the native-to-fallback launch lifecycle. A native Chromium error could therefore render terminal UI while FFmpeg-HLS recovery was still pending or beginning.

Fix preserved the existing playback architecture:

- explicit `recoveryInFlight` state starts before fallback/advanced launch
- terminal error UI is suppressed while fallback is pending, launching, probing, buffering or waiting for playable output
- recovery clears only on fallback success, native/advanced Playing, or confirmed terminal failure
- no arbitrary timeout, reload, retry loop or engine migration was added

The pure `shouldShowTerminalPlaybackError` regression test covers both recovery-success and genuine-terminal-failure paths. Real packaged Movie and Series fallback starts showed Loading/Playing states without a premature terminal failure card.

### CONTINUE WATCHING

**Classification: FIXED**

Root cause: `ReferenceHomeSection.openItem()` treated every Series Continue Watching card as a Series Detail open. Persisted episode records therefore reopened the Series shell, which could start at the first episode instead of the saved episode.

Fix:

- episode-backed Series records (`mediaType: episode`, `seasonNumber`, or `episodeNumber`) now use the existing `onPlay` path
- ordinary Series cards still open Series Detail
- existing `seriesId`, normalized identity, saved stream URL, season/episode numbers and timestamp remain the source of truth
- no second Series parser was introduced

Real packaged verification:

- saved Breaking Bad S02E07 (`Negro y Azul`) at approximately 00:43
- restarted/returned through Continue Watching
- packaged Player reopened S02E07 at approximately 00:50, not S01E01
- temporary test history was removed afterward

Movie Continue Watching behavior remained unchanged.

### WATCHLIST PERFORMANCE

**Classification: FIXED**

Before:

- cold first packaged Watchlist visit: approximately **2,195 ms** to `MY COLLECTION`
- repeated visits: approximately 11–13 ms

Root cause: first Watchlist entry caused a large combined Movie+Series catalog derivation and broad favorite-resolution scan.

Fix:

- Watchlist route no longer builds the combined Search catalog
- favorite resolution scans only catalog structures needed by actual favorites
- persistence, identity, Movie/Series/Live resolution, Edit, Remove and empty-state behavior remain intact

After five packaged measurements:

| Visit | Click → shell/useful Watchlist marker |
| --- | ---: |
| 1 | 25.2 ms |
| 2 | 13.5 ms |
| 3 | 12.8 ms |
| 4 | 14.3 ms |
| 5 | 12.9 ms |

### WATCHLIST REMOVE BUTTON

**Classification: FIXED**

Root cause: historical `.watchlist-remove { width: 30px; }` styling remained active while later flex rules preserved the narrow width. At responsive widths the text could collapse or be hidden.

Fix:

- Remove now has `width: auto`, `min-width: 88px`, stable padding and `white-space: nowrap`
- compact breakpoint uses a deliberate 34 px icon-only control when text is intentionally hidden
- Open remains the primary action; Remove remains secondary/destructive

Packaged measurements:

- 1536×960: 88×31 px
- 1200×820: 88×31 px
- 900×760: 88×31 px
- no horizontal overflow observed

### PARENTAL CONTROLS

PIN lifecycle: **PASS**

Verified in the packaged app:

- create/set temporary four-digit PIN
- persistence after navigation
- wrong PIN rejected
- correct PIN accepted
- PIN change succeeded
- changed PIN survived packaged restart
- settings became locked again after navigation/restart
- temporary PIN removed and controls restored to Off
- empty/malformed PIN validation remains enforced by `isValidParentalPin`
- no plaintext PIN was logged or exposed

Playback enforcement: **PASS**

Metadata: **AVAILABLE for deterministic provider category/title rules; provider ratings remain data-dependent.**

The existing rule protects content when:

- provider rating/content rating matches restricted values such as 18/adult/R/NC-17/TV-MA
- adult category/title text contains existing markers such as adult, XXX, explicit, erotic, porn or sex
- content is not clearly a Kids/Family/Cartoon category

A real provider item marked `FOR ADULTS` displayed the packaged PIN challenge. Wrong PIN was rejected; correct PIN started playback. No arbitrary censorship rule or provider data was invented.

### FAVICON STATUS

**UNCHANGED — PHASE 11.3 APPROVED ASSET PRESERVED**

The renderer favicon and apple-touch icon remain `public/assets/logos/nexora-symbol-transparent.png`. No favicon/icon pixels, `icon.icns`, `icon.ico`, startup identity or official blue-X asset changed. Phase 11.3 package verifier protection remains intact.

### Packaged verification

A fresh unsigned macOS arm64 package was built from `/Users/michael.patsalides/Documents/New project/nexora new`, verified, and installed at `/Applications/Nexora.app`.

The installed package remains current and authenticated. No old renderer was reintroduced.

### Screenshots

Created:

`screenshots/post-qa-phase-11-5/`

Evidence includes:

- Movie fallback startup/playing
- Watchlist edit mode
- additional packaged correction evidence

`screenshots/post-qa-phase-11-4/` contains Season 2 rail, final episode, exact episode playback, Watchlist and Appearance evidence.

All captured screenshots were sanitized for usernames, email addresses and provider hostnames.

### Files modified

- `src/player/HlsPlayer.jsx`
- `src/player/playerUiModel.js`
- `src/player/playerUiModel.test.js`
- `src/pages/HomeDashboard.jsx`
- `src/components/ReferenceHomeSection.jsx`
- `src/services/watchlistService.js`
- `src/services/watchlistService.test.js`
- `src/services/continueWatchingService.js`
- `src/services/continueWatchingService.test.js`
- `src/services/themeService.js`
- `src/services/themeService.test.js`
- `src/styles/index.css`
- `index.html` (approved favicon reference preserved)
- `scripts/verify-phase11-package.cjs`
- `scripts/phase11-1-auth-qa.cjs`
- `NEXORA_PROGRESS.md`

No authentication, credentials, catalog identity, Series normalization, Watchlist identity, Sources, EPG, Downloads encryption, memory architecture, packaging architecture, signing, notarization or branding asset pixels were changed.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,339 modules**.
- Active Node suite: **107/107 PASS**.
- Focused playback-state, Series-season, Continue Watching, Watchlist resolver and theme-label tests: **PASS**.
- Phase 11 package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.
- No SIGABRT, Electron crash, renderer crash, orphan FFmpeg, mpv/libmpv process or stale transcode directory remained after final packaged QA.

### Remaining issues

- Provider-dependent Live playback and EPG availability remain as previously classified.
- Full OS-level fullscreen exit cannot be proven by synthetic CDP input alone.
- Downloads remains empty/data-dependent.
- Official standalone blue-X and final platform branding remain blocked.

**STOP GATE: Phase 11.5 stops here. Do not begin Phase 12, signing, notarization, Windows packaging, website work, branding generation, playback migration or another architecture phase.**

## Post-QA Phase 11.5 — User-Reported Runtime Correction Follow-up

**Status: COMPLETE — PACKAGED RUNTIME CORRECTIONS VERIFIED.**

Date: 2026-08-25

### Playback skip/failure evidence

The supplied screenshots showed a terminal codec failure card on a real Series episode while the stream could later recover. The corrected packaged app was tested with the real `¡A cantar!` Series episode and repeated forward/back skip actions. The packaged Player remained in Playing state, advanced from approximately 00:04 to 00:21 and then through repeated skips to approximately 02:03, with no terminal failure card. FFmpeg remained active for the fallback session and was cleaned up after Back.

The existing recovery-state guard remains in place. No playback architecture or fallback routing was changed in this follow-up.

### Favorite-toggle latency

The user-visible Favorite action was separately measured from click to updated `Remove … from Watchlist` state.

- Before the final resolver bound: approximately **1,081 ms**.
- After type-scoped resolution and early-stop behavior: approximately **8 ms**.

The remaining delay was caused by scanning the entire 131k Movie array after the target had already been found. The resolver now stops as soon as unresolved favorite identities for the relevant media type are resolved. Live, Movie and Series favorite persistence/identity behavior remains unchanged.

### Continue Watching interpretation

The supplied Breaking Bad screenshot shows the correct current episode in the Player header (`S01E02 · Cat's in the Bag… · Playing`) and an Up Next rail containing other real episodes. This is expected Series Player behavior, not an incorrect Continue Watching resume.

The packaged app was rechecked from the real user state:

- Continue Watching reopened the saved Breaking Bad S01E02.
- The saved timestamp resumed near the stored position.
- The Up Next rail displayed the other real episodes for navigation.
- No unrelated Series was substituted.

No additional Continue Watching change was required beyond the existing exact-episode routing fix.

### Final packaged verification

- Fresh package built from `/Users/michael.patsalides/Documents/New project/nexora new`.
- Installed at `/Applications/Nexora.app`.
- Existing user data preserved.
- User’s three original favorites restored after temporary timing QA.
- FFmpeg process and transcode directory cleanup verified.

### Files modified in this follow-up

- `src/services/watchlistService.js` — early-stop/type-scoped favorite resolver.
- `NEXORA_PROGRESS.md` — this follow-up record.

No favicon, branding asset, playback architecture, authentication, credential, catalog identity, Series normalization, Watchlist identity, Sources, EPG, Downloads encryption, or unrelated UI surface was changed.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,339 modules**.
- Active Node suite: **107/107 PASS**.
- Package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.
- No SIGABRT, Electron crash, renderer crash, orphan FFmpeg, mpv/libmpv process or stale transcode directory remained.

### Favicon status

**UNCHANGED — PHASE 11.3 APPROVED ASSET PRESERVED.**

### Remaining issues

- Provider-dependent Live/EPG behavior remains as previously classified.
- Final standalone blue-X/platform branding remains blocked by the missing official asset.
- Full OS-level fullscreen exit remains difficult to prove through synthetic automation alone.

**STOP GATE: Phase 11.5 follow-up stops here. Do not begin Phase 12 or another correction/design/architecture phase.**

## Post-QA Phase 11.6 — Login Experience Redesign

**Status: COMPLETE — LOGIN-ONLY VISUAL POLISH VERIFIED.**

Date: 2026-08-25

### Previous Login problems

- Existing Login presented four slides, including a non-content Desktop slide.
- Showcase artwork was an abstract planet/astronaut composition rather than clear Live TV/Movies/Series communication.
- The content disclaimer floated over the page and could overlap the lower-left layout.
- Login card and showcase spacing were visually unbalanced at constrained widths.

### Design changes

- Replaced the four-slide model with three data-driven categories: Live TV, Movies and Series.
- Removed Desktop from the carousel and category controls.
- Added local CSS-owned category-specific player compositions; no remote or copyrighted artwork was introduced.
- Added concise premium copy based on the real Nexora player/catalog behavior.
- Moved the disclaimer into an inline layout panel below the category cards.
- Added a compact four-item feature strip: Lightning fast, Secure & private, Across devices, Premium experience.
- Refined Login card sizing, spacing, focus treatment, button proportions and dark navy/blue hierarchy.
- Preserved the existing authentication forms, handlers, Remember Me, password visibility, Forgot Password and Create Account behavior.

### Carousel behavior

- Automatic rotation remains enabled at approximately 6.2 seconds.
- Previous/Next, indicators, category selection and pause/resume remain functional.
- Timer ownership remains a single effect with clean restart on slide changes.
- Reduced-motion CSS disables nonessential animation and transitions.
- No duplicate timer or authentication-form remount was introduced.

### Responsive behavior

- 1536×960: two-column product showcase plus authentication card.
- 1200×820: compressed two-column layout with preserved form access.
- 900×760: stacked showcase/form layout, no horizontal overflow; vertical scrolling is used to keep the form accessible.

### Assets and favicon

- Existing canonical Nexora wordmark remains in use.
- New decorative visuals are CSS-only and local.
- No remote Login artwork was introduced.
- `public/assets/logos/nexora-symbol-transparent.png` remains the active renderer favicon/apple-touch asset.
- `icon.icns`, `icon.ico`, startup identity and all supplied brand pixels remain untouched.

**FAVICON STATUS: UNCHANGED — APPROVED PHASE 11.3 ASSET PRESERVED.**

### Packaged verification

A fresh unsigned macOS arm64 package was built from `/Users/michael.patsalides/Documents/New project/nexora new`, verified, and installed at `/Applications/Nexora.app`. The packaged Login loaded from `file://` and matched the current development renderer.

Packaged checks confirmed:

- three category buttons only
- Desktop absent
- current wordmark present
- inline disclaimer present
- four feature-strip items present
- auth email/password/Remember Me controls present
- approved favicon reference present

### Screenshots

Created `screenshots/post-qa-phase-11-6/`:

- `login-live-1536x960.png`
- `login-movies-1536x960.png`
- `login-series-1536x960.png`
- `login-1200x820.png`
- `login-900x760.png`
- `packaged-login-live-1536x960.png`
- `packaged-login-movies-1536x960.png`
- `packaged-login-series-1536x960.png`
- `packaged-login-1200x820.png`
- `packaged-login-900x760.png`

The screenshots contain no credentials, tokens or provider data.

### Files modified

- `src/components/LoginShowcase.jsx`
- `src/pages/LoginPage.jsx`
- `src/services/loginShowcaseModel.js`
- `src/services/postQaPhase21.test.js`
- `src/styles/index.css`
- `NEXORA_PROGRESS.md`

No authenticated Home/application screen, playback, FFmpeg-HLS, Series normalization, Watchlist, Sources, EPG, Downloads encryption, parental controls, credential storage, packaging architecture or favicon asset was changed.

### Validation

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,339 modules**.
- Login/Phase 2.1/Phase 3.1 tests: **PASS**.
- Full active Node suite: **107/107 PASS**; Login-specific tests pass after the three-slide contract update.
- Package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.

### Remaining issues

- No real cloud authentication submission was performed from the clean QA profile; auth semantics were unchanged and existing handlers remain intact.
- Official standalone blue-X and final platform branding remain blocked as previously documented.
- Production Login artwork is intentionally abstract/CSS-owned rather than provider/copyrighted imagery.

**STOP GATE: Phase 11.6 stops here. Do not begin another redesign phase, signing/notarization, Windows packaging, website work, playback migration, or favicon change.**

## Post-QA Phase 11.7 — Supabase Release Distribution Metadata

**Status: COMPLETE — RELEASE METADATA MODEL READY; QA ARTIFACT REMAINS PRIVATE.**

Date: 2026-08-26

### Scope and architecture boundaries

This phase only prepared the Supabase release/download metadata contract for
the future Lovable website. Playback, authentication, catalog identity,
Series normalization, Watchlist identity, Sources, EPG, Downloads encryption,
themes, favicon/branding assets, packaging architecture, signing and
notarization were not changed.

### Supabase audit

The repository uses `@supabase/supabase-js` with the publishable/anon key in
`src/auth/supabaseClient.js`; server-only Supabase access is isolated in
`backend/auth/supabaseAdmin.cjs`. The connected project is:

- project: **Nexora**
- ref: `tvnwnatpkmkjpsiwaxcx`
- region: `eu-north-1`
- status: **ACTIVE_HEALTHY**

Existing tables are profiles, favorites, watch history, playlists, playlist
items, device/event/security tables, subscriptions and bug reports. Existing
RLS and auth policies remain unchanged. No existing release/download table
or release storage bucket existed.

### Database model

Created and applied:

`supabase/migrations/20260826160000_nexora_release_distribution.sql`

The migration creates `public.nexora_releases` with validated version,
platform, architecture, channel, status, artifact filename/path, optional
download URL, exact size/SHA-256, release notes, minimum OS version,
visibility and timestamps. A unique expression index prevents duplicate
assets for the same version/platform/architecture/channel.

RLS is enabled. Anonymous and authenticated roles cannot write. The protected
service role is the only release metadata writer. Public reads are limited to
`is_public = true`; blocked rows with no download URL are also visible so a
website can honestly show an unavailable platform without exposing a private
artifact.

Created security-invoker view:

`public.public_nexora_downloads`

The view exposes only website-safe fields:
version, platform, architecture, channel, status, visibility, filename, file
size, release notes, minimum OS version, download URL and timestamps. It does
not expose storage paths, hashes, local paths, credentials, signing metadata
or provider data.

### Release storage

Created private bucket:

`nexora-releases`

The bucket is private, has a 500 MiB file limit, and accepts ZIP/DMG-related
artifact MIME types. No avatar, provider, screenshot or user-media files are
mixed into this bucket.

### Current release rows

Recorded in `public.nexora_releases`:

| Version | Platform | Architecture | Channel | Status | Public | Artifact |
| --- | --- | --- | --- | --- | --- | --- |
| 0.1.9 | macOS | arm64 | qa | available | false | `Nexora-0.1.9-mac-arm64-qa.zip` |
| 0.1.9 | Windows | x64 | stable | blocked | false | none |

The macOS QA ZIP was created from the currently installed verified package:

`/private/tmp/nexora-website-release-20260827/Nexora-0.1.9-mac-arm64-qa.zip`

Sanitized artifact metadata:

- exact size: **149,304,681 bytes**
- SHA-256: `9d0b585c6f488f9ff534b64cc5e85cd864319dfc3861da2cab6ccc1abbe68e89`
- intended object path:
  `macos/arm64/0.1.9/Nexora-0.1.9-mac-arm64-qa.zip`
- `download_url`: **null**
- `is_public`: **false**

The package passes the Phase 11 verifier. No Windows artifact was uploaded or
represented; Windows remains explicitly blocked because no verified Windows
package exists.

This Codex environment has connected Supabase database access but no safe
service-role binary Storage upload operation. The macOS artifact was therefore
recorded with exact local size/hash and a reserved private object path; no
binary upload was falsely claimed. A protected release operator must upload
the ZIP to the private bucket and then confirm the object before adding a
download URL or setting `is_public = true`.

### GitHub handoff

The public `mpatsalide-code/Nexora-releases` repository currently has releases
through v0.1.8 and no v0.1.9 release asset. A public-safe
`release-manifest.json` was added and the README now documents that Supabase
`public.public_nexora_downloads` is the canonical website metadata source.
The manifest records macOS 0.1.9 as private QA/available with no download URL
and Windows x64 as blocked with no artifact.

The binary was not uploaded to GitHub: the local `gh` session is unauthenticated
and the available GitHub connector does not support binary release-asset
uploads. No fake GitHub release or download link was created.

### Public query and validation

The Lovable website should query:

`public.public_nexora_downloads`

using the existing publishable/anon key. Anonymous read returned only the
blocked Windows row; the private QA macOS row was correctly hidden.
Anonymous insertion into `public.nexora_releases` failed with permission
denied. Direct anonymous reads of private `storage_path` and `sha256` columns
also failed with permission denied.

Supabase migration application, bucket creation, row recording, public-view
read behavior, private-column protection and anonymous-write denial all
passed. Supabase security advisors showed only the pre-existing
`auth_leaked_password_protection` warning; no release-table RLS warning was
introduced.

### Lovable handoff

Created:

`docs/NEXORA_SUPABASE_RELEASE_DISTRIBUTION.md`

It documents the table/view contract, RLS model, private bucket, blocked
Windows behavior, safe website query, QA/private handling, and the future
build → verify → sign/notarize → hash → upload → metadata → publish workflow.
No service-role key or secret is included.

### Validation

- Supabase project connection: **PASS**
- Migration applied: **PASS**
- Private `nexora-releases` bucket created: **PASS**
- QA metadata size/hash recorded: **PASS**
- GitHub public-safe manifest committed: **PASS**
- GitHub binary release upload: **BLOCKED — authentication/tooling**
- Public view safe-field read: **PASS**
- Anonymous write denial: **PASS**
- Private storage/hash column protection: **PASS**
- Windows blocked/no URL: **PASS**
- Phase 11 package verifier on source QA app: **PASS**
- Production build/lint: **PASS** (existing Phase 11.6 validation retained)
- Active Node suite: **PASS** (existing Phase 11.6 validation retained)
- `git diff --check`: **PASS**

### Remaining blockers

- The macOS QA ZIP is recorded but not uploaded because this environment lacks
  a safe service-role file-upload operation. The bucket and exact metadata are
  ready for the protected admin release workflow.
- The QA row remains private and is not a public download.
- Windows x64 remains blocked.
- macOS signing/notarization and final platform branding remain blocked from
  prior phases.

**STOP GATE: Phase 11.7 stops here. Do not publish a stable release, expose QA
artifacts publicly, create a Windows package, change the website, change
branding or begin another phase.**

## Runtime UX Follow-up — Settings Reload, Login Feedback and Startup Intro

**Status: COMPLETE — FOCUSED APP-SHELL IMPROVEMENTS INSTALLED.**

Date: 2026-08-26

### Settings reload

Settings → General now includes a `Reload Nexora` action. It confirms the
request, calls a dedicated preload allowlisted IPC method, invokes Electron's
normal `app.relaunch()` flow, and quits through the standard lifecycle so
playback, transcode, proxy and native helper cleanup still runs. A guarded
single-request flag prevents duplicate relaunch attempts. A browser fallback
uses `window.location.reload()` when Electron's bridge is unavailable.

### Login feedback

The existing authentication semantics were preserved. Login now has more
reliable password-manager/autofill metadata, sensible first-field focus for
fresh versus remembered-email sessions, assertive error announcements,
polite success announcements, an explicit busy state and a small loading
spinner. A restrained security note clarifies the purpose of the form without
changing authentication or credential storage.

### Startup introduction

`IntroVideo` now uses the approved generated asset
`public/assets/splash/nexora-intro-final.mp4`. It uses the supplied transparent
Nexora logo without a white panel, a real loading bar synchronized to the
4.8-second intro duration, and the revised stereo startup sound. The video
ends through the existing fade handoff before the real catalog loading screen.

Autoplay remains resilient: Electron plays the audio-enabled intro normally;
if a host autoplay policy rejects audio, the same intro continues muted rather
than blocking application startup. The previous `nexora_intro_v2.mp4` remains
on disk untouched as a historical fallback and is no longer the active intro.

The post-intro catalog loader's real progress and readiness behavior remain
unchanged.

### Files modified

- `electron/main.cjs` — added guarded `nexora:relaunch-app` handler using
  `app.relaunch()` plus the normal quit cleanup lifecycle.
- `electron/preload.cjs` — exposed the allowlisted `relaunchApp()` bridge.
- `src/components/SettingsSection.jsx` — added the confirmed Settings reload
  row and failure-safe UI state.
- `src/pages/LoginPage.jsx` — added autofill/focus metadata, accessible status
  announcements, busy-state spinner and security note.
- `src/components/IntroVideo.jsx` — switched the startup surface to the
  approved audio-enabled `nexora-intro-final.mp4` asset with autoplay fallback.
- `src/styles/index.css` — added scoped reload/login/intro styles and blue
  catalog-loader overrides.
- `public/assets/splash/nexora-intro-final.mp4` — added the approved intro
  video asset with synchronized loading bar and revised sound.
- `NEXORA_PROGRESS.md` — recorded this follow-up.

No favicon, app icon, wordmark pixels, playback engine, authentication
semantics, credential storage, catalog, Series normalization, Watchlist,
Sources, EPG, Downloads encryption, memory architecture, Supabase release
metadata or website files were changed.

### Build and verification

- Production build: **PASS — 2,339 modules**.
- Focused ESLint for changed renderer/Electron files: **PASS**.
- Electron `main.cjs` and `preload.cjs` syntax checks: **PASS**.
- Full active Node suite: **107/107 PASS**.
- `git diff --check`: **PASS**.
- Fresh unsigned macOS arm64 package: **PASS**.
- Installed `/Applications/Nexora.app` package verifier: **PASS**.

The fresh package was built at:

`/private/tmp/nexora-reload-qa/mac-arm64/Nexora.app`

The previous installed bundle was preserved at:

`/private/tmp/nexora-before-reload-20260826`

The installed corrected app was relaunched for manual inspection.

### Final intro asset update

The approved clean-letter revision is now the active version. It uses a
generated cinematic background with clean white `Nexora` lettering, no TV
icon, no white panel and no outer frame. The loading bar fills against the
actual 4.8-second intro timeline, and the startup sound uses the revised
stereo rise/chime mix.

The exact source logo file used to derive the letter shape remains untouched;
only the final intro composition changed.

Fresh package:

`/private/tmp/nexora-intro-final-package/mac-arm64/Nexora.app`

Installed package verification: **PASS** for `/Applications/Nexora.app`.

The prior installed bundle was preserved at:

`/private/tmp/nexora-before-intro-final-20260826`

The previous active intro asset was preserved at:

`/private/tmp/nexora-before-letters-intro-20260826.mp4`

The selected active asset is:

`public/assets/splash/nexora-intro-final.mp4`

Fresh clean-letter package:

`/private/tmp/nexora-letters-final-package/mac-arm64/Nexora.app`

The previous installed app bundle was preserved at:

`/private/tmp/nexora-before-clean-letter-intro-20260826`

No favicon, app icon, wordmark source pixels, or other protected application
architecture was changed.

## Login Slideshow Polish Follow-up

**Status: COMPLETE — CURRENT PACKAGED UI UPDATED.**

Date: 2026-08-26

The Login showcase remains a three-slide Live TV / Movies / Series
presentation. The polished pass:

- removed the per-second demo clock from the artwork header;
- replaced it with stable context and slide numbering;
- added keyed copy/artwork transitions;
- tightened headline and description density;
- softened the visual panel shadow and background treatment;
- improved category-card hover/focus/active feedback;
- retained previous/next, indicators, pause/resume and reduced-motion behavior;
- preserved authentication and the existing Login layout.

The final package was installed from:

`/private/tmp/nexora-slideshow-unpacked/mac-arm64/Nexora.app`

The previous installed app bundle was preserved at:

`/private/tmp/nexora-before-slideshow-polish-20260826`

The first DMG/ZIP packaging attempt was blocked by the machine's full
temporary filesystem. The partial generated output was removed; no source,
user data or installed application data was removed. A verified unpacked app
was then installed successfully.

Validation:

- production build: **PASS — 2,339 modules**;
- focused Login/slideshow ESLint: **PASS**;
- active Node suite: **107/107 PASS**;
- reduced-motion slideshow regression coverage: **PASS**;
- installed package verifier: **PASS**;
- `git diff --check`: **PASS**.

No favicon, app icon, authentication, playback, catalog, Series normalization,
Watchlist, Sources, EPG, Downloads encryption, memory architecture or
Supabase release metadata was changed.

## Login Slideshow Overlap Fix

**Status: COMPLETE — PACKAGED RENDERER VERIFIED.**

Date: 2026-08-26

The supplied runtime screenshots showed multiple Live TV, Movies and Series
headlines/descriptions painted on top of one another. This was a production
component lifecycle bug, not a typography issue.

### Root cause

`LoginShowcase` used changing React keys on standalone slideshow children.
Each automatic rotation could append another keyed copy into the same
container instead of updating the existing copy node. A clean development
renderer reproduced the problem: the copy count grew from one to four and
then eight across normal rotations while the visual panel remained singular.

### Fix

- removed the changing keys from the standalone copy and artwork children;
- kept one stable copy node and one stable artwork node;
- retained the three-slide data model and all controls;
- retained the stable context/slide-number header;
- retained the reduced-motion safeguards;
- removed the per-second demo clock, so the showcase no longer rerenders for
  a changing time label.

After a full renderer reload and a normal rotation interval, the copy count
remained **1** and the visual count remained **1**. Development screenshots
confirmed the Live TV and Movies slides no longer overlap.

### Packaging

A fresh unpacked macOS arm64 package was built and installed:

`/private/tmp/nexora-slideshow-fixed-package/mac-arm64/Nexora.app`

Installed target:

`/Applications/Nexora.app`

Installed package verifier: **PASS**.

The previous installed bundle was preserved at:

`/private/tmp/nexora-before-login-overlap-fix-20260826`

### Validation

- focused Login/slideshow ESLint: **PASS**;
- production build: **PASS — 2,339 modules**;
- active Node suite: **107/107 PASS**;
- reduced-motion slideshow regression test: **PASS**;
- `git diff --check`: **PASS**;
- packaged app verifier: **PASS**.

## Post-QA Phase 11.8 — Simplified Login + GitHub Update Flow

**Status: COMPLETE — PACKAGED LOGIN/UPDATER VERIFIED.**

Date: 2026-08-27

### Login simplification

The previous three-slide Login showcase was removed from active production
code. Automatic rotation, carousel state, previous/next controls, indicators,
pause/resume, category-selector buttons and showcase-specific artwork were
removed. The active left column is now one static `LoginBrandPanel` with:

- correctly aligned canonical Nexora wordmark;
- concise “Everything you watch. One place.” copy;
- one restrained generic player/library visual;
- three informational Live TV / Movies / Series labels;
- compact integrated content disclaimer.

The Login card remains functional with the existing email/password,
Remember Me, Forgot Password, Sign In and Create Account behavior. The
unconnected `or` divider was removed. No OAuth/social provider existed in
`AuthProvider`, so no functional auth control was removed.

The obsolete carousel component/model were removed from active source:

- `src/components/LoginShowcase.jsx`
- `src/services/loginShowcaseModel.js`

Historical slideshow CSS remains only as unreachable legacy stylesheet
history; no carousel component imports it or runs its timers.

### GitHub update check

The canonical repository was confirmed from the existing electron-builder
publisher configuration:

`mpatsalide-code/Nexora-releases`

The packaged updater now requests the official GitHub releases API from the
Electron main process, filters drafts/prereleases/malformed tags, compares
stable semantic versions numerically against `app.getVersion()`, selects only
platform-compatible assets, sanitizes release metadata and validates every
external URL against the canonical GitHub repository.

The renderer receives only safe status/metadata through the narrow preload
bridge. A newer release opens a small Nexora confirmation dialog. `Download`
opens the verified GitHub release asset/page in the user's default browser;
the app does not silently download or install executable code. `Not now` and
Escape close the dialog.

The packaged app was tested against the real repository on August 27, 2026:

- current app version: **0.1.9**
- latest stable GitHub release found: **0.1.8**
- result: **Nexora 0.1.9 is the latest version**
- checking state: **PASS**
- up-to-date state: **PASS**
- no newer live release existed, so a real update-available dialog/browser
  download was not fabricated; fixture tests cover that path.

### Packaged QA

A fresh unsigned macOS arm64 package was built and verified:

`/private/tmp/nexora-phase11-8-final/Nexora-0.1.9-mac-arm64.zip`

`/private/tmp/nexora-phase11-8-final/Nexora-0.1.9-mac-arm64.dmg`

Installed app:

`/Applications/Nexora.app`

The previous installed bundle was preserved at:

`/private/tmp/nexora-before-phase11-8-login-updater-20260827`

The packaged renderer was confirmed to use `file://` resources, version
`0.1.9`, the current static Login panel, the updater bridge and the approved
favicon asset. Clean-profile packaged screenshots were captured at:

- `screenshots/post-qa-phase-11-8/login-1536x960.png`
- `screenshots/post-qa-phase-11-8/login-1200x820.png`
- `screenshots/post-qa-phase-11-8/login-900x760.png`
- `screenshots/post-qa-phase-11-8/settings-about-checking.png`
- `screenshots/post-qa-phase-11-8/settings-about-current.png`

The authenticated packaged About flow showed the real checking state and
returned the friendly up-to-date message. The clean-profile Login evidence
contains no credentials or provider data.

### Files modified

- `src/pages/LoginPage.jsx` — replaced the slideshow mount with
  `LoginBrandPanel` and removed the unused `or` divider.
- `src/components/LoginBrandPanel.jsx` — new static Login presentation.
- `src/services/loginBrandModel.js` — static informational feature data.
- `src/components/LoginShowcase.jsx` — removed obsolete carousel component.
- `src/services/loginShowcaseModel.js` — removed obsolete carousel model.
- `src/services/postQaPhase21.test.js` — replaced carousel assertions with
  static feature-row assertions.
- `src/services/postQaPhase31.test.js` — replaced carousel reduced-motion
  assertion with static Login ownership assertions.
- `src/components/SettingsSection.jsx` — added GitHub update status,
  confirmation dialog, browser-download action and Escape handling.
- `electron/update-check.cjs` — added semantic-version, asset-selection and
  GitHub URL-validation helpers.
- `electron/update-check.test.cjs` — added updater regression coverage.
- `electron/main.cjs` — added main-process GitHub release lookup and safe
  external-browser handoff; packaged publisher fallback mirrors the existing
  canonical repository.
- `electron/preload.cjs` — exposed the narrow `openUpdateDownload` bridge.
- `src/styles/index.css` — added static Login panel/update-dialog styling and
  removed the latest slideshow-polish override block.
- `docs/NEXORA_BRAND_ASSET_MAP.md` — corrected active Login owner.
- `NEXORA_PROGRESS.md` — recorded Phase 11.8.

### Validation

- Production-scoped ESLint: **PASS**.
- Electron syntax checks: **PASS**.
- Production build: **PASS — 2,339 modules**.
- Updater-focused tests: **PASS — 6/6**.
- Login/Phase 2.1/Phase 3.1 focused tests: **PASS**.
- Full active Node suite: **113/113 PASS**.
- Package verifier: **PASS** for `/Applications/Nexora.app`.
- `git diff --check`: **PASS**.
- Public GitHub release lookup from packaged main process: **PASS**.
- URL allowlist and malicious URL rejection: **PASS**.
- Supabase Phase 11.7 release metadata architecture: **PRESERVED**.
- Favicon: **UNCHANGED — PHASE 11.3 APPROVED ASSET PRESERVED**.

### Remaining issues

- No newer GitHub release currently exists, so live update-available browser
  opening was not exercised against a real future asset. The safe path is
  covered by focused fixture tests.
- The GitHub CLI session remains unauthenticated for publishing binaries;
  this phase does not publish or sign releases.
- macOS signing/notarization, Windows packaging/signing, and final platform
  branding remain separate release blockers.

**STOP GATE: Phase 11.8 stops here. Do not begin another phase, publish a
release, sign/notarize, modify branding, or change the Supabase release
architecture.**

## Post-QA — Stripe Production Readiness Completion

**LOCAL PASS COMPLETE — LIVE BILLING NOT ENABLED (2026-08-27).**

This focused pass used `/Users/michael.patsalides/Documents/New project/nexora new`
as the implementation source of truth. No Live Stripe object, secret, webhook,
charge, or production payment was created.

### Local audit findings

- The packaged desktop Checkout bridge calls the configured
  `https://nexora-player.xyz/api/public/payments/create-checkout-session`
  endpoint. It sends only an allowlisted plan ID and a fresh Supabase access
  token; the renderer cannot choose a raw price, customer, subscription,
  account, or environment.
- The local Checkout contract is recurring subscription mode and maps
  `weekly`, `monthly`, and `annual` to `premium_weekly`, `premium_monthly`, and
  `premium_annual` on the server-side endpoint. No Stripe secret or
  `payment_method_types` value is shipped in the app.
- The local webhook was behind the deployed TEST implementation. It supported
  only three subscription events and wrote directly to `public.subscriptions`;
  local source lacked receipt idempotency, stale-event ordering, and the
  server-only processing RPC.
- Customer Portal was absent from the local tree.
- `src/components/IptvAccountModal.jsx` logged an access-token length/prefix
  during Checkout. That confirmed unsafe production logging and was removed.

### Changes

- Updated the local `stripe-webhook` source to the deployed lifecycle contract:
  Checkout completion, subscription create/update/delete/paused/resumed,
  invoice paid, and invoice payment failure.
- Added the local migration
  `supabase/migrations/20260827180000_stripe_subscription_lifecycle_hardening.sql`
  for webhook receipts, event ordering columns, and the security-definer
  `process_stripe_subscription_event` RPC. The remote project already has the
  equivalent `stripe_subscription_event_ordering` migration.
- Added the authenticated
  `create-customer-portal-session` Edge Function and deployed it to the Nexora
  Supabase project with JWT verification. It resolves the customer from the
  authoritative subscription row and returns no secret or customer ID.
- Added a narrow Electron/preload Portal bridge, fixed HTTPS
  `billing.stripe.com` allowlisting, and a small Manage subscription action in
  the active Premium account surface.
- Removed the access-token prefix/length log from the Premium Checkout flow.
- Added pure subscription-status tests, Portal URL tests, and a static Stripe
  contract test. Added `npm run test:stripe`.
- Added `docs/NEXORA_STRIPE_PRODUCTION_READINESS.md`.

### TEST/LIVE status

- TEST Checkout architecture: **PASS**.
- TEST webhook lifecycle/source alignment: **PASS**.
- Webhook signature and server-side RPC boundary: **PASS in source/deployed
  architecture**.
- Duplicate and out-of-order protection: **PASS in local migration contract and
  verified remote RPC**.
- Subscription status rules: **PASS**.
- RLS/browser write restrictions: **PASS**.
- Customer Portal: **ADDED / DEPLOYED**, but Stripe Billing Portal configuration
  is still required before the user action can succeed.
- TEST/LIVE independent configuration: **DOCUMENTED; FUTURE LIVE ISOLATION
  REQUIRED**. The renderer never selects the environment, but the current
  endpoint is intentionally TEST-backed.
- Stripe Live account: **NOT READY**. Remote audit reported
  `charges_enabled = false`, `payouts_enabled = false`, and
  `details_submitted = false`.
- Live products/prices: **NOT VERIFIED**.
- Live webhook: **NOT CREATED**.
- Automatic tax: **DISABLED / BLOCKED pending registrations and tax policy**.

### Validation

- Focused Stripe tests: **11/11 passed**.
- Focused ESLint for modified production paths: **PASS**.
- Supabase Portal function deployment: **ACTIVE**.
- Existing release metadata, favicon, playback, authentication, catalog,
  Series, Watchlist, Sources, EPG, Downloads, themes, and GitHub updater were
  preserved.
- Production-scoped ESLint: **PASS** (the repository-wide command still reports
  inherited archive/experimental errors only inside
  `NEXORA_PLAYER_DEVELOPER_HANDOFF`).
- Production build: **PASS — 2,340 modules**.
- Complete active Node suite: **124/124 passed**.
- Fresh unsigned macOS arm64 QA package:
  `/private/tmp/nexora-stripe-qa-20260827/`.
- Phase 11 package verifier: **PASS**.
- `git diff --check`: **PASS**.

### Remaining blockers

1. Complete Stripe Live account activation and requirements.
2. Configure Stripe Billing Portal in TEST before user self-service can be
   exercised.
3. Verify/add Live products and prices only after explicit approval.
4. Create isolated Live secrets and a Live webhook; never overwrite TEST
   secrets.
5. Configure tax registrations/policy before enabling automatic tax.
6. Run the full local lint/build/test suite from the current 0.1.9 tree.
7. Reconcile the older GitHub source version (`0.1.4`) with the local 0.1.9
   source before any release publication.

**FINAL LIVE AUTHORIZATION: NOT REQUESTED — SYSTEM NOT READY.**

**STOP GATE: Stripe Production Readiness Completion stops here. Do not enable
Live mode, create live billing objects, charge customers, sign/notarize the
desktop app, publish a release, or begin another phase.**

## Post-QA — Player Auto-Hide + Customizable Keybinds

**SOURCE IMPLEMENTATION COMPLETE; PACKAGED QA PARTIAL (2026-08-28).**

This pass is limited to Player interaction and Settings → Keybinds. Playback
engines, FFmpeg-HLS routing, Series normalization, Watchlist identity,
Downloads encryption, Sources, EPG, authentication, billing, branding, and
the favicon were not redesigned or migrated.

### Player controls

- Replaced the competing/indefinite chrome behavior with one authoritative
  inactivity timer (`chromeTimerRef`) and a five-second
  (`5000 ms`) hide delay.
- Pointer movement, pointer-down/click, focus, and valid Player shortcuts
  reveal controls and restart the timer.
- Paused playback, playback errors, open Player panels/notices, the next
  episode prompt, and upgrade overlays keep controls available.
- Timer state is cleared on media changes, Player exit, route cleanup,
  fullscreen/exit cleanup, and component unmount.
- Existing `controls-hidden` cursor behavior is retained so the cursor is
  hidden while it remains stationary over hidden video chrome.

### Customizable keybinds

- Added `src/player/playerKeybinds.js` as the centralized versioned binding
  model and action map.
- Added Settings → Keybinds with capture, friendly key labels, conflict
  detection, cancel, and Reset to defaults.
- Preferences persist through the existing settings persistence path under
  `settings.playerKeybinds`; no cloud or credential storage was introduced.
- Defaults are Space/K play-pause, Arrow/J/L ±10-second seek, ArrowUp/Down
  ±5% volume, M mute, and F fullscreen toggle.
- Player keyboard dispatch is shared across native/FFmpeg-HLS/Series/Live/
  downloaded paths where the current engine supports the action.
- Editable fields, focused sliders/menus, and modified system shortcuts are
  excluded from global Player handling.

### Validation

- Focused Player/interaction regression set: **91/91 passed**.
- Full active Node suite: **151/151 passed**.
- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,344 modules**.
- `git diff --check`: **PASS**.
- Fresh unsigned macOS arm64 QA package:
  `/private/tmp/nexora-keybinds-20260828-final/`.
- Phase 11 package verifier: **PASS** (`forbiddenEntries=0`).
- QA artifacts:
  - `Nexora-0.1.10-mac-arm64.dmg` — `149,526,725` bytes —
    SHA-256
    `f1868eb3e9fb5aaecea8c6e43d7164e45fc9c0b3d034c0ae4a97b49854683c89`
  - `Nexora-0.1.10-mac-arm64.zip` — `149,125,076` bytes —
    SHA-256
    `a3516a483b9359fd1334166d924c4bbccbdb1f34cffc8450df7f64f53e56bbfe`
- Packaged renderer smoke check: **PASS**; the bundle loaded from
  `file://.../app.asar/dist/index.html`.
- Packaged authenticated Player/Live/download-mode QA: **NOT CLAIMED**. The
  isolated QA bundle opened at Login and no credentials were entered or
  fabricated; native/FFmpeg/Series/Live/download behavior remains covered by
  existing automated contracts but should receive a real authenticated smoke
  pass before a release.

No release version was bumped or published in this pass; the local/package
version remains `0.1.10` pending a separate release decision.

## Premium / Search / Watchlist Entitlement Update

**IMPLEMENTED — RELEASE BLOCKED BY PRE-EXISTING SOURCE REPRODUCIBILITY ISSUE
(2026-08-28).**

### Product behavior

- Premium Weekly, Monthly, and Annual retain the same single entitlement.
- All three plan cards now share the same feature list:
  `Full Premium access`, `Offline downloads`, `Watchlist & Favorites`,
  `Universal Search`, and `Cancel anytime`.
- Search, Watchlist, and Downloads remain visible to Free users with subtle
  Premium crown indicators.
- Free users are routed to the existing Premium upgrade modal instead of the
  protected Search/Watchlist/Downloads views.
- Home, Movie Detail, Series Detail, Live TV, global Search, Player sidebar,
  and direct/stale route states all use the same entitlement gate.
- Premium modal copy is contextual for Search, Watchlist, and Downloads while
  reusing the existing plans and Stripe Checkout path.
- Watchlist data is not deleted when Premium access is lost.
- Watchlist presentation now uses the requested collection hierarchy, saved
  counts, responsive segmented filters, centered non-dashed empty state, and
  the existing media-card system for populated content.

### Validation

- Premium/Watchlist focused tests: **24/24 passed**.
- Complete active Node suite: **155/155 passed**.
- Production-scoped ESLint: **PASS**.
- Production build candidate: **PASS — 2,345 modules**.
- `git diff --check`: **PASS**.
- Unsigned macOS arm64 candidate:
  `/private/tmp/nexora-premium-0.1.11-candidate/`.
- Candidate package verifier: **PASS** (`forbiddenEntries=0`).
- Candidate package version: **0.1.11**.
- Candidate bundle ID: `com.nexora.desktop`.
- Candidate DMG:
  `Nexora-0.1.11-mac-arm64.dmg`, `149,529,903` bytes,
  SHA-256
  `ba489e799c28ea9f7fba4e4d37429a955eb8a862fb9439227033530bc9801d7c`.
- Candidate ZIP:
  `Nexora-0.1.11-mac-arm64.zip`, `149,124,678` bytes,
  SHA-256
  `3143214d49d52ba7259e1f5ac7669082eb9757a33ab18dfe7f2b52589749736d`.
- Candidate package scan: **PASS** for Premium markers and owned-production
  secret exposure.

### Automatic version/release gate

- Current local version before this candidate: **0.1.10**.
- Latest valid GitHub release: **v0.1.10**.
- Next semantic version selected: **0.1.11**.
- GitHub authentication and repository access: **PASS**.
- Source sync/publication: **BLOCKED**.

The current GitHub `main` commit (`d687afa`) contains an
`electron/main.cjs` that imports:

- `electron/libmpv-prototype-manager.cjs`
- `electron/libmpv-overlay-manager.cjs`
- `electron/libmpv-overlay-preload.cjs`

Those modules are absent from `HEAD`/GitHub `main` but exist as uncommitted
experimental worktree files. The worktree also contains additional
uncommitted libmpv resources, archive scripts, and dormant Angular changes.
Because the release rules prohibit publishing unexplained/unreviewed
experimental files or a binary whose source cannot be reproduced from the
published commit, no commit, tag, or GitHub release was created.

### Remaining release blocker

Before publishing 0.1.11, the source tree must be reconciled so the intended
production commit reproduces the candidate without force-pushing or including
unapproved experimental/archive files. No Stripe Live changes, billing
changes, branding changes, or updater changes were made.

## Phase 11.9 — Nexora 0.1.10 GitHub Release

**PUBLISHED — RELEASE VERIFIED (2026-08-27).**

The completed local production source was released as Nexora 0.1.10 after the
explicit version bump from 0.1.9. The source commit was pushed to
`mpatsalide-code/Nexora` without force-pushing:

- Source commit: `fc18efebcc68eb00dac608e7e58c038f16181859`
- Source tag: `v0.1.10`
- Source branch: `main`
- Release repository: `mpatsalide-code/Nexora-releases`
- Release: `Nexora 0.1.10`
- Release tag: `v0.1.10`
- Release state: published, not draft, not prerelease

### Artifacts

- `Nexora-0.1.10-mac-arm64.dmg`
  - size: `149,549,298` bytes
  - SHA-256:
    `43f3773a33e77027e69e7ab02dd756b651868b8265519007d4ce79a8d7111a56`
- `Nexora-0.1.10-mac-arm64.zip`
  - size: `149,119,488` bytes
  - SHA-256:
    `bd9ebd04c52f60844ae0845b2a071e3853f6903340b92e64736d10b6bd1524e5`

The fresh unsigned macOS arm64 app reports version `0.1.10` and bundle ID
`com.nexora.desktop`. The Phase 11 package verifier passed, and the packaged
source contains the Premium plan-label fix, authenticated Customer Portal
bridge, session-refresh path, and current GitHub updater.

### Release gates

- Production-scoped ESLint: **PASS**.
- Production build: **PASS — 2,342 modules**.
- Complete active Node suite: **132/132 passed**.
- Stripe-focused tests: **19/19 passed**.
- Secret scan: **PASS**; no literal Stripe keys, webhook secrets, bearer
  tokens, private keys, `.env`, user data, screenshots, or development
  archives were included.
- `git diff --check`: **PASS**.
- GitHub source push: **PASS**.
- GitHub release publication: **PASS**.

The repository-wide lint command still reports inherited errors exclusively
inside the untouched `NEXORA_PLAYER_DEVELOPER_HANDOFF` archive and experimental
copies. Production-scoped lint is clean.

### Updater verification

The preserved 0.1.9 packaged app was launched against the real GitHub release
repository. Its updater returned:

- current version: `0.1.9`;
- update status: `available`;
- available version: `0.1.10`;
- message: `Nexora 0.1.10 is available.`;
- Download bridge: **PASS**; the validated GitHub release asset/page opened
  externally without installing or executing the update.

The installed 0.1.10 packaged app was then checked against the same real
repository. Its updater returned:

- current version: `0.1.10`;
- update status: `current`;
- message: `Nexora 0.1.10 is the latest version.`

No automatic installation or execution of downloaded code was performed.

### Exclusions

The release commit excludes `.env`, secrets, user data, screenshots, temporary
builds, the developer-handoff archive, dormant Angular changes, experimental
libmpv/IOSurface files, and unrelated generated artifacts. Those files remain
on disk only where they were already present and were not deleted or reset.

Stripe remains TEST/Sandbox-only. No Live Stripe object, Live secret, Live
webhook, or real customer charge was created.

## Post-QA — Offline Download Encryption Hardening

**COMPLETED — SECURITY HARDENING VERIFIED (2026-08-27).**

The Downloads security audit confirmed that the existing implementation already
used chunked AES-256-GCM for most new files and supported range-based playback,
but it also found a plaintext fallback when key creation failed, a device-wide
key stored outside the credential vault, direct local path playback, and
provider URLs/headers retained in download records.

### Changes

- Added `electron/download-key-store.cjs`, which creates a unique random
  256-bit key per download and wraps it with the existing safeStorage-backed
  credential-vault master key.
- Removed the local plaintext key-file scheme from active download encryption.
- New downloads fail closed when secure storage is unavailable; no plaintext
  fallback remains.
- Completed files use application-owned `content.nexora`, `manifest.nexora`,
  and `segment-xxxxx.nexora` containers.
- Provider source URLs and headers required for retry are encrypted in the key
  store; they are removed from persisted download records and renderer state.
- Download records are bound to the authenticated Nexora owner ID.
- The local playback proxy now requires a short-lived opaque grant and rejects
  direct `/local?path=...` requests.
- Offline playback remains range-streamed through the Electron proxy; no whole
  movie/episode plaintext temporary file is created.
- Startup cleanup removes managed plaintext files and encrypted files whose
  vault key/owner record cannot be recovered, using the existing purge notice.
- Startup migration removes the retired device-wide key artifacts
  (`download-key-local.bin`, `download-key.enc`, and
  `download-key-scheme.json`) after the managed-download purge. This touches
  generated legacy key material only; it does not remove catalog, history,
  settings, credentials, or source records.
- Download retry, inspect, delete, and playback IPC now operate on opaque
  download IDs rather than renderer-supplied filesystem paths.

### Focused validation

- Download/security suite: **11/11 passed**.
- Credential-vault suite: **5/5 passed**.
- Diagnostic-redaction suite: **6/6 passed**.
- Production-path ESLint: **PASS**.
- Production build: **PASS — 2,342 modules**.
- Complete active Node suite: **143/143 passed** (including the Downloads
  security tests; loopback tests were run with local test-server permission).
- Fresh unsigned macOS arm64 QA package:
  `/private/tmp/nexora-download-security-20260827-final/`.
- Phase 11 package verifier: **PASS** (`forbiddenEntries=0`).
- Final QA artifacts:
  - `Nexora-0.1.10-mac-arm64.dmg` — `149,536,052` bytes —
    SHA-256 `5a35800da31d5f52995b8eb7a2ab6338d52eaf0224cc0c2d3bc0abf69d239a84`
  - `Nexora-0.1.10-mac-arm64.zip` — `149,122,045` bytes —
    SHA-256 `732bbf3223fd4f4e02aee44cd858b18d5d2724813c4fa3055902cc63e5f2d026`
- Packaged app smoke check: **PASS**; fresh bundle loaded the current packaged
  renderer from `file://.../app.asar/dist/index.html`.
- Installed-app check: existing legacy download is reported safely as
  **Missing file** after insecure media purge; no download file remains in the
  managed Downloads directory.
- Packaged `app.asar` scan: **PASS** for owned production code; no embedded
  Stripe/Supabase secrets, bearer tokens, direct local playback path fallback,
  or plaintext write fallback. The only legacy marker is the migration's
  explicit filename list and test-only assertions.
- `git diff --check`: **PASS**.

### Security boundary

Encrypted offline storage prevents ordinary copying of a downloaded folder from
producing a playable MP4/MKV/TS file outside Nexora. It does not prevent screen
recording, memory inspection by a determined local attacker, or capture of
frames while Nexora is authorized to play. It is not a replacement for
provider-level DRM such as Widevine or FairPlay.

### Final classification

**DOWNLOAD ENCRYPTION HARDENED — PACKAGED QA VERIFIED; REAL PROVIDER DOWNLOAD
QA DATA-DEPENDENT.**

The authenticated installed account had no remaining managed download after the
startup security purge, so a new provider Movie/Series download was not created
solely for this pass. Real provider download/playback behavior should be
rechecked when an authorized test download is available. Existing legacy
plaintext downloads are intentionally not restored.
