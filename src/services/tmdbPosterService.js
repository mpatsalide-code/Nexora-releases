import { applyTmdbAuth, getTmdbApiKey } from './metadataEnrichmentService.js';

// Lightweight TMDB lookups for bulk UI use — poster search for catalog cards
// with no artwork, and cast-photo lookup for detail pages. Unlike
// metadataEnrichmentService (heavy, per-item, for the player), these are queued,
// concurrency-limited, and rate-limited to stay within TMDB's ~40 req/10s
// budget across every card/detail page at once. Poster and cast lookups share
// one request scheduler so their combined traffic respects that single budget.

const TMDB_BASE = 'https://api.themoviedb.org/3';
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 6000;
const MAX_CONCURRENT = 3;
const RATE_LIMIT = 38; // just under TMDB's 40 / 10s
const RATE_WINDOW_MS = 10000;

// ---- shared request scheduler ---------------------------------------------

const requestTimes = [];
const taskQueue = [];
let activeCount = 0;

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// Blocks until issuing a request keeps us under the rolling rate limit.
async function acquireRateSlot() {
  for (;;) {
    const now = Date.now();
    while (requestTimes.length && now - requestTimes[0] > RATE_WINDOW_MS) requestTimes.shift();
    if (requestTimes.length < RATE_LIMIT) {
      requestTimes.push(now);
      return;
    }
    await sleep(RATE_WINDOW_MS - (now - requestTimes[0]) + 30);
  }
}

async function tmdbFetch(url, init) {
  await acquireRateSlot();
  return fetch(url, init);
}

// Runs `run` (an async fn that may issue 1+ tmdbFetch calls) once a concurrency
// slot is free. Rejections resolve to the provided fallback so callers are safe.
function schedule(run, fallback) {
  return new Promise((resolve) => {
    taskQueue.push({ run, resolve, fallback });
    drain();
  });
}

function drain() {
  while (taskQueue.length && activeCount < MAX_CONCURRENT) {
    const { run, resolve, fallback } = taskQueue.shift();
    activeCount += 1;
    Promise.resolve()
      .then(run)
      .then((value) => resolve(value), () => resolve(fallback))
      .finally(() => {
        activeCount -= 1;
        drain();
      });
  }
}

// ---- persisted caches ------------------------------------------------------

function createCache(storageKey) {
  let map = null;
  let persistTimer = 0;

  function hydrate() {
    if (map || typeof window === 'undefined') return;
    map = new Map();
    try {
      const raw = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(raw)) {
        const now = Date.now();
        for (const [key, entry] of raw) {
          if (key && entry && now - (entry.t || 0) < CACHE_TTL_MS) map.set(key, entry);
        }
      }
    } catch {
      map = new Map();
    }
  }

  function schedulePersist() {
    if (persistTimer || typeof window === 'undefined') return;
    persistTimer = window.setTimeout(() => {
      persistTimer = 0;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(Array.from(map.entries()).slice(-CACHE_LIMIT)));
      } catch {
        // Cache is an optimization only; ignore quota errors.
      }
    }, 1500);
  }

  return {
    get(key) { hydrate(); return map.get(key); },
    set(key, entry) { hydrate(); map.set(key, entry); schedulePersist(); },
  };
}

const posterCache = createCache('nexora:tmdb-poster-cache');
const castCache = createCache('nexora:tmdb-cast-cache');
const posterInFlight = new Map();
const castInFlight = new Map();

function makeKey(mediaType, title, year) {
  return `${mediaType === 'series' ? 'tv' : 'movie'}|${title.toLowerCase()}|${year || ''}`;
}

// The year is passed separately as a search param, so a trailing "(YYYY)" in the
// title only hurts TMDB's match rate (it returns 0 results for "Title (2022)").
function normalizeSearchTitle(title) {
  return String(title || '').replace(/\s*\(\d{4}\)\s*$/, '').replace(/\s{2,}/g, ' ').trim();
}

async function searchTmdbId(searchType, title, year) {
  const url = new URL(`${TMDB_BASE}/search/${searchType}`);
  url.searchParams.set('query', title);
  url.searchParams.set('include_adult', 'false');
  if (year) url.searchParams.set(searchType === 'tv' ? 'first_air_date_year' : 'year', String(year));
  const init = applyTmdbAuth(url);
  const response = await tmdbFetch(url.toString(), init);
  if (!response.ok) return null;
  const payload = await response.json();
  const results = Array.isArray(payload?.results) ? payload.results : [];
  return results;
}

// ---- poster search ---------------------------------------------------------

export function fetchTmdbPoster({ mediaType, title, year } = {}) {
  const cleanTitle = normalizeSearchTitle(title);
  if (typeof window === 'undefined' || !cleanTitle || !getTmdbApiKey()) return Promise.resolve('');
  const key = makeKey(mediaType, cleanTitle, year);

  const cached = posterCache.get(key);
  if (cached && Date.now() - cached.t < CACHE_TTL_MS) return Promise.resolve(cached.u);
  if (posterInFlight.has(key)) return posterInFlight.get(key);

  const promise = schedule(async () => {
    const searchType = mediaType === 'series' ? 'tv' : 'movie';
    const results = await searchTmdbId(searchType, cleanTitle, year);
    const match = (results || []).find((result) => result?.poster_path);
    const posterUrl = match?.poster_path ? `https://image.tmdb.org/t/p/w500${match.poster_path}` : '';
    posterCache.set(key, { u: posterUrl, t: Date.now() });
    posterInFlight.delete(key);
    return posterUrl;
  }, '').then((value) => {
    posterInFlight.delete(key);
    return value || '';
  });

  posterInFlight.set(key, promise);
  return promise;
}

// ---- cast photos -----------------------------------------------------------

// Returns [{ name, photo }] for the title, photo = w185 TMDB headshot or ''.
export function fetchTmdbCast({ mediaType, title, year } = {}) {
  const cleanTitle = normalizeSearchTitle(title);
  if (typeof window === 'undefined' || !cleanTitle || !getTmdbApiKey()) return Promise.resolve([]);
  const key = makeKey(mediaType, cleanTitle, year);

  const cached = castCache.get(key);
  if (cached && Date.now() - cached.t < CACHE_TTL_MS) return Promise.resolve(cached.c);
  if (castInFlight.has(key)) return castInFlight.get(key);

  const promise = schedule(async () => {
    const searchType = mediaType === 'series' ? 'tv' : 'movie';
    const results = await searchTmdbId(searchType, cleanTitle, year);
    const selected = (results || []).find((result) => result?.id);
    if (!selected?.id) {
      castCache.set(key, { c: [], t: Date.now() });
      return [];
    }
    const detailUrl = new URL(`${TMDB_BASE}/${searchType}/${selected.id}`);
    detailUrl.searchParams.set('append_to_response', 'credits');
    const init = applyTmdbAuth(detailUrl);
    const response = await tmdbFetch(detailUrl.toString(), init);
    if (!response.ok) return [];
    const details = await response.json();
    const rawCast = details?.credits?.cast || details?.aggregate_credits?.cast || [];
    const cast = rawCast.slice(0, 40).map((person) => ({
      name: person?.name || person?.original_name || '',
      photo: person?.profile_path ? `https://image.tmdb.org/t/p/w185${person.profile_path}` : '',
    })).filter((person) => person.name);
    castCache.set(key, { c: cast, t: Date.now() });
    return cast;
  }, []).then((value) => {
    castInFlight.delete(key);
    return value || [];
  });

  castInFlight.set(key, promise);
  return promise;
}

export function isTmdbPosterSearchEnabled() {
  return Boolean(getTmdbApiKey());
}
