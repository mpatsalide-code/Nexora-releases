# Nexora Brand Asset Map

Phase 8 audit date: 2026-08-25

## Decision

**BRAND ARCHITECTURE COMPLETE — FINAL ICON/SYMBOL REPLACEMENT BLOCKED BY ASSET.**

The repository and supplied Desktop/Downloads brand folders contain the official modern Nexora wordmark, but they do not contain an official standalone electric-blue X or compact monochrome symbol. The active application therefore uses one canonical modern wordmark and retains the supplied TV/play mark only as an explicitly temporary compact/platform fallback. No X was redrawn or inferred from the wordmark.

## Active runtime map

| Asset | Status | Runtime Usage | Final/Temporary/Legacy | Notes |
| --- | --- | --- | --- | --- |
| `public/assets/logos/nexora-wordmark-transparent.png` | READY | Shared `NexoraWordmark`: Login showcase and form, expanded browsing/Player sidebar, About, catalog loading, subscription surfaces that render the shared component | FINAL runtime derivative | 809×188 RGBA; 12 px transparent safety inset; alpha bounds `(12,12)–(797,176)`; 76 KB. Cropped from the genuine supplied modern wordmark without redrawing. The component converts the navy letters to white on dark surfaces and overlays the original blue-X pixels, preserving the official X color. |
| Official standalone electric-blue X | BLOCKED BY ASSET | Intended collapsed sidebar, favicon, loading symbol, startup, Windows icon, macOS icon | FINAL required, missing | No qualifying file exists in the repository, Desktop brand folder, or supplied Downloads audit package. Do not extract/redraw the X without approval. |
| Official compact monochrome symbol | BLOCKED BY ASSET | Intended restricted monochrome placements | FINAL required, missing | Supplied `single-color.png` files are full wordmarks/lockups, not standalone compact symbols. |
| `public/assets/logos/nexora-symbol-transparent.png` | TEMPORARY | Collapsed sidebar and favicon/apple-touch icon | TEMPORARY | 1024×1024 RGBA TV/play mark; alpha bounds `(218,275)–(800,733)`; 92.25% transparent pixels; exact supplied `brand-symbol-transparent.png` hash. Not an official X. |
| Login wordmark | READY | `LoginBrandPanel` and compact Login form | FINAL placement | Both sizes now use the shared canonical modern wordmark. The temporary TV/play emblem is no longer the compact Login identity. The Login showcase was later replaced by the static brand panel in Phase 11.8. |
| Expanded sidebar wordmark | READY | `DashboardSidebar` in browsing and windowed Player | FINAL placement | Shared canonical wordmark, 148 px CSS width, natural aspect ratio, no clipping. |
| Collapsed sidebar symbol | TEMPORARY | `DashboardSidebar` below 980 px | TEMPORARY / BLOCKED BY ASSET | Retains the TV/play fallback because squeezing the wordmark into the collapsed rail or inventing an X is prohibited. |
| About identity | READY | Settings → About | FINAL placement | Shared modern wordmark plus real app version, platform, and update controls. |
| `public/assets/splash/nexora_intro_v2.mp4` | TEMPORARY | Four-second launch intro before real catalog loading | TEMPORARY / BLOCKED BY ASSET | 1920×1080 H.264/AAC, 4.00 s, 461,223 bytes. Static-to-animated neon older-generation NEXORA lockup; not the legacy IPTV PLAYER lockup, but not the approved modern wordmark/X identity. Existing intro hook/fade remains because final X-first animation is asset-blocked. |
| Shared catalog loading wordmark | READY | Real catalog hydration screen after intro | FINAL placement | Canonical wordmark with real progress; no fake timer. Final standalone-X loading treatment remains blocked. |
| `build-resources/icon.ico` | TEMPORARY | Windows executable/taskbar/installer configuration | TEMPORARY / BLOCKED BY ASSET | Current ICO contains only a 256×256 TV/play fallback frame. A final 16/24/32/48/64/128/256 family must wait for the official X. |
| `build-resources/icon.icns` and `icon.iconset/` | TEMPORARY | Existing macOS bundle/iconset compatibility | TEMPORARY / BLOCKED BY ASSET | Current ICNS/iconset derives from the TV/play fallback. ICNS exposes 16–1024 representations; final macOS treatment must wait for the official X. `package.json` currently points mac packaging at the temporary 1024×1024 master PNG. |
| `build-resources/nexora-app-icon-master.png`, `build-resources/icon.png`, `public/assets/logos/nexora-app-icon*.png`, `electron-icon.png`, `favicon.png` | TEMPORARY | Runtime/window/dock/package fallbacks | TEMPORARY | All are byte-identical 1024×1024 copies of supplied TV/play `brand-symbol-transparent.png` (`sha256 9c9486216aa8e939…`). Kept for compatibility; not final identity assets. |
| Old TV + Nexora + `IPTV PLAYER` lockups | LEGACY / UNUSED | None in active React UI | LEGACY / UNUSED | Supplied under `nexora logos new 2/nexora-logo-files/` and the Downloads audit package. Must not return to active production UI. |

## Supplied-file inspection

### Modern wordmark family

| Supplied asset | Dimensions / alpha / crop | Blue X | Dark-surface suitability | Classification |
| --- | --- | --- | --- | --- |
| `exora logo new 1/nexora-logo-files/primary.png` | 1254×1254 RGB, opaque white canvas | Preserved | Not suitable without its light canvas | Modern wordmark, light-surface source |
| `exora logo new 1/nexora-logo-files/transparent.png` | 1024×1024 RGBA; alpha bounds `(120,413)–(905,577)`; 94.91% transparent | Preserved | Navy letters are too dark by themselves | Official modern transparent source; exact repository copy at `nexora-wordmark-color.png` |
| `exora logo new 1/nexora-logo-files/single-color.png` | 1024×1024 RGBA container but fully opaque pixels | No blue; navy monochrome | Not suitable on dark UI | Full monochrome wordmark utility, not compact symbol |
| `exora logo new 1/nexora-logo-files/white-on-black.png` | 1024×1024 RGBA container but fully opaque pixels | No blue; white monochrome treatment | Includes a full opaque canvas, so not suitable as the canonical transparent runtime asset | Dark presentation reference only |
| `public/assets/logos/nexora-wordmark-transparent.png` | 809×188 RGBA; alpha bounds `(12,12)–(797,176)` | Preserved | Suitable through shared dark-surface component treatment | Canonical runtime derivative |

### Supplied animations

| Asset | Dimensions / duration | Transparency / loop candidate | Evaluation |
| --- | --- | --- | --- |
| Modern `exora logo new 1/animated-logo.gif` | 480×480, 48 frames, 1.92 s, 192 KB | Transparent; navy-letter modern wordmark reveal | Reference/conditional fallback only. Low resolution and poor dark-surface final contrast; does not provide the required standalone-X opening. |
| Modern `animated-logo (1).gif` | 480×480, 64 frames, 2.56 s, 256 KB | Transparent; longer/glitch alternate | Reference only; same missing-X/dark-contrast issues and longer loop. |
| Legacy `nexora logos new 2/animated-logo.gif` | 480×480, 48 frames, 1.92 s | Transparent TV + Nexora + IPTV PLAYER | LEGACY / UNUSED; never ship as current startup identity. |
| Legacy `animated-logo.svg` | 2048×2048 viewBox, ~2 s scripted animation | Transparent vector lockup | LEGACY / UNUSED; contains the old IPTV PLAYER identity. |

The modern GIF is not automatically promoted merely because it exists. The current 4-second MP4 is also not declared final. **Final startup animation — BLOCKED BY ASSET.**

## Current asset → placement → intended replacement

| Current asset | Where used | Current state | Intended replacement |
| --- | --- | --- | --- |
| Canonical cropped modern wordmark | Login, expanded sidebar, Player sidebar, About, loading | READY | Keep; replace only if a genuine official single-file light/white + blue-X export is supplied and proves better. |
| TV/play fallback | Collapsed sidebar | TEMPORARY | Official standalone blue-X. |
| TV/play fallback | Favicon/apple-touch icon | TEMPORARY | Properly sized official standalone blue-X favicon family. |
| TV/play fallback master/derivatives | Electron window/dock and packaging | TEMPORARY | Official standalone blue-X-derived Windows/macOS icon families. |
| Neon `nexora_intro_v2.mp4` | Startup | TEMPORARY | Approved dark-background standalone-X → modern wordmark sequence after official X delivery. |
| Crown icons | Sidebar Premium, Settings Premium, upgrade modal | READY / NOT BRAND LOGO | Keep. The crown communicates Premium and must not be replaced with the Nexora X. |
| User photo/initial | Top-right profile/avatar | READY / USER IDENTITY | Keep. Never replace with a Nexora logo fallback. |

## Naming and platform configuration

- Electron `app.setName`, BrowserWindow title, HTML title, package `productName`, application menu, About name, NSIS shortcut, and app-info IPC all use **Nexora**.
- App ID is `com.nexora.desktop`.
- Real version is read from Electron/package metadata (`0.1.9` during this audit).
- No active React brand surface says `Nexora IPTV PLAYER` or uses the old TV + wordmark + `IPTV PLAYER` lockup.
- Dormant Angular and legacy/experimental source can retain historical strings because it is unreachable from the active React entry and is documented as legacy.

## Final blockers

1. Official standalone electric-blue X export.
2. Official compact monochrome symbol export.
3. Approved X-first startup source/animation.
4. Windows multi-resolution ICO derived from the official X.
5. macOS icon source/iconset/ICNS derived from the official X.

Until those files are supplied, the temporary compact symbol, favicon, startup, and platform icons remain unchanged by design.
