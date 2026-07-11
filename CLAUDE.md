# Nexora

## Build/packaging gotcha

This is an Electron app. `npm run build` (Vite) only rebuilds the **renderer**
(`dist/`, the React/browser UI in `src/`). It does **not** touch the packaged
app.

Anything outside `src/` — `electron/main.cjs`, `electron/preload.cjs`,
`backend/`, etc. — runs as Electron's main process and is only baked into a
packaged `.app`/`.dmg` when `electron-builder` actually runs, i.e. via
`npm run dist:mac` (or `npm run dist:win`). A stale packaged build will keep
running old main-process code indefinitely even after the source is fixed —
this has caused confusing "the fix isn't working" reports more than once
(e.g. a stale Stripe integration still showing "missing STRIPE_SECRET_KEY"
long after that code was removed from `electron/main.cjs`).

**Rule of thumb:** after editing anything in `electron/` or `backend/`, a full
`npm run dist:mac` (not just `npm run build`) is required before testing
against the packaged app. `npm run dev`/`npm start` load `electron/main.cjs`
straight from disk, so those don't have this problem — only packaged builds
do.

Before repackaging, quit any running instance of the old packaged app first —
`electron-builder` overwrites the same `.app` bundle and can fail or produce
a corrupt build if those files are still open by a running process.
