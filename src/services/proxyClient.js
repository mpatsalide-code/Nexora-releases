const ASSET_CACHE_STORAGE_KEY = 'nexora:thumbnail-url-cache';
const ASSET_FAILURE_STORAGE_KEY = 'nexora:thumbnail-failure-cache';
// A failed poster URL is remembered only for this long, then retried. Provider
// image hosts go down transiently; a permanent failure cache meant one bad
// moment (e.g. a host timing out while the app was briefly busy) left an item
// showing the placeholder forever, even across restarts. With a TTL, genuinely
// dead URLs stay cached (no wasted re-requests) while transient outages
// self-heal on the next view after the window elapses.
const ASSET_FAILURE_TTL_MS = 6 * 60 * 60 * 1000;
const assetUrlCache = new Map();
const failedAssetUrls = new Map(); // sourceUrl -> failedAtMs
let cacheHydrated = false;

function hydrateAssetCache() {
  if (cacheHydrated || typeof window === 'undefined') return;
  cacheHydrated = true;
  try {
    const entries = JSON.parse(window.localStorage.getItem(ASSET_CACHE_STORAGE_KEY) || '[]');
    if (Array.isArray(entries)) {
      for (const [sourceUrl, cachedUrl] of entries) {
        // Local proxy URLs include session-specific authorization and must not survive restarts.
        if (sourceUrl && cachedUrl && !/^https?:\/\/(?:localhost|127\.0\.0\.1):/i.test(cachedUrl)) assetUrlCache.set(sourceUrl, cachedUrl);
      }
    }

    const failedEntries = JSON.parse(window.localStorage.getItem(ASSET_FAILURE_STORAGE_KEY) || '[]');
    if (Array.isArray(failedEntries)) {
      const now = Date.now();
      for (const entry of failedEntries) {
        // Legacy format was a bare url string with no timestamp. Treat those as
        // already expired (failedAt = 0) so they get one fresh retry on upgrade.
        const sourceUrl = typeof entry === 'string' ? entry : entry?.[0];
        const failedAt = typeof entry === 'string' ? 0 : Number(entry?.[1]) || 0;
        if (sourceUrl && now - failedAt < ASSET_FAILURE_TTL_MS) {
          failedAssetUrls.set(sourceUrl, failedAt);
        }
      }
    }
  } catch {
    assetUrlCache.clear();
    failedAssetUrls.clear();
  }
}

function persistAssetCache() {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(assetUrlCache.entries()).slice(-500);
    window.localStorage.setItem(ASSET_CACHE_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Thumbnail cache is opportunistic; storage quota errors should not affect playback.
  }
}

function persistFailureCache() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      ASSET_FAILURE_STORAGE_KEY,
      JSON.stringify(Array.from(failedAssetUrls.entries()).slice(-800)),
    );
  } catch {
    // Failure cache is only a performance hint.
  }
}

export function isAssetUrlFailed(url) {
  hydrateAssetCache();
  const failedAt = failedAssetUrls.get(url);
  if (failedAt === undefined) return false;
  if (Date.now() - failedAt >= ASSET_FAILURE_TTL_MS) {
    failedAssetUrls.delete(url);
    return false;
  }
  return true;
}

export function markAssetUrlFailed(url) {
  const sourceUrl = String(url || '').trim();
  if (!sourceUrl) return;
  hydrateAssetCache();
  assetUrlCache.delete(sourceUrl);
  failedAssetUrls.set(sourceUrl, Date.now());
  persistAssetCache();
  persistFailureCache();
}

// Many providers store poster URLs as TMDB images mirrored on their own host
// (e.g. http://<host>/images/movies/<tmdb-hash>.jpg). Those mirrors frequently
// go offline / 404 while the underlying TMDB image is fine. TMDB poster paths
// are a consistent 27-character base62 hash, which is a very specific signal, so
// when we see one on a non-TMDB host we can reconstruct the authoritative TMDB
// CDN URL and prefer it. Returns '' when the URL isn't a recognizable mirror.
// TMDB poster filenames are a 27-char base62 hash. Providers mirror them under
// their own host and sometimes append a size suffix (e.g. "<hash>_small.jpg").
// Match the hash with an optional "_suffix" so both "<hash>.jpg" and
// "<hash>_small.jpg" get rewritten to the authoritative full-size TMDB image.
const TMDB_POSTER_FILE_RE = /\/([A-Za-z0-9]{27})(?:_[A-Za-z0-9]+)?\.(?:jpg|jpeg|png|webp)$/i;

export function deriveTmdbArtworkUrl(url) {
  const src = String(url || '').trim();
  if (!src || /image\.tmdb\.org/i.test(src)) return '';
  const match = src.match(TMDB_POSTER_FILE_RE);
  if (!match) return '';
  return `https://image.tmdb.org/t/p/w600_and_h900_bestv2/${match[1]}.jpg`;
}

export async function proxifyStreamUrl(url) {
  if (!url) return '';
  if (window.nexora?.proxyUrl) {
    return window.nexora.proxyUrl(url);
  }
  return url;
}

export async function proxifyAssetUrl(url) {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  hydrateAssetCache();
  if (isAssetUrlFailed(url)) return '';
  const cachedUrl = assetUrlCache.get(url);
  if (cachedUrl) return cachedUrl;
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/proxy\?url=/i.test(url)) return url;
  if (window.nexora?.proxyUrl) {
    const proxiedUrl = await window.nexora.proxyUrl(url, { rewriteManifest: false });
    if (proxiedUrl) {
      assetUrlCache.set(url, proxiedUrl);
      persistAssetCache();
    }
    return proxiedUrl;
  }
  return url;
}

export function getCachedAssetUrl(url) {
  hydrateAssetCache();
  return assetUrlCache.get(url) || '';
}

export async function preloadAssetUrl(url, timeoutMs = 1800) {
  const sourceUrl = String(url || '').trim();
  if (!sourceUrl || typeof window === 'undefined') return false;

  try {
    const imageUrl = await Promise.race([
      proxifyAssetUrl(sourceUrl),
      new Promise((resolve) => {
        window.setTimeout(() => resolve(''), timeoutMs);
      }),
    ]);
    if (!imageUrl) return false;

    return await new Promise((resolve) => {
      const image = new window.Image();
      const timer = window.setTimeout(() => {
        image.onload = null;
        image.onerror = null;
        resolve(false);
      }, timeoutMs);

      image.onload = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      image.onerror = () => {
        window.clearTimeout(timer);
        markAssetUrlFailed(sourceUrl);
        resolve(false);
      };
      image.decoding = 'async';
      image.src = imageUrl;
    });
  } catch {
    return false;
  }
}

export async function preloadAssetUrls(urls = [], { limit = 24, timeoutMs = 2400 } = {}) {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean))).slice(0, limit);
  if (!uniqueUrls.length) return { requested: 0, loaded: 0 };

  const preloadWork = Promise.allSettled(uniqueUrls.map((url) => preloadAssetUrl(url, timeoutMs)));
  const results = await Promise.race([
    preloadWork,
    new Promise((resolve) => {
      window.setTimeout(() => resolve([]), timeoutMs + 250);
    }),
  ]);
  return {
    requested: uniqueUrls.length,
    loaded: results.filter((result) => result.status === 'fulfilled' && result.value).length,
  };
}
