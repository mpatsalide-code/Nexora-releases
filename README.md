# Nexora Releases

Compiled release binaries for the Nexora desktop app, published here so electron-updater can check for and download updates. No source code lives in this repository — see the private Nexora repo for that.

`release-manifest.json` contains public-safe release state for website integrations. Supabase `public.public_nexora_downloads` remains the canonical website metadata source; this manifest mirrors only non-secret status and availability fields.

Unsigned QA artifacts remain private until explicitly approved. Blocked platforms have no download URL and must remain disabled in website UI.
