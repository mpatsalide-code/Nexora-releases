# Nexora

Nexora is a starter Electron + React desktop IPTV app with Supabase Auth, HLS playback, playlist scaffolding, a local HTTP proxy skeleton, and a cinematic purple interface.

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

Add your Supabase URL and anon key to `.env` to enable cloud login. Without Supabase config, the app runs in local demo mode so the UI and player shell can be explored immediately.

## Logo

The requested `/mnt/data/favicon.png` file was not available in this environment. Put that logo at:

```text
public/assets/logos/favicon.png
```

The splash screen already points to that path and falls back to the included SVG wordmark if the PNG is missing.

## Scripts

- `npm run dev` starts Vite on `http://localhost:3000` and Electron together.
- `npm run proxy` starts the standalone HTTP proxy skeleton on port `4873`.
- `npm run api` starts the simple local API skeleton on port `4880`.
- `npm run build` writes the production React app to `build/`.
- `npm run dist:mac` and `npm run dist:win` package with Electron Builder.

## Supabase Tables

Use `database/schema.sql` as the starting point for profiles, favorites, history, and playlist tables.
