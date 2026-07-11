import { getCleanMediaTitle, getCleanSeriesTitle } from './seriesService.js';
import { fetchXtreamMovieInfo, fetchXtreamSeriesInfo, normalizeCastList } from './xtreamService.js';

const METADATA_CACHE_KEY = 'nexora:enriched-metadata-cache';
const ACTOR_IMAGE_CACHE_KEY = 'nexora:actor-image-cache';
const METADATA_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const ACTOR_IMAGE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function readCache() {
  try {
    return JSON.parse(window.localStorage.getItem(METADATA_CACHE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function writeCache(cache) {
  try {
    const entries = Object.entries(cache)
      .filter(([, value]) => value?.createdAt && Date.now() - value.createdAt < METADATA_CACHE_TTL_MS)
      .slice(-600);
    window.localStorage.setItem(METADATA_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Enrichment cache is an optimization only.
  }
}

function readActorImageCache() {
  try {
    return JSON.parse(window.localStorage.getItem(ACTOR_IMAGE_CACHE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function writeActorImageCache(cache) {
  try {
    const entries = Object.entries(cache)
      .filter(([, value]) => value?.image && value?.createdAt && Date.now() - value.createdAt < ACTOR_IMAGE_CACHE_TTL_MS)
      .slice(-1000);
    window.localStorage.setItem(ACTOR_IMAGE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Actor image cache is an optimization only.
  }
}

function actorCacheKey(name = '') {
  return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function getTmdbApiKey() {
  return String(import.meta.env?.VITE_TMDB_API_KEY || window.localStorage.getItem('nexora:tmdb-api-key') || '').trim();
}

// TMDB accepts either a v3 API key (short hex string, passed as ?api_key=) or a
// v4 Read Access Token (a JWT starting with "eyJ", passed as a Bearer header).
// Support both: mutate the URL's query for a v3 key and return the fetch init
// (Authorization header) for a v4 token.
export function isTmdbBearerToken(key) {
  return String(key || '').startsWith('eyJ');
}

export function applyTmdbAuth(url) {
  const key = getTmdbApiKey();
  if (!key) return {};
  if (isTmdbBearerToken(key)) {
    return { headers: { Authorization: `Bearer ${key}`, accept: 'application/json' } };
  }
  url.searchParams.set('api_key', key);
  return {};
}

function tmdbImageUrl(value = '', size = 'w185') {
  const image = String(value || '').trim();
  if (!image) return '';
  if (/^https?:\/\//i.test(image)) return image;
  if (image.startsWith('/')) return `https://image.tmdb.org/t/p/${size}${image}`;
  return '';
}

function getCastObjectImage(value = {}) {
  const image = (
    value.profile_path ||
    value.profilePath ||
    value.image ||
    value.photo ||
    value.avatar ||
    value.profile ||
    value.profileUrl ||
    value.person?.profile_path ||
    value.person?.image?.medium ||
    value.person?.image?.original ||
    value.person?.photo ||
    value.person?.profileUrl
  );
  const imageUrl = typeof image === 'object' ? image.medium || image.original || image.url : image;
  return tmdbImageUrl(imageUrl);
}

function getCastObjectName(value = {}) {
  return (
    value.name ||
    value.title ||
    value.actor_name ||
    value.cast_name ||
    value.original_name ||
    value.full_name ||
    value.credit_name ||
    (typeof value.person === 'string' ? value.person : value.person?.name) ||
    ''
  );
}

function getCastObjectCharacter(value = {}) {
  return (
    value.character ||
    value.character_name ||
    value.role ||
    value.roles?.[0]?.character ||
    value.person?.character ||
    ''
  );
}

function normalizeCastMembers(...sources) {
  const actorImages = readActorImageCache();
  const byName = new Map();

  function addMember(name, image = '', character = '') {
    const normalizedName = String(name || '').replace(/\s+/g, ' ').trim();
    if (!normalizedName || /^(?:n\/a|na|none|null|unknown)$/i.test(normalizedName)) return;
    const key = actorCacheKey(normalizedName);
    const cachedImage = actorImages[key]?.image || '';
    const current = byName.get(key);
    const nextImage = current?.image || image || cachedImage;
    byName.set(key, {
      name: current?.name || normalizedName,
      image: nextImage,
      character: current?.character || character || '',
    });
    if (nextImage && !actorImages[key]?.image) {
      actorImages[key] = {
        image: nextImage,
        createdAt: Date.now(),
      };
    }
  }

  function visit(value, fromCollection = false) {
    if (!value) return;
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, true));
      return;
    }
    if (typeof value === 'object') {
      const name = getCastObjectName(value);
      if (name && (fromCollection || getCastObjectImage(value))) {
        addMember(name, getCastObjectImage(value), getCastObjectCharacter(value));
      }
      [
        'cast',
        'casts',
        'actors',
        'actor',
        'stars',
        'star',
        'people',
        'persons',
        'movie_data',
        'info',
        'metadata',
        'data',
        'tmdb',
        'credits',
        'crew',
        'castDetails',
        'cast_members',
        'castMembers',
      ].forEach((key) => visit(value[key], false));
      return;
    }
    String(value).split(/,|\||\n|;/).forEach((name) => addMember(name));
  }

  sources.forEach((source) => visit(source));
  normalizeCastList(...sources).forEach((name) => addMember(name));
  writeActorImageCache(actorImages);
  return Array.from(byName.values());
}

function getArtwork(item) {
  return item?.customCoverUrl || item?.coverUrl || item?.posterUrl || item?.logoUrl || item?.imageUrl || item?.thumbnailUrl || '';
}

function getRawXtreamId(item) {
  return String(
    item?.metadata?.xtreamId ||
    item?.metadata?.stream_id ||
    item?.metadata?.series_id ||
    item?.streamId ||
    item?.series_id ||
    item?.stream_id ||
    '',
  ).trim();
}

function getYear(item) {
  const value = [
    item?.year,
    item?.releaseDate,
    item?.metadata?.year,
    item?.metadata?.releaseDate,
    item?.metadata?.releasedate,
    item?.metadata?.release_date,
    item?.sourceItem?.metadata?.releaseDate,
  ].find(Boolean);
  const match = String(value || '').match(/\b(19|20)\d{2}\b/);
  return match?.[0] || '';
}

function getCleanTitle(item, type) {
  if (type === 'series') {
    return item?.displayTitle || item?.cleanTitle || item?.metadata?.cleanTitle || getCleanSeriesTitle(item?.seriesTitle || item?.title || item?.name);
  }
  return item?.displayTitle || item?.cleanTitle || item?.metadata?.cleanTitle || getCleanMediaTitle(item?.title || item?.name);
}

function getCacheKey(type, groupedItem, selectedVersion) {
  const versionId = getRawXtreamId(selectedVersion) || selectedVersion?.id || groupedItem?.selectedVersionId || groupedItem?.id || '';
  const provider = selectedVersion?.metadata?.provider || groupedItem?.metadata?.provider || '';
  const cleanTitle = getCleanTitle(groupedItem, type);
  return [type, provider, versionId, cleanTitle, getYear(selectedVersion || groupedItem)].filter(Boolean).join(':').toLowerCase();
}

function hasUsefulCast(item) {
  return normalizeCastList(
    item?.cast,
    item?.actors,
    item?.actor,
    item?.director,
    item?.metadata?.cast,
    item?.metadata?.actors,
    item?.metadata?.actor,
    item?.metadata?.director,
    item?.metadata?.movie_data,
    item?.metadata?.data,
    item?.metadata?.castDetails,
    item?.metadata?.tmdb,
    item?.metadata?.credits,
    item?.sourceItem?.metadata?.cast,
    item?.sourceItem?.metadata?.actors,
    item?.sourceItem?.metadata?.castDetails,
    item?.sourceItem?.metadata?.tmdb,
    item?.sourceItem?.metadata?.credits,
  ).length > 0;
}

function buildMovieFetchTarget(movie, version) {
  const source = version?.metadata?.xtreamType === 'movie' ? version : movie;
  return {
    ...source,
    title: getCleanTitle(movie, 'movie'),
    logoUrl: getArtwork(movie) || getArtwork(source),
    coverUrl: movie?.coverUrl || source?.coverUrl || getArtwork(movie) || getArtwork(source),
    posterUrl: movie?.posterUrl || source?.posterUrl || getArtwork(movie) || getArtwork(source),
    metadata: {
      ...(movie?.metadata || {}),
      ...(source?.metadata || {}),
    },
  };
}

function buildSeriesFetchTarget(series, version) {
  const source = version?.metadata?.xtreamType === 'series' ? version : series;
  return {
    ...source,
    title: series?.title || source?.title,
    seriesTitle: series?.seriesTitle || series?.title || source?.seriesTitle || source?.title,
    seriesId: series?.id || source?.seriesId,
    logoUrl: getArtwork(series) || getArtwork(source),
    coverUrl: series?.coverUrl || source?.coverUrl || getArtwork(series) || getArtwork(source),
    posterUrl: series?.posterUrl || source?.posterUrl || getArtwork(series) || getArtwork(source),
    metadata: {
      ...(series?.metadata || {}),
      ...(source?.metadata || {}),
    },
  };
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`Metadata lookup failed with ${response.status}.`);
  return response.json();
}

async function lookupTvMazeSeries(title, year) {
  const searchUrl = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(title)}`;
  const results = await fetchJson(searchUrl);
  const match = (Array.isArray(results) ? results : [])
    .map((entry) => entry?.show)
    .filter(Boolean)
    .find((show) => {
      if (!year) return true;
      return String(show.premiered || '').startsWith(String(year));
    }) || results?.[0]?.show;

  if (!match?.id) return null;

  const cast = await fetchJson(`https://api.tvmaze.com/shows/${match.id}/cast`);
  const castDetails = normalizeCastMembers((Array.isArray(cast) ? cast : []).map((entry) => ({
    name: entry?.person?.name,
    character: entry?.character?.name,
    image: entry?.person?.image,
  })));
  const castNames = castDetails.map((member) => member.name);
  if (!castNames.length) return null;

  return {
    title: match.name || title,
    metadata: {
      plot: match.summary ? String(match.summary).replace(/<[^>]+>/g, '') : '',
      cast: castNames,
      actors: castNames,
      castDetails,
      releaseDate: match.premiered || '',
      genre: Array.isArray(match.genres) ? match.genres.join(', ') : '',
      metadataLookupSource: 'tvmaze',
    },
  };
}

async function lookupTmdbMetadata(type, item) {
  const apiKey = getTmdbApiKey();
  const title = getCleanTitle(item, type);
  const year = getYear(item);
  if (!apiKey || !title) return null;

  const searchType = type === 'series' ? 'tv' : 'movie';
  const searchUrl = new URL(`https://api.themoviedb.org/3/search/${searchType}`);
  searchUrl.searchParams.set('query', title);
  if (year) {
    searchUrl.searchParams.set(type === 'series' ? 'first_air_date_year' : 'year', year);
  }
  const searchInit = applyTmdbAuth(searchUrl);

  const searchPayload = await fetchJson(searchUrl.toString(), searchInit);
  const results = Array.isArray(searchPayload?.results) ? searchPayload.results : [];
  const selected = results.find((result) => {
    if (!year) return true;
    const date = result.release_date || result.first_air_date || '';
    return String(date).startsWith(String(year));
  }) || results[0];
  if (!selected?.id) return null;

  const detailUrl = new URL(`https://api.themoviedb.org/3/${searchType}/${selected.id}`);
  detailUrl.searchParams.set('append_to_response', 'credits,external_ids');
  const detailInit = applyTmdbAuth(detailUrl);
  const details = await fetchJson(detailUrl.toString(), detailInit);
  const castDetails = normalizeCastMembers((details?.credits?.cast || []).slice(0, 24).map((person) => ({
    name: person.name,
    character: person.character,
    image: person.profile_path,
  })));
  const castNames = castDetails.map((member) => member.name);
  if (!castNames.length && !details?.overview) return null;

  return {
    title: details.title || details.name || selected.title || selected.name || title,
    posterUrl: tmdbImageUrl(details.poster_path, 'w342') || item?.posterUrl || item?.coverUrl || '',
    coverUrl: tmdbImageUrl(details.poster_path, 'w342') || item?.coverUrl || '',
    backdropUrl: tmdbImageUrl(details.backdrop_path, 'w780') || item?.backdropUrl || '',
    metadata: {
      plot: details.overview || item?.metadata?.plot || '',
      description: details.overview || item?.metadata?.description || '',
      cast: castNames,
      actors: castNames,
      castDetails,
      releaseDate: details.release_date || details.first_air_date || '',
      genre: Array.isArray(details.genres) ? details.genres.map((genre) => genre.name).filter(Boolean).join(', ') : '',
      rating: details.vote_average ? `${Number(details.vote_average).toFixed(1)}/10` : '',
      runtime: details.runtime || details.episode_run_time?.[0] || '',
      metadataLookupSource: 'tmdb',
      tmdb: {
        id: details.id,
        cast: castDetails,
      },
    },
  };
}

function getWikidataClaimIds(entity, propertyId) {
  return (entity?.claims?.[propertyId] || [])
    .map((claim) => claim?.mainsnak?.datavalue?.value?.id)
    .filter(Boolean);
}

async function fetchWikidataLabels(ids) {
  const uniqueIds = Array.from(new Set(ids)).slice(0, 24);
  if (!uniqueIds.length) return {};

  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(uniqueIds.join('|'))}&props=labels&languages=en&format=json&origin=*`;
  const payload = await fetchJson(url);
  const entities = payload?.entities || {};
  return Object.fromEntries(uniqueIds.map((id) => [id, entities[id]?.labels?.en?.value || '']).filter(([, label]) => label));
}

async function lookupWikidataMetadata(type, item) {
  const title = getCleanTitle(item, type);
  const year = getYear(item);
  if (!title) return null;

  const search = encodeURIComponent([title, year].filter(Boolean).join(' '));
  const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${search}&language=en&format=json&origin=*`;
  const searchPayload = await fetchJson(searchUrl);
  const searchResults = Array.isArray(searchPayload?.search) ? searchPayload.search : [];
  const typePattern = type === 'movie' ? /film|movie/i : /television|tv|series|show/i;
  const selected = searchResults.find((result) => typePattern.test(result.description || '')) || searchResults[0];
  if (!selected?.id) return null;

  const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(selected.id)}&props=claims|labels&languages=en&format=json&origin=*`;
  const entityPayload = await fetchJson(entityUrl);
  const entity = entityPayload?.entities?.[selected.id];
  if (!entity) return null;

  const castIds = getWikidataClaimIds(entity, 'P161');
  const directorIds = getWikidataClaimIds(entity, 'P57');
  const labels = await fetchWikidataLabels([...castIds, ...directorIds]);
  const cast = normalizeCastList(castIds.map((id) => labels[id]));
  const directors = normalizeCastList(directorIds.map((id) => labels[id]));
  if (!cast.length && !directors.length) return null;
  const castDetails = normalizeCastMembers(cast);

  return {
    title: entity.labels?.en?.value || title,
    metadata: {
      cast,
      actors: cast,
      castDetails,
      director: directors.join(', '),
      metadataLookupSource: 'wikidata',
    },
  };
}

async function lookupExternalMetadata(type, item) {
  const title = getCleanTitle(item, type);
  const year = getYear(item);
  if (!title) return null;

  const tmdbMatch = await lookupTmdbMetadata(type, item).catch(() => null);
  if (tmdbMatch) return tmdbMatch;

  if (type === 'series') {
    const tvMazeMatch = await lookupTvMazeSeries(title, year).catch(() => null);
    if (tvMazeMatch) return tvMazeMatch;
  }

  return lookupWikidataMetadata(type, item);
}

function mergeEnrichedItem(baseItem, selectedVersion, enriched, type) {
  if (!enriched) return baseItem;
  const cleanTitle = getCleanTitle(baseItem, type);
  const castDetails = normalizeCastMembers(
    enriched.cast,
    enriched.actors,
    enriched.actor,
    enriched.metadata?.castDetails,
    enriched.metadata?.cast,
    enriched.metadata?.actors,
    enriched.metadata?.tmdb,
    baseItem?.metadata?.castDetails,
    selectedVersion?.metadata?.castDetails,
  );
  return {
    ...baseItem,
    ...enriched,
    title: cleanTitle,
    displayTitle: cleanTitle,
    cleanTitle,
    sourceItem: selectedVersion || baseItem?.sourceItem,
    selectedVersionId: selectedVersion?.id || baseItem?.selectedVersionId || '',
    activeVersionId: selectedVersion?.id || baseItem?.activeVersionId || '',
    metadata: {
      ...(baseItem?.metadata || {}),
      ...(enriched.metadata || {}),
      cleanTitle,
      ...(castDetails.length ? {
        cast: castDetails.map((member) => member.name),
        actors: castDetails.map((member) => member.name),
        castDetails,
      } : {}),
    },
  };
}

async function enrichMedia(type, item, selectedVersion) {
  if (!item) return null;
  const cacheKey = getCacheKey(type, item, selectedVersion);
  const cache = readCache();
  const cached = cache[cacheKey];
  if (cached?.item && Date.now() - cached.createdAt < METADATA_CACHE_TTL_MS) {
    return mergeEnrichedItem(item, selectedVersion, cached.item, type);
  }

  let enriched = null;
  try {
    const fetchTarget = type === 'series'
      ? buildSeriesFetchTarget(item, selectedVersion)
      : buildMovieFetchTarget(item, selectedVersion);
    if (fetchTarget?.metadata?.xtreamType === (type === 'series' ? 'series' : 'movie')) {
      enriched = type === 'series'
        ? await fetchXtreamSeriesInfo(fetchTarget)
        : await fetchXtreamMovieInfo(fetchTarget);
    }
  } catch {
    enriched = null;
  }

  if (!hasUsefulCast(enriched)) {
    try {
      const fallback = await lookupExternalMetadata(type, mergeEnrichedItem(item, selectedVersion, enriched, type));
      if (fallback) {
        enriched = {
          ...(enriched || {}),
          metadata: {
            ...(enriched?.metadata || {}),
            ...(fallback.metadata || {}),
          },
        };
      }
    } catch {
      // External metadata lookup is best-effort.
    }
  }

  if (enriched) {
    cache[cacheKey] = {
      createdAt: Date.now(),
      item: enriched,
    };
    writeCache(cache);
  }

  return mergeEnrichedItem(item, selectedVersion, enriched, type);
}

export function enrichMovieMetadata(movie, selectedVersion) {
  return enrichMedia('movie', movie, selectedVersion);
}

export function enrichSeriesMetadata(series, selectedVersion) {
  return enrichMedia('series', series, selectedVersion);
}
