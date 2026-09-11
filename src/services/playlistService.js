import iptvPlaylistParser from 'iptv-playlist-parser';
import { getMediaEpgWindow } from './epgService.js';

const M3U_ATTRIBUTE_PATTERN = /([a-zA-Z0-9-_]+)\s*=\s*("[^"]*"|'[^']*'|[^\s]*)/g;
const DEFAULT_PROXY_ORIGIN = 'http://127.0.0.1:4873';
const PLAYLIST_REQUEST_TIMEOUT_MS = 45000;
const DEFAULT_SERIES_SEASON = 1;
const DEFAULT_SERIES_EPISODE = 1;

function resolveIptvnatorParser() {
  const parser = iptvPlaylistParser?.parse || iptvPlaylistParser?.default?.parse;
  if (typeof parser !== 'function') {
    throw new Error('IPTVnator playlist parser is not available.');
  }
  return parser;
}

function normalizeM3uUrl(url) {
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.pathname.toLowerCase().endsWith('/get.php')) {
      if (!parsed.searchParams.has('type')) parsed.searchParams.set('type', 'm3u_plus');
      if (!parsed.searchParams.has('output')) parsed.searchParams.set('output', 'm3u8');
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function isProxyResponse(url) {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/proxy\?url=/i.test(url);
}

async function fetchPlaylistTextWithFallback(normalizedUrl) {
  try {
    const nativeText = await fetchNativeText(normalizedUrl);
    if (nativeText != null) return nativeText;
  } catch (error) {
    console.warn('Native playlist request failed, falling back to proxy:', error);
  }

  const proxiedUrl = await getProxyUrl(normalizedUrl, { rewriteManifest: false });
  const firstResponse = await fetchWithTimeout(proxiedUrl);
  if (firstResponse.ok) return firstResponse.text();

  if (isProxyResponse(proxiedUrl)) {
    try {
      const directResponse = await fetchWithTimeout(normalizedUrl);
      if (directResponse.ok) return directResponse.text();
    } catch {
      // Keep the proxy failure as the user-facing error; it is the path used in production Electron.
    }
  }

  throw new Error(`Playlist request failed with ${firstResponse.status}`);
}

function inferMediaType({ groupTitle = '', title = '', streamUrl = '' }) {
  const haystack = `${groupTitle} ${title} ${streamUrl}`.toLowerCase();
  if (/\/series\//i.test(streamUrl) || /(series|season|episode|s\d{1,2}e\d{1,2}|\d{1,2}x\d{1,2}|tv shows)/i.test(haystack)) return 'series';
  if (/\/movie\//i.test(streamUrl) || /(movie|movies|vod|film|cinema|4k movie|uhd movie)/i.test(haystack)) return 'movie';
  return 'live';
}

function isDecorativePlaylistMarker(title = '') {
  const normalized = String(title).trim();
  if (!normalized) return true;
  if (/^#+$/.test(normalized)) return true;
  if (/^#+\s*[^#]+\s*#+$/.test(normalized)) return true;
  if (/^[=\-_*#\s]{5,}$/.test(normalized)) return true;
  if (/^(?:group|category|section)\s*[:|-]/i.test(normalized)) return true;
  return false;
}

function getPlaylistMarkerLabel(title = '') {
  const normalized = String(title || '')
    .replace(/^#EXTINF[^,]*,/i, '')
    .trim();
  if (!normalized) return '';

  const hashWrapped = normalized.match(/^#+\s*(?<label>[^#]+?)\s*#+$/);
  if (hashWrapped?.groups?.label) return cleanTitle(hashWrapped.groups.label);

  const namedGroup = normalized.match(/^(?:group|category|section)\s*[:|-]\s*(?<label>.+)$/i);
  if (namedGroup?.groups?.label) return cleanTitle(namedGroup.groups.label);

  const commentLabel = normalized
    .replace(/^#+\s*/, '')
    .replace(/\s*#+$/, '')
    .trim();
  if (commentLabel && commentLabel !== normalized && !/^[=\-_*#\s]{5,}$/.test(commentLabel)) {
    return cleanTitle(commentLabel);
  }

  return '';
}

function mediaCategoryForType(type) {
  if (type === 'movie') return 'Movies';
  if (type === 'series') return 'Series';
  return 'Live TV';
}

function slugify(value) {
  return String(value || 'untitled')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function titleKey(value) {
  return cleanTitle(value)
    .toLowerCase()
    .replace(/\b(?:fhd|uhd|hd|sd|4k|1080p|720p)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function firstValue(...values) {
  for (const value of values) {
    if (Array.isArray(value)) {
      const nestedValue = firstValue(...value);
      if (nestedValue) return nestedValue;
    }
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

function parseM3uAttributes(line) {
  const attributes = {};
  for (const match of line.matchAll(M3U_ATTRIBUTE_PATTERN)) {
    attributes[match[1].toLowerCase()] = match[2].replace(/^['"]|['"]$/g, '');
  }
  return attributes;
}

function cleanTitle(value) {
  return String(value || 'Untitled')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s|:;,]+|[-\s|:;,]+$/g, '')
    .trim() || 'Untitled';
}

function normalizeGroupTitle(value) {
  return String(value || '')
    .replace(/^#+|#+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getArtworkFromAttributes(attributes, baseUrl) {
  const rawCoverUrl = firstValue(
    attributes['tvg-logo'],
    attributes['tvg_logo'],
    attributes.logo,
    attributes.cover,
    attributes.poster,
    attributes.thumbnail,
    attributes.thumb,
    attributes.image,
    attributes['movie-image'],
    attributes.movie_image,
  );
  return rawCoverUrl ? resolvePlaylistUrl(rawCoverUrl, baseUrl) : '';
}

function getArtworkFromParsedItem(item, baseUrl) {
  const rawCoverUrl = firstValue(
    item?.tvg?.logo,
    item?.logo,
    item?.cover,
    item?.poster,
    item?.thumbnail,
    item?.image,
  );
  return rawCoverUrl ? resolvePlaylistUrl(rawCoverUrl, baseUrl) : '';
}

function getArtworkFromProviderRecord(record = {}) {
  return firstValue(
    record.stream_icon,
    record.cover,
    record.movie_image,
    record.poster,
    record.thumbnail,
    record.icon,
    record.logo,
    record.backdrop_path,
  );
}

function getTitleFromAttributes(rawTitle, attributes) {
  const title = firstValue(
    rawTitle,
    attributes['tvg-name'],
    attributes.name,
    attributes.title,
  );
  return cleanTitle(title);
}

function getEpgUrls(lines, baseUrl) {
  const header = lines.find((line) => line.startsWith('#EXTM3U'));
  if (!header) return [];
  const attributes = parseM3uAttributes(header);
  return firstValue(
    attributes['url-tvg'],
    attributes['x-tvg-url'],
    attributes['tvg-url'],
    attributes.epg,
  )
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url) => resolvePlaylistUrl(url, baseUrl));
}

function getParsedPlaylistEpgUrls(parsedPlaylist, baseUrl) {
  const attrs = parsedPlaylist?.header?.attrs || {};
  return firstValue(
    attrs['url-tvg'],
    attrs['x-tvg-url'],
    attrs['tvg-url'],
    attrs.epg,
  )
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url) => resolvePlaylistUrl(url, baseUrl));
}

// XMLTV timestamps look like "20260702143000 +0000" (YYYYMMDDHHmmss [zone]).
function parseXmlTvTimestamp(value = '') {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-]\d{4}))?/.exec(value.trim());
  if (!match) return NaN;
  const [, year, month, day, hour, minute, second, zone] = match;
  const isoZone = zone ? `${zone.slice(0, 3)}:${zone.slice(3)}` : 'Z';
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}${isoZone}`;
  return new Date(iso).getTime();
}

function parseXmlTv(xmlText, baseUrl) {
  const parser = new globalThis.DOMParser();
  const document = parser.parseFromString(xmlText, 'application/xml');
  if (document.querySelector('parsererror')) return new Map();

  const channels = new Map();
  document.querySelectorAll('channel').forEach((channel) => {
    const id = channel.getAttribute('id');
    if (!id) return;
    const displayName = cleanTitle(channel.querySelector('display-name')?.textContent || '');
    const icon = channel.querySelector('icon')?.getAttribute('src') || '';
    channels.set(id, {
      displayName: displayName === 'Untitled' ? '' : displayName,
      iconUrl: icon ? resolvePlaylistUrl(icon, baseUrl) : '',
      programmes: [],
    });
  });

  // Only keep programmes that haven't ended yet (current + upcoming) so
  // "now/next" lookups stay cheap even on feeds with tens of thousands of
  // channels and multi-day schedules.
  const now = Date.now();
  document.querySelectorAll('programme').forEach((programme) => {
    const channelId = programme.getAttribute('channel');
    const channel = channelId ? channels.get(channelId) : null;
    if (!channel) return;
    const stop = parseXmlTvTimestamp(programme.getAttribute('stop') || '');
    if (!Number.isFinite(stop) || stop < now) return;
    const start = parseXmlTvTimestamp(programme.getAttribute('start') || '');
    const title = cleanTitle(programme.querySelector('title')?.textContent || '');
    if (!Number.isFinite(start) || !title) return;
    channel.programmes.push({ start, stop, title });
  });
  channels.forEach((channel) => channel.programmes.sort((a, b) => a.start - b.start));

  return channels;
}

function getNowAndNextProgramme(programmes = []) {
  const now = Date.now();
  const nowIndex = programmes.findIndex((p) => p.start <= now && now < p.stop);
  const current = nowIndex >= 0 ? programmes[nowIndex] : null;
  const next = nowIndex >= 0 ? programmes[nowIndex + 1] : programmes.find((p) => p.start > now);
  return { current, next };
}

function applyEpgMetadata(items, epgChannels) {
  const enrichedItems = items.map((item) => {
    const tvgId = item.metadata?.tvgId;
    if (!tvgId || !epgChannels.has(tvgId)) return item;
    const epgChannel = epgChannels.get(tvgId);
    const artworkUrl = item.coverUrl || epgChannel.iconUrl || '';
    const { current, next } = getNowAndNextProgramme(epgChannel.programmes);
    return {
      ...item,
      title: epgChannel.displayName || item.title,
      logoUrl: artworkUrl,
      coverUrl: artworkUrl,
      posterUrl: artworkUrl,
      metadata: {
        ...item.metadata,
        epgDisplayName: epgChannel.displayName,
        epgIconUrl: epgChannel.iconUrl,
        epgNow: current?.title || '',
        epgNowEndsAt: current?.stop || null,
        epgNext: next?.title || '',
        epgNextStartsAt: next?.start || null,
        epgProgrammes: epgChannel.programmes,
      },
    };
  });
  enrichedItems.importInfo = items.importInfo;
  return enrichedItems;
}

function getXtreamCredentialsFromM3uUrl(url) {
  try {
    const parsed = new URL(url);
    if (!parsed.pathname.toLowerCase().endsWith('/get.php')) return null;
    const username = parsed.searchParams.get('username');
    const password = parsed.searchParams.get('password');
    if (!username || !password) return null;

    return {
      apiBaseUrl: `${parsed.origin}/player_api.php`,
      assetBaseUrl: parsed.origin,
      username,
      password,
    };
  } catch {
    return null;
  }
}

function buildProviderApiUrl(credentials, action) {
  const url = new URL(credentials.apiBaseUrl);
  url.searchParams.set('username', credentials.username);
  url.searchParams.set('password', credentials.password);
  url.searchParams.set('action', action);
  return url.toString();
}

function resolveProviderArtworkUrl(artworkUrl, credentials) {
  if (!artworkUrl) return '';
  return resolvePlaylistUrl(artworkUrl, credentials.assetBaseUrl);
}

async function fetchProviderAction(credentials, action) {
  const apiUrl = buildProviderApiUrl(credentials, action);
  const proxiedUrl = await getProxyUrl(apiUrl, { rewriteManifest: false });
  const response = await fetchWithTimeout(proxiedUrl, { timeout: 30000 });
  if (!response.ok) return [];
  const payload = await response.json();
  return Array.isArray(payload) ? payload : [];
}

async function fetchProviderMetadata(normalizedM3uUrl) {
  const credentials = getXtreamCredentialsFromM3uUrl(normalizedM3uUrl);
  if (!credentials) return null;

  const [liveStreams, movieStreams, seriesStreams] = await Promise.all([
    fetchProviderAction(credentials, 'get_live_streams').catch(() => []),
    fetchProviderAction(credentials, 'get_vod_streams').catch(() => []),
    fetchProviderAction(credentials, 'get_series').catch(() => []),
  ]);

  const byStream = new Map();
  const byTitle = new Map();
  const bySeriesTitle = new Map();

  function addRecord(type, id, record) {
    const title = cleanTitle(record.name || record.title || '');
    const artworkUrl = resolveProviderArtworkUrl(getArtworkFromProviderRecord(record), credentials);
    if (!title && !artworkUrl) return;
    const metadata = { type, title, artworkUrl };
    if (id) byStream.set(`${type}:${id}`, metadata);
    if (title) byTitle.set(`${type}:${titleKey(title)}`, metadata);
    if (type === 'series' && title) bySeriesTitle.set(titleKey(title), metadata);
  }

  liveStreams.forEach((stream) => addRecord('live', stream.stream_id, stream));
  movieStreams.forEach((stream) => addRecord('movie', stream.stream_id, stream));
  seriesStreams.forEach((series) => addRecord('series', series.series_id, series));

  return { byStream, byTitle, bySeriesTitle };
}

function getProviderStreamKey(item) {
  try {
    const parsed = new URL(item.streamUrl);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const section = parts.find((part) => ['live', 'movie', 'series'].includes(part.toLowerCase()))?.toLowerCase();
    const id = parts.at(-1)?.replace(/\.[a-z0-9]+$/i, '');
    if (!section || !id) return '';
    const type = section === 'live' ? 'live' : section === 'movie' ? 'movie' : 'series';
    return `${type}:${id}`;
  } catch {
    return '';
  }
}

function getStreamSection(streamUrl = '') {
  try {
    const parsed = new URL(streamUrl);
    return parsed.pathname.split('/').filter(Boolean)
      .find((part) => ['live', 'movie', 'series'].includes(part.toLowerCase()))
      ?.toLowerCase() || '';
  } catch {
    return '';
  }
}

function getParsedItemId({ playlistName, item, index, streamUrl, title }) {
  const stableValue = firstValue(item?.tvg?.id, item?.url, streamUrl, `${index}-${title}`);
  return `${playlistName}-${stableValue}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function normalizeParsedHttpHeaders(item = {}) {
  const httpHeaders = item.http || {};
  const userAgent = firstValue(httpHeaders['user-agent'], httpHeaders.userAgent, item.userAgent);
  const referer = firstValue(httpHeaders.referrer, httpHeaders.referer, item.referrer, item.referer);
  const origin = firstValue(httpHeaders.origin, item.origin);
  return { userAgent, referer, origin };
}

function normalizeIptvnatorParsedItem(item, playlistName, baseUrl, index) {
  const streamUrl = resolvePlaylistUrl(String(item?.url || '').trim(), baseUrl);
  if (!streamUrl) return null;

  const title = getTitleFromAttributes(item?.name || item?.tvg?.name || `Playlist item ${index + 1}`, {});
  if (isDecorativePlaylistMarker(title)) return null;

  const groupTitle = normalizeGroupTitle(item?.group?.title || item?.groupTitle || '');
  const section = getStreamSection(streamUrl);
  const type = section === 'movie' || section === 'series'
    ? section
    : inferMediaType({ groupTitle, title, streamUrl });
  const coverUrl = getArtworkFromParsedItem(item, baseUrl);
  const { userAgent, referer, origin } = normalizeParsedHttpHeaders(item);
  const catchup = {
    type: item?.catchup?.type || '',
    days: item?.catchup?.days || '',
    source: item?.catchup?.source ? resolvePlaylistUrl(item.catchup.source, baseUrl) : '',
  };
  const hasCatchup = Boolean(catchup.type || catchup.days || catchup.source || item?.timeshift || item?.tvg?.rec);
  const baseMetadata = {
    provider: playlistName,
    parser: 'iptvnator',
    tvgId: item?.tvg?.id || '',
    tvgName: item?.tvg?.name || '',
    tvgUrl: item?.tvg?.url || '',
    rawTitle: title,
    cleanTitle: title,
    groupTitle,
    categoryId: groupTitle || 'Recommended',
    genre: groupTitle,
    catchup,
    timeshift: item?.timeshift || '',
    tvgRec: item?.tvg?.rec || '',
    radio: item?.radio || '',
    line: item?.line || '',
    liveStatus: hasCatchup ? 'Catch-up' : '',
  };

  let nextTitle = title;
  let subtitle = groupTitle || playlistName;
  let seriesId;
  let seriesTitle;
  let seasonNumber;
  let episodeNumber;
  let episodeTitle;

  if (type === 'series') {
    const episodeMeta = parseSeriesEpisodeMeta(title);
    seriesId = slugify(episodeMeta.seriesTitle);
    seriesTitle = episodeMeta.seriesTitle;
    seasonNumber = episodeMeta.seasonNumber;
    episodeNumber = episodeMeta.episodeNumber;
    episodeTitle = episodeMeta.episodeTitle;
    nextTitle = episodeMeta.displayTitle;
    subtitle = `Season ${seasonNumber}, Episode ${episodeNumber}`;
  } else if (type === 'movie') {
    nextTitle = stripEpisodePattern(title) || title;
  }

  return {
    id: getParsedItemId({ playlistName, item, index, streamUrl, title: nextTitle }),
    title: nextTitle,
    subtitle,
    type,
    category: mediaCategoryForType(type),
    logoUrl: coverUrl,
    coverUrl,
    posterUrl: coverUrl,
    streamUrl,
    userAgent,
    referer,
    origin,
    seriesId,
    seriesTitle,
    seasonNumber,
    episodeNumber,
    episodeTitle,
    liveStatus: hasCatchup ? 'Catch-up' : '',
    accent: 'var(--accent)',
    palette: ['var(--accent)', type === 'live' ? 'var(--accent-2)' : 'var(--accent-alt)', '#101010'],
    metadata: baseMetadata,
  };
}

function parseM3uPlaylistWithIptvnatorParser(sourceText, playlistName = 'Imported Playlist', baseUrl = '') {
  const parse = resolveIptvnatorParser();
  const parsedPlaylist = parse(sourceText);
  const items = (parsedPlaylist?.items || [])
    .map((item, index) => normalizeIptvnatorParsedItem(item, playlistName, baseUrl, index))
    .filter(Boolean);

  items.importInfo = {
    epgUrls: getParsedPlaylistEpgUrls(parsedPlaylist, baseUrl),
    parser: 'iptvnator',
  };
  return items;
}

function applyProviderMetadata(items, providerMetadata) {
  if (!providerMetadata) return items;

  const enrichedItems = items.map((item) => {
    const streamMatch = providerMetadata.byStream.get(getProviderStreamKey(item));
    const titleMatch = providerMetadata.byTitle.get(`${item.type}:${titleKey(item.title)}`);
    const seriesMatch = item.type === 'series'
      ? providerMetadata.bySeriesTitle.get(titleKey(item.seriesTitle || item.metadata?.cleanTitle || item.title))
      : null;
    const metadata = streamMatch || titleMatch || seriesMatch;
    if (!metadata) return item;

    const artworkUrl = metadata.artworkUrl || item.coverUrl || '';
    const nextTitle = item.type === 'series'
      ? item.title
      : metadata.title || item.title;
    const nextSeriesTitle = item.type === 'series'
      ? metadata.title || item.seriesTitle
      : item.seriesTitle;

    return {
      ...item,
      title: nextTitle,
      seriesTitle: nextSeriesTitle,
      logoUrl: artworkUrl,
      coverUrl: artworkUrl,
      posterUrl: artworkUrl,
      metadata: {
        ...item.metadata,
        providerApiTitle: metadata.title,
        providerApiArtworkUrl: metadata.artworkUrl,
      },
    };
  });

  enrichedItems.importInfo = items.importInfo;
  return enrichedItems;
}

function stripSeriesNoise(value) {
  return String(value || '')
    .replace(/\[[^\]]*]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:fhd|uhd|hd|sd|4k|1080p|720p|x264|h264|h265|hevc)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripEpisodePattern(value) {
  return String(value || '')
    .replace(/\bS\d{1,2}\s*E\d{1,3}\b/gi, '')
    .replace(/\b\d{1,2}x\d{1,3}\b/gi, '')
    .replace(/\bSeason\s*\d{1,2}\s*Episode\s*\d{1,3}\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getPlaylistSourceSummary(playlist = {}, now = Date.now()) {
  const items = Array.isArray(playlist.items) ? playlist.items : [];
  const counts = {
    live: 0,
    movie: 0,
    series: 0,
    total: items.length,
  };
  let epgReady = false;
  let epgStale = false;
  let epgMappedChannels = 0;
  let epgOnDemandChannels = 0;

  for (const item of items) {
    if (item?.type === 'movie') {
      counts.movie += 1;
      continue;
    }
    if (item?.type === 'series') {
      counts.series += 1;
      continue;
    }
    if (item?.type !== 'live') continue;

    counts.live += 1;
    const metadata = item.metadata || {};
    const hasMapping = Boolean(metadata.epgChannelId || metadata.tvgId);
    const hasOnDemandEpg = Boolean(metadata.xtream && metadata.xtreamId);
    const hasCachedEpg = Boolean(
      metadata.epgNow ||
      metadata.epgNext ||
      (Array.isArray(metadata.epgProgrammes) && metadata.epgProgrammes.length),
    );

    if (hasMapping) epgMappedChannels += 1;
    if (hasOnDemandEpg) epgOnDemandChannels += 1;

    if (hasCachedEpg && !epgReady) {
      const epgWindow = getMediaEpgWindow(item, [], now);
      if (epgWindow.current || epgWindow.next) epgReady = true;
      else if (epgWindow.state === 'stale') epgStale = true;
    }
  }

  const accountStatus = String(playlist.accountInfo?.user_info?.status || '').trim();
  const normalizedAccountStatus = accountStatus.toLowerCase();
  const connectionState = normalizedAccountStatus && !['active', 'enabled', 'true'].includes(normalizedAccountStatus)
    ? 'attention'
    : counts.total > 0
      ? 'connected'
      : 'empty';

  let epg = {
    state: 'not-applicable',
    label: 'No live channels',
    detail: 'This source does not currently contain Live TV channels.',
  };
  if (counts.live > 0 && epgReady) {
    epg = {
      state: 'ready',
      label: 'EPG available',
      detail: 'Current or upcoming programme data is already cached for this source.',
    };
  } else if (counts.live > 0 && epgStale) {
    epg = {
      state: 'stale',
      label: 'EPG data is stale',
      detail: 'The existing guide data has ended and will be refreshed through the current guide flow.',
    };
  } else if (counts.live > 0 && epgMappedChannels > 0) {
    epg = {
      state: 'mapped',
      label: 'EPG mapping found',
      detail: `${epgMappedChannels.toLocaleString()} live ${epgMappedChannels === 1 ? 'channel has' : 'channels have'} an existing guide mapping.`,
    };
  } else if (counts.live > 0 && epgOnDemandChannels > 0) {
    epg = {
      state: 'on-demand',
      label: 'EPG available on demand',
      detail: 'Programme data is requested through the existing Xtream guide cache when a channel is selected.',
    };
  } else if (counts.live > 0) {
    epg = {
      state: 'unavailable',
      label: 'No EPG data detected',
      detail: 'Live playback remains available without programme information.',
    };
  }

  return {
    counts,
    connection: {
      state: connectionState,
      label: accountStatus || (counts.total > 0 ? 'Connected' : 'No catalog loaded'),
    },
    epg,
    refreshable: Boolean(
      playlist.sourceType === 'xtream' ||
      playlist.sourceUrl,
    ),
  };
}

function deriveEpisodeTitle({ rawTitle, cleanedTitle, seriesTitle, seasonNumber, episodeNumber, explicitEpisodeTitle }) {
  const explicitTitle = cleanTitle(stripSeriesNoise(explicitEpisodeTitle || ''));
  if (explicitTitle && explicitTitle !== 'Untitled') return explicitTitle;

  const strippedTitle = cleanTitle(stripEpisodePattern(cleanedTitle).replace(seriesTitle, ''));
  if (strippedTitle && strippedTitle !== 'Untitled' && titleKey(strippedTitle) !== titleKey(seriesTitle)) return strippedTitle;

  const compactCode = `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`;
  return cleanTitle(rawTitle) || compactCode;
}

export function parseSeriesEpisodeMeta(rawTitle = '') {
  const title = stripSeriesNoise(rawTitle);
  const patterns = [
    /^(?<series>.+?)[\s._-]+s(?<season>\d{1,2})\s*e(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
    /^(?<series>.+?)[\s._-]+(?<season>\d{1,2})x(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
    /^(?<series>.+?)[\s._-]+season\s*(?<season>\d{1,2})[\s._-]+episode\s*(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
    /^(?<series>.+?)[\s._-]+(?<season>\d{1,2})\s*-\s*(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
  ];

  for (const pattern of patterns) {
    const match = title.match(pattern);
    if (!match?.groups) continue;
    const seriesTitle = stripSeriesNoise(match.groups.series);
    const seasonNumber = Number(match.groups.season) || DEFAULT_SERIES_SEASON;
    const episodeNumber = Number(match.groups.episode) || DEFAULT_SERIES_EPISODE;
    const episodeTitle = deriveEpisodeTitle({
      rawTitle,
      cleanedTitle: title,
      seriesTitle,
      seasonNumber,
      episodeNumber,
      explicitEpisodeTitle: match.groups.episodeTitle,
    });

    return {
      seriesTitle,
      seasonNumber,
      episodeNumber,
      episodeTitle,
      displayTitle: `${seriesTitle} S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`,
    };
  }

  return {
    seriesTitle: title,
    seasonNumber: DEFAULT_SERIES_SEASON,
    episodeNumber: DEFAULT_SERIES_EPISODE,
    episodeTitle: title,
    displayTitle: title,
  };
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const { timeout: timeoutMs = PLAYLIST_REQUEST_TIMEOUT_MS, ...fetchOptions } = options;
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('The provider took too long to respond. Check the URL or try again.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchNativeText(url, options = {}) {
  if (!window.nexora?.fetchUrl) return null;

  const response = await window.nexora.fetchUrl(url, {
    timeout: options.timeout || PLAYLIST_REQUEST_TIMEOUT_MS,
    headers: options.headers || {},
  });
  if (response?.ok) return response.body || '';

  throw new Error(`Playlist request failed with ${response?.status || 0}`);
}

function resolvePlaylistUrl(url, baseUrl) {
  if (!baseUrl) return url;
  try {
    return new URL(url, baseUrl).toString();
  } catch {
    return url;
  }
}

function isAlreadyProxied(url) {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/proxy\?url=/i.test(url);
}

function parseM3uPlaylistFallback(sourceText, playlistName = 'Imported Playlist', baseUrl = '') {
  const lines = sourceText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const items = [];
  items.importInfo = {
    epgUrls: getEpgUrls(lines, baseUrl),
  };
  let pending = null;
  let currentGroupHint = '';
  let itemIndex = 0;

  for (const line of lines) {
    if (line.startsWith('#EXTINF')) {
      const titleStart = line.indexOf(',');
      const rawTitle = titleStart >= 0 ? line.slice(titleStart + 1) : '';
      const attributes = parseM3uAttributes(line);
      itemIndex += 1;
      const explicitGroupTitle = normalizeGroupTitle(attributes['group-title'] || attributes.group || attributes.category || '');
      const groupTitle = explicitGroupTitle || currentGroupHint;
      const title = getTitleFromAttributes(rawTitle, attributes);
      const markerLabel = getPlaylistMarkerLabel(title);
      if (markerLabel) currentGroupHint = markerLabel;
      if (isDecorativePlaylistMarker(title)) {
        pending = null;
        continue;
      }
      const initialType = inferMediaType({ groupTitle, title });
      const episodeMeta = initialType === 'series' ? parseSeriesEpisodeMeta(title) : null;
      const explicitEpisodeTitle = firstValue(
        attributes['episode-title'],
        attributes.episode_title,
        attributes['tvg-episode-title'],
        attributes['tvg_episode_title'],
        attributes.episode,
      );
      if (episodeMeta && explicitEpisodeTitle) {
        episodeMeta.episodeTitle = cleanTitle(explicitEpisodeTitle);
      }
      const coverUrl = getArtworkFromAttributes(attributes, baseUrl);
      const displayTitle = title;
      const explicitRegion = firstValue(attributes.country, attributes.region, attributes['tvg-country'], attributes['tvg-region']);
      const regionValue = explicitRegion || currentGroupHint || groupTitle;
      const regionSource = explicitRegion ? 'attribute' : currentGroupHint ? 'marker' : groupTitle ? 'group-title' : '';
      pending = {
        id: `${playlistName}-${attributes['tvg-id'] || itemIndex}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        title: initialType === 'series' && episodeMeta ? episodeMeta.displayTitle : displayTitle,
        subtitle: initialType === 'series' && episodeMeta ? `Season ${episodeMeta.seasonNumber}, Episode ${episodeMeta.episodeNumber}` : playlistName,
        type: initialType,
        category: mediaCategoryForType(initialType),
        categoryId: groupTitle || 'Recommended',
        logoUrl: coverUrl,
        coverUrl,
        posterUrl: coverUrl,
        streamUrl: '',
        seriesId: episodeMeta ? slugify(episodeMeta.seriesTitle) : undefined,
        seriesTitle: episodeMeta?.seriesTitle,
        seasonNumber: episodeMeta?.seasonNumber,
        episodeNumber: episodeMeta?.episodeNumber,
        episodeTitle: episodeMeta?.episodeTitle,
        accent: 'var(--accent)',
        palette: ['var(--accent)', 'var(--accent-2)', '#101010'],
        metadata: {
          provider: playlistName,
          tvgId: attributes['tvg-id'] || '',
          tvgName: attributes['tvg-name'] || '',
          rawTitle: title,
          cleanTitle: displayTitle,
          groupTitle,
          categoryId: groupTitle || 'Recommended',
          genre: groupTitle,
          country: attributes.country || attributes['tvg-country'] || '',
          region: regionValue,
          regionSource,
          liveStatus: attributes.status || attributes['live-status'] || '',
        },
      };
      continue;
    }

    if (line.startsWith('#') && !line.startsWith('#EXT')) {
      const markerLabel = getPlaylistMarkerLabel(line);
      if (markerLabel) currentGroupHint = markerLabel;
      continue;
    }

    if (pending && line.startsWith('#EXTIMG:')) {
      const imageUrl = resolvePlaylistUrl(line.slice('#EXTIMG:'.length).trim(), baseUrl);
      pending.logoUrl = imageUrl;
      pending.coverUrl = imageUrl;
      pending.posterUrl = imageUrl;
      continue;
    }

    if (!line.startsWith('#') && pending) {
      pending.streamUrl = resolvePlaylistUrl(line, baseUrl);
      if (isDecorativePlaylistMarker(pending.title)) {
        pending = null;
        continue;
      }
      pending.type = inferMediaType({
        groupTitle: pending.metadata?.groupTitle,
        title: pending.title,
        streamUrl: pending.streamUrl,
      });
      pending.category = mediaCategoryForType(pending.type);
      if (pending.type === 'series') {
        const episodeMeta = parseSeriesEpisodeMeta(pending.title);
        pending.seriesId = pending.seriesId || slugify(episodeMeta.seriesTitle);
        pending.seriesTitle = pending.seriesTitle || episodeMeta.seriesTitle;
        pending.seasonNumber = pending.seasonNumber || episodeMeta.seasonNumber;
        pending.episodeNumber = pending.episodeNumber || episodeMeta.episodeNumber;
        pending.episodeTitle = pending.episodeTitle || episodeMeta.episodeTitle;
        pending.title = episodeMeta.displayTitle;
        pending.subtitle = `Season ${pending.seasonNumber}, Episode ${pending.episodeNumber}`;
      } else {
        pending.title = stripEpisodePattern(pending.title) || pending.title;
        pending.subtitle = pending.metadata?.genre || playlistName;
      }
      if (pending.type === 'live' && !pending.liveStatus && pending.metadata?.liveStatus) {
        pending.liveStatus = pending.metadata.liveStatus;
      }
      items.push(pending);
      pending = null;
    }
  }

  return items;
}

export function parseM3uPlaylist(sourceText, playlistName = 'Imported Playlist', baseUrl = '') {
  try {
    const items = parseM3uPlaylistWithIptvnatorParser(sourceText, playlistName, baseUrl);
    if (items.length) return items;
  } catch (error) {
    console.warn('IPTVnator playlist parser failed, using Nexora fallback parser:', error);
  }

  return parseM3uPlaylistFallback(sourceText, playlistName, baseUrl);
}

async function fetchEpgChannels(epgUrls) {
  for (const epgUrl of epgUrls) {
    try {
      const proxiedUrl = await getProxyUrl(epgUrl, { rewriteManifest: false });
      const response = await fetchWithTimeout(proxiedUrl, { timeout: 20000 });
      if (!response.ok) continue;
      const xmlText = await response.text();
      const channels = parseXmlTv(xmlText, epgUrl);
      if (channels.size) return channels;
    } catch (error) {
      console.warn(`EPG load failed for ${epgUrl}:`, error);
    }
  }
  return new Map();
}

export async function getProxyUrl(url, options = {}) {
  if (!url) return '';
  if (isAlreadyProxied(url)) return url;
  if (url.startsWith('/proxy?url=')) return `${DEFAULT_PROXY_ORIGIN}${url}`;
  if (window.nexora?.proxyUrl) {
    return window.nexora.proxyUrl(url, options);
  }
  return url;
}

export async function fetchM3uPlaylist(url, playlistName) {
  const normalizedUrl = normalizeM3uUrl(url);
  const text = await fetchPlaylistTextWithFallback(normalizedUrl);
  let items = parseM3uPlaylist(text, playlistName, normalizedUrl);
  if (!items.length) {
    throw new Error('No playable channels were found in this M3U playlist.');
  }
  const providerMetadata = await fetchProviderMetadata(normalizedUrl);
  items = applyProviderMetadata(items, providerMetadata);
  const epgChannels = await fetchEpgChannels(items.importInfo?.epgUrls || []);
  items = epgChannels.size ? applyEpgMetadata(items, epgChannels) : items;
  return items;
}

export async function importM3uText(sourceText, playlistName = 'Imported Playlist', baseUrl = '') {
  let items = parseM3uPlaylist(sourceText, playlistName, baseUrl);
  if (!items.length) {
    throw new Error('No playable channels were found in this M3U playlist.');
  }

  const providerMetadata = baseUrl ? await fetchProviderMetadata(normalizeM3uUrl(baseUrl)) : null;
  items = applyProviderMetadata(items, providerMetadata);
  const epgChannels = await fetchEpgChannels(items.importInfo?.epgUrls || []);
  items = epgChannels.size ? applyEpgMetadata(items, epgChannels) : items;
  return items;
}
