/* global console, process */

const fs = require('node:fs/promises');

const COMPACT_ITEM_FIELDS = [
  'id',
  'title',
  'subtitle',
  'type',
  'category',
  'logoUrl',
  'coverUrl',
  'posterUrl',
  'streamUrl',
  'userAgent',
  'referer',
  'origin',
  'durationSeconds',
  'seriesId',
  'seriesTitle',
  'seasonNumber',
  'episodeNumber',
  'episodeTitle',
  'liveStatus',
  'accent',
  'metadata',
];

const COMPACT_METADATA_FIELDS = [
  'provider',
  'sourceType',
  'xtreamType',
  'xtreamId',
  'xtreamEpisodeId',
  'categoryId',
  'genre',
  'groupTitle',
  'extension',
  'epgChannelId',
  'liveStatus',
  'added',
  'rating',
  'releaseDate',
  'plot',
  'cast',
  'tvgId',
  'tvgName',
  'rawTitle',
  'cleanTitle',
  'country',
  'region',
  'regionSource',
  'providerApiTitle',
  'providerApiArtworkUrl',
  'epgIconUrl',
  'xtream',
];

const COMPACT_XTREAM_METADATA_FIELDS = [
  'xtreamType',
  'xtreamId',
  'xtreamEpisodeId',
  'groupTitle',
  'extension',
  'epgChannelId',
  'liveStatus',
];

function isPresent(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function mediaCategoryForType(type) {
  if (type === 'movie') return 'Movies';
  if (type === 'series') return 'Series';
  return 'Live TV';
}

function normalizeXtreamRef(xtream = {}) {
  if (!xtream?.serverUrl || !xtream?.username || !xtream?.password) return null;
  return {
    serverUrl: String(xtream.serverUrl).replace(/\/+$/g, ''),
    username: String(xtream.username),
    password: String(xtream.password),
    streamFormat: xtream.streamFormat || 'ts',
    userAgent: xtream.userAgent || '',
    referrer: xtream.referrer || xtream.referer || '',
    origin: xtream.origin || '',
  };
}

function buildXtreamStreamUrl(xtream, item = {}) {
  const metadata = item.metadata || {};
  const streamId = metadata.xtreamEpisodeId || metadata.xtreamId;
  if (!xtream || !streamId) return '';
  if (metadata.xtreamType === 'series') return '';
  if (metadata.xtreamType === 'movie' || item.type === 'movie') {
    return `${xtream.serverUrl}/movie/${xtream.username}/${xtream.password}/${streamId}.${metadata.extension || 'mp4'}`;
  }
  if (metadata.xtreamType === 'seriesEpisode') {
    return `${xtream.serverUrl}/series/${xtream.username}/${xtream.password}/${streamId}.${metadata.extension || 'mp4'}`;
  }
  return `${xtream.serverUrl}/live/${xtream.username}/${xtream.password}/${streamId}.${xtream.streamFormat || 'ts'}`;
}

function compactMetadata(metadata = {}, keepXtream = true, xtreamPlaylistItem = false) {
  const compact = {};
  const fields = xtreamPlaylistItem ? COMPACT_XTREAM_METADATA_FIELDS : COMPACT_METADATA_FIELDS;
  for (const field of fields) {
    if (field === 'xtream' && !keepXtream) continue;
    if (xtreamPlaylistItem && field === 'groupTitle' && metadata.groupTitle === mediaCategoryForType(metadata.xtreamType)) continue;
    if (isPresent(metadata[field])) compact[field] = metadata[field];
  }
  return compact;
}

function compactPlaylistItem(item, playlist) {
  const playlistXtream = playlist?.sourceType === 'xtream' ? normalizeXtreamRef(playlist.xtream) : null;
  const isPlaylistXtreamItem = Boolean(
    playlistXtream && (item.metadata?.sourceType === 'xtream' || item.metadata?.xtreamType || item.metadata?.xtreamId),
  );
  const compact = {};

  for (const field of COMPACT_ITEM_FIELDS) {
    if (field === 'metadata') {
      const metadata = compactMetadata(item.metadata || {}, !isPlaylistXtreamItem, isPlaylistXtreamItem);
      if (Object.keys(metadata).length) compact.metadata = metadata;
      continue;
    }

    if ((field === 'coverUrl' || field === 'posterUrl') && item[field] === item.logoUrl) continue;
    if (field === 'subtitle' && isPlaylistXtreamItem && item.subtitle === (item.metadata?.groupTitle || item.metadata?.genre)) continue;
    if (field === 'category' && isPlaylistXtreamItem && item.category === mediaCategoryForType(item.type)) continue;
    if (field === 'accent' && item.accent === '#00BFFF') continue;

    if (field === 'streamUrl' && isPlaylistXtreamItem) {
      const rebuiltUrl = buildXtreamStreamUrl(playlistXtream, item);
      if (!rebuiltUrl || item.streamUrl !== rebuiltUrl) compact.streamUrl = item.streamUrl;
      continue;
    }

    if (field === 'userAgent' && isPlaylistXtreamItem && item.userAgent === playlistXtream.userAgent) continue;
    if (field === 'referer' && isPlaylistXtreamItem && item.referer === playlistXtream.referrer) continue;
    if (field === 'origin' && isPlaylistXtreamItem && item.origin === playlistXtream.origin) continue;
    if (isPresent(item[field])) compact[field] = item[field];
  }

  return compact;
}

function compactCache(cache) {
  return {
    ...cache,
    playlists: (cache.playlists || []).map((playlist) => ({
      ...playlist,
      xtream: normalizeXtreamRef(playlist.xtream) || playlist.xtream,
      itemCount: Array.isArray(playlist.items) ? playlist.items.length : playlist.itemCount || 0,
      items: Array.isArray(playlist.items) ? playlist.items.map((item) => compactPlaylistItem(item, playlist)) : [],
    })),
  };
}

async function main() {
  const cachePath = process.argv[2];
  if (!cachePath) {
    throw new Error('Usage: node scripts/compact-cache.cjs /path/to/local-cache.json');
  }

  const before = await fs.stat(cachePath);
  const cache = JSON.parse(await fs.readFile(cachePath, 'utf8'));
  const compact = compactCache(cache);
  const backupPath = `${cachePath}.bak-${Date.now()}`;

  await fs.copyFile(cachePath, backupPath);
  await fs.writeFile(cachePath, JSON.stringify(compact));

  const after = await fs.stat(cachePath);
  const itemCount = (compact.playlists || []).reduce((total, playlist) => total + (playlist.itemCount || 0), 0);
  console.log(JSON.stringify({
    itemCount,
    beforeBytes: before.size,
    afterBytes: after.size,
    backupPath,
  }));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
