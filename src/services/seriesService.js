function slugify(value) {
  return String(value || 'untitled')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const LANGUAGE_NAMES = {
  AF: 'Afrikaans',
  ORIGINAL: 'Original',
  AL: 'Albanian',
  ALB: 'Albanian',
  SQ: 'Albanian',
  AR: 'Arabic',
  ARA: 'Arabic',
  BG: 'Bulgarian',
  DA: 'Danish',
  DK: 'Danish',
  CZ: 'Czech',
  CS: 'Czech',
  DE: 'German',
  GER: 'German',
  EL: 'Greek',
  GR: 'Greek',
  EN: 'English',
  ENG: 'English',
  ES: 'Spanish',
  ESP: 'Spanish',
  FR: 'French',
  FRE: 'French',
  HE: 'Hebrew',
  HR: 'Croatian',
  HU: 'Hungarian',
  IN: 'Hindi',
  HI: 'Hindi',
  IT: 'Italian',
  ITA: 'Italian',
  JA: 'Japanese',
  JP: 'Japanese',
  KO: 'Korean',
  MK: 'Macedonian',
  MULTI: 'Multi Audio',
  NO: 'Norwegian',
  NL: 'Dutch',
  PL: 'Polish',
  PT: 'Portuguese',
  RO: 'Romanian',
  RU: 'Russian',
  SR: 'Serbian',
  SV: 'Swedish',
  SE: 'Swedish',
  SUB: 'Subtitled',
  TR: 'Turkish',
  UKR: 'Ukrainian',
  VO: 'Original Audio',
  VOSTFR: 'French Subtitles',
  ZH: 'Chinese',
  CN: 'Chinese',
};

const LANGUAGE_CODES = new Set(Object.keys(LANGUAGE_NAMES));
const LANGUAGE_ORDER = [
  'ORIGINAL',
  'VO',
  'EN',
  'ENG',
  'ALB',
  'AL',
  'SQ',
  'AR',
  'ARA',
  'MULTI',
  'DE',
  'GER',
  'FR',
  'FRE',
  'IT',
  'ITA',
  'ES',
  'ESP',
  'PT',
  'NL',
  'TR',
  'GR',
  'EL',
  'IN',
  'HI',
  'RU',
];

const PROVIDER_PREFIXES = [
  'NETFLIX',
  'HBO',
  'HBO MAX',
  'DISNEY',
  'DISNEY+',
  'D+',
  'PRIME',
  'PRIME VIDEO',
  'AMAZON',
  'APPLE TV',
  'APPLE TV+',
  'PARAMOUNT',
  'PARAMOUNT+',
  'HULU',
  'MAX',
  'AR-SUBS',
];

const CATEGORY_ORDER = [
  'Netflix',
  'HBO',
  'HBO Max',
  'Prime Video',
  'Disney',
  'Apple TV',
  'Recently Added',
  'Popular',
  'Recommended',
  'Action',
  'Comedy',
  'Drama',
  'Horror',
  'Crime',
  'Kids',
  'Anime',
  'Documentary',
  'Sci-Fi',
  'Movies',
  'Series',
  'Live TV',
];

const CATEGORY_MATCHERS = [
  { label: 'HBO Max', pattern: /\b(?:hbo\s*max|hbomax|max)\b/i },
  { label: 'HBO', pattern: /\bhbo\b/i },
  { label: 'Netflix', pattern: /\bnetflix\b/i },
  { label: 'Prime Video', pattern: /\b(?:prime\s*video|amazon\s*prime|prime)\b/i },
  { label: 'Disney', pattern: /\b(?:disney\+?|disney\s*plus)\b/i },
  { label: 'Apple TV', pattern: /\b(?:apple\s*tv\+?|apple)\b/i },
  { label: 'Recently Added', pattern: /\b(?:recent|recently|new|latest|added|last\s*added)\b/i },
  { label: 'Popular', pattern: /\b(?:popular|trending|top|hot|best)\b/i },
  { label: 'Recommended', pattern: /\b(?:recommend|recommended|featured|staff\s*picks?)\b/i },
  { label: 'Anime', pattern: /\b(?:anime|asian|manga|japan|japanese|korean|k-?drama)\b/i },
  { label: 'Kids', pattern: /\b(?:kids?|children|child|family|animation|animated|cartoon|disney|nickelodeon)\b/i },
  { label: 'Sci-Fi', pattern: /\b(?:sci\s*-?\s*fi|science\s*fiction|fantasy|fantasia)\b/i },
  { label: 'Crime', pattern: /\b(?:crime|criminal|detective|mystery|thriller|police|mafia)\b/i },
  { label: 'Action', pattern: /\b(?:action|adventure|aventura|war|western|superhero)\b/i },
  { label: 'Horror', pattern: /\b(?:horror|terror|scary|slasher)\b/i },
  { label: 'Comedy', pattern: /\b(?:comedy|comedies|komedi|sitcom|stand[-\s]?up)\b/i },
  { label: 'Documentary', pattern: /\b(?:doc|docs|documentary|documentaries|history|nature|biography|true\s*story)\b/i },
  { label: 'Drama', pattern: /\b(?:drama|romance|love|soap|telenovela)\b/i },
];

const LIVE_CATEGORY_ORDER = [
  'Last Played',
  'Favorites',
  'Sports',
  'News',
  'Kids',
  'Movies',
  'Cyprus',
  'Greece',
  'UK',
  'USA',
  'Afghanistan',
  'International',
];

const LIVE_COUNTRIES = {
  AF: 'Afghanistan',
  AFG: 'Afghanistan',
  CY: 'Cyprus',
  CYP: 'Cyprus',
  GR: 'Greece',
  GRE: 'Greece',
  GRC: 'Greece',
  EL: 'Greece',
  UK: 'UK',
  GB: 'UK',
  GBR: 'UK',
  US: 'USA',
  USA: 'USA',
};

function cleanLanguageCode(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .trim();
}

function languageNameFromCode(code) {
  const cleanCode = cleanLanguageCode(code);
  if (!cleanCode) return 'Original';
  return LANGUAGE_NAMES[cleanCode] || cleanCode;
}

function getLanguagePrefix(value) {
  const match = String(value || '').match(/^\s*(?:\[|\()?([A-Z]{2,10}|MULTI|ORIGINAL)(?:\]|\))?\s*(?:\||:|-|–|—|\/|▎|❘|❙|❚|┃|│|¦)\s*(.+)$/i);
  if (!match) return null;
  const code = cleanLanguageCode(match[1]);
  const normalizedPrefix = String(match[1] || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (PROVIDER_PREFIXES.includes(normalizedPrefix)) return null;
  if (/^(?:4K|UHD|FHD|HD|SD|HEVC|X264|X265|H264|H265)$/i.test(code)) return null;
  if (!LANGUAGE_CODES.has(code)) return null;
  return {
    code,
    name: languageNameFromCode(code),
    title: match[2].trim(),
  };
}

function stripLanguagePrefixes(value) {
  let title = String(value || '').trim();
  for (let index = 0; index < 4; index += 1) {
    const languagePrefix = getLanguagePrefix(title);
    if (!languagePrefix?.title || languagePrefix.title === title) break;
    title = languagePrefix.title.trim();
  }
  return title;
}

function stripProviderPrefix(value) {
  const providerPattern = PROVIDER_PREFIXES
    .map((provider) => provider.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
    .join('|');
  return String(value || '').replace(new RegExp(`^\\s*(?:${providerPattern})\\s*(?:\\||:|-|–|—|/|▎|❘|❙|❚|┃|│|¦)\\s*`, 'i'), '').trim();
}

function cleanMediaTitle(value) {
  return stripProviderPrefix(stripLanguagePrefixes(value || 'Untitled'))
    .replace(/\s+/g, ' ')
    .replace(/^[-\s|:;,]+|[-\s|:;,]+$/g, '')
    .trim() || 'Untitled';
}

function normalizeCategoryText(value) {
  return stripProviderPrefix(stripLanguagePrefixes(value || ''))
    .replace(/[|▎❘❙❚┃│¦]+/g, ' ')
    .replace(/[_/]+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s|:;,]+|[-\s|:;,]+$/g, '')
    .trim();
}

export function getCleanCategory(value, fallback = 'Recommended') {
  const providerSearch = stripLanguagePrefixes(value || '')
    .replace(/[|▎❘❙❚┃│¦]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const providerMatched = CATEGORY_MATCHERS.find(({ pattern }) => pattern.test(providerSearch));
  if (providerMatched) return providerMatched.label;

  const normalized = normalizeCategoryText(value);
  if (!normalized) return fallback;

  const searchable = normalized.replace(/,/g, ' ');
  const matched = CATEGORY_MATCHERS.find(({ pattern }) => pattern.test(searchable));
  if (matched) return matched.label;

  if (/^movies?$/i.test(normalized)) return fallback;
  if (/^(?:series|tv\s*series|shows?)$/i.test(normalized)) return fallback;
  if (/^(?:live|live\s*tv|channels?)$/i.test(normalized)) return fallback;

  return fallback;
}

export function getCategoryRank(category) {
  const index = CATEGORY_ORDER.indexOf(category);
  return index >= 0 ? index : CATEGORY_ORDER.length;
}

export function getLiveCategoryRank(category) {
  const index = LIVE_CATEGORY_ORDER.indexOf(category);
  return index >= 0 ? index : LIVE_CATEGORY_ORDER.length;
}

function getLivePrefix(value) {
  const match = String(value || '').match(/^\s*(?:\[|\()?([A-Z]{2,4})(?:\]|\))?\s*(?:\||:|-|–|—|\/|▎|❘|❙|❚|┃|│|¦)\s*(.+)$/i);
  if (!match) return null;
  const code = cleanLanguageCode(match[1]);
  if (!LIVE_COUNTRIES[code]) return null;
  return {
    code,
    country: LIVE_COUNTRIES[code],
    title: match[2].trim(),
  };
}

function getStreamIdFromUrl(url = '') {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const liveIndex = parts.findIndex((part) => part.toLowerCase() === 'live');
    if (liveIndex < 0) return '';
    return parts.at(-1)?.replace(/\.[a-z0-9]+$/i, '') || '';
  } catch {
    return String(url || '').match(/\/live\/[^/]+\/[^/]+\/([^/.?#]+)(?:\.[a-z0-9]+)?/i)?.[1] || '';
  }
}

export function getLiveStreamId(item = {}) {
  return String(
    item.streamId ||
    item.stream_id ||
    item.metadata?.liveStreamId ||
    item.metadata?.streamId ||
    item.metadata?.stream_id ||
    item.metadata?.xtreamId ||
    getStreamIdFromUrl(item.streamUrl || item.url || ''),
  ).trim();
}

export function getLiveTvgId(item = {}) {
  return String(
    item.tvgId ||
    item.metadata?.tvgId ||
    item.metadata?.epgChannelId ||
    '',
  ).trim();
}

export function getLiveChannelIdentity(item = {}) {
  const streamId = getLiveStreamId(item);
  const tvgId = getLiveTvgId(item);
  return {
    id: item.id || '',
    displayName: item.displayTitle || item.cleanTitle || cleanLiveTitle(item.title || item.name || item.metadata?.rawTitle || ''),
    rawName: item.metadata?.rawTitle || item.title || item.name || '',
    streamId,
    category: item.metadata?.liveCategory || item.category || item.subtitle || item.metadata?.groupTitle || '',
    rawCategory: item.metadata?.rawCategory || item.metadata?.groupTitle || item.subtitle || '',
    tvgId,
    sourceKey: streamId || tvgId || item.id || '',
  };
}

function cleanLiveTitle(value) {
  const livePrefix = getLivePrefix(value);
  return String(livePrefix?.title || value || 'Untitled Channel')
    .replace(/^\s*(?:\[[^\]]+\]|\([^)]+\))\s*/g, '')
    .replace(/^#+\s*/g, '')
    .replace(/^[|:;,\-–—\s▎❘❙❚┃│¦]+(?:[A-Z]{2,4})\s*(?:\||:|-|–|—|\/|▎|❘|❙|❚|┃|│|¦)\s*/i, '')
    .replace(/^\s*(?:[A-Z]{2,4})\s*(?:\||:|-|–|—|\/|▎|❘|❙|❚|┃|│|¦)\s*/i, '')
    .replace(/^[|:;,\-–—\s]+|[|:;,\-–—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim() || 'Untitled Channel';
}

function inferLiveCountry(title, rawCategory = '') {
  const prefix = getLivePrefix(title) || getLivePrefix(rawCategory);
  if (prefix?.country) return prefix.country;

  const text = `${title || ''} ${rawCategory || ''}`.toLowerCase();
  if (/\b(?:bbc|itv|channel\s*4|sky\s*news|sky\s*sports)\b/.test(text)) return 'UK';
  if (/\b(?:cnn|fox\s*news|nbc|abc|cbs|espn|usa)\b/.test(text)) return 'USA';
  if (/\b(?:cyta|cytavision|rik|cyprus)\b/.test(text)) return 'Cyprus';
  if (/\b(?:cosmote|nova\s*sports?|ert|mega\s*gr|skai|greece|greek)\b/.test(text)) return 'Greece';
  if (/\b(?:tolo|afghan|afghanistan)\b/.test(text)) return 'Afghanistan';
  return '';
}

function inferLiveCategory(title, rawCategory = '', country = '') {
  const text = `${title || ''} ${rawCategory || ''}`.toLowerCase();
  if (/\b(?:sport|sports|football|soccer|cytavision|cosmote\s*sport|supersport|bein|arena|sky\s*sports|espn|tennis|nba|nfl|ufc|f1)\b/.test(text)) return 'Sports';
  if (/\b(?:news|bbc\s*news|cnn|euronews|al\s*jazeera|sky\s*news|fox\s*news|msnbc)\b/.test(text)) return 'News';
  if (/\b(?:kids?|baby|cartoon|nickelodeon|disney\s*channel|boomerang|junior)\b/.test(text)) return 'Kids';
  if (/\b(?:movie|movies|cinema|film|premiere|box\s*office)\b/.test(text)) return 'Movies';
  return country || 'International';
}

export function getLiveChannelInfo(item) {
  const rawTitle = item?.title || item?.name || item?.metadata?.rawTitle || '';
  const rawCategory = item?.category || item?.groupTitle || item?.subtitle || item?.metadata?.groupTitle || item?.metadata?.genre || '';
  const title = cleanLiveTitle(rawTitle);
  const country = inferLiveCountry(rawTitle, rawCategory);
  const liveCategory = inferLiveCategory(rawTitle, rawCategory, country);
  const subtitle = country && country !== liveCategory ? `${country} / ${liveCategory}` : liveCategory;

  return {
    title,
    country,
    category: liveCategory,
    subtitle,
    rawCategory,
  };
}

export function groupLiveChannels(liveItems) {
  return liveItems
    .map((item, index) => {
      const liveInfo = getLiveChannelInfo(item);
      const identity = getLiveChannelIdentity(item);
      return {
        ...item,
        title: liveInfo.title,
        displayTitle: liveInfo.title,
        cleanTitle: liveInfo.title,
        streamId: item.streamId || identity.streamId,
        category: liveInfo.category,
        subtitle: liveInfo.subtitle,
        metadata: {
          ...(item.metadata || {}),
          rawTitle: item.metadata?.rawTitle || item.title || item.name || '',
          rawCategory: liveInfo.rawCategory,
          liveCountry: liveInfo.country,
          liveCategory: liveInfo.category,
          liveStreamId: identity.streamId,
          liveSourceKey: identity.sourceKey,
          livePlaylistIndex: item.metadata?.livePlaylistIndex ?? index,
          displayCategory: liveInfo.subtitle,
        },
      };
    })
    .sort((a, b) => (
      getLiveCategoryRank(a.category) - getLiveCategoryRank(b.category) ||
      a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
    ));
}

export function getCleanMediaTitle(value) {
  return cleanMediaTitle(value);
}

function stripEpisodeNoise(value) {
  return String(value || '')
    .replace(/\bS\d{1,2}\s*E\d{1,3}\b/gi, '')
    .replace(/\b\d{1,2}x\d{1,3}\b/gi, '')
    .replace(/\bSeason\s*\d{1,2}\s*Episode\s*\d{1,3}\b/gi, '')
    .replace(/\bSeason\s*\d{1,2}\b/gi, '')
    .replace(/\bEpisode\s*\d{1,3}\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s|:;,._]+|[-\s|:;,._]+$/g, '')
    .trim();
}

function cleanSeriesTitle(value) {
  return stripEpisodeNoise(cleanMediaTitle(value)) || cleanMediaTitle(value);
}

export function getCleanSeriesTitle(value) {
  return cleanSeriesTitle(value);
}

function normalizeMediaKey(value) {
  return stripEpisodeNoise(cleanMediaTitle(value))
    .toLowerCase()
    .replace(/\b(?:s\d{1,2}e\d{1,2}|season\s+\d+|episode\s+\d+|4k|uhd|fhd|hd|sd|cam|proper|remux|bluray|web-?dl)\b/gi, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getMediaFamilyKey(item) {
  const candidates = [
    item?.seriesTitle,
    item?.title,
    item?.name,
    item?.episodeTitle,
    item?.metadata?.providerApiTitle,
    item?.metadata?.cleanTitle,
    item?.metadata?.rawTitle,
    item?.sourceItem?.seriesTitle,
    item?.sourceItem?.title,
  ];

  for (const candidate of candidates) {
    const normalizedKey = normalizeMediaKey(candidate);
    if (normalizedKey) return slugify(normalizedKey);
  }

  const fallbackTitle = candidates.find(Boolean) || item?.id || 'untitled';
  return slugify(cleanMediaTitle(fallbackTitle));
}

function getMediaLanguage(item, rawTitle) {
  const titlePrefix = getLanguagePrefix(rawTitle) || getLanguagePrefix(item?.title) || getLanguagePrefix(item?.seriesTitle);
  const metadataLanguage = item?.metadata?.languageCode || item?.metadata?.language || item?.languageCode || '';
  const code = titlePrefix?.code || cleanLanguageCode(metadataLanguage);
  const name = titlePrefix?.name || item?.metadata?.languageName || item?.languageName || languageNameFromCode(code);
  return {
    code: code || 'ORIGINAL',
    name: name || 'Original',
  };
}

function getArtwork(item) {
  return item?.customCoverUrl || item?.coverUrl || item?.posterUrl || item?.logoUrl || item?.imageUrl || item?.thumbnailUrl || '';
}

function getRawTitle(item, fallback = '') {
  return item?.metadata?.rawTitle || item?.metadata?.rawVersionTitle || item?.rawTitle || fallback || item?.seriesTitle || item?.title || item?.name || '';
}

function getVersionTitleCandidate(item, fallback = '') {
  const candidates = [
    item?.rawTitle,
    item?.metadata?.rawVersionTitle,
    item?.seriesTitle,
    item?.title,
    item?.name,
    item?.metadata?.providerApiTitle,
    item?.metadata?.rawTitle,
    fallback,
  ];

  return candidates.find((candidate) => getLanguagePrefix(candidate)) || candidates.find(Boolean) || '';
}

function getCleanTitleCandidate(item, fallback = '') {
  const candidates = [
    item?.metadata?.cleanTitle,
    item?.seriesTitle,
    item?.title,
    item?.name,
    item?.metadata?.providerApiTitle,
    item?.metadata?.rawTitle,
    fallback,
  ];

  return candidates.find((candidate) => normalizeMediaKey(candidate)) || candidates.find(Boolean) || '';
}

function getVersionDisplayTitle(rawTitle, mediaTitle, language) {
  const languagePrefix = getLanguagePrefix(rawTitle);
  const versionTitle = String(languagePrefix?.title || rawTitle || mediaTitle || '')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s|:;,▎❘❙❚┃│¦]+|[-\s|:;,▎❘❙❚┃│¦]+$/g, '')
    .trim();
  return `${language.code || 'ORIGINAL'} | ${versionTitle || mediaTitle}`;
}

function getProviderKey(value) {
  const withoutLanguage = getLanguagePrefix(value)?.title || value || '';
  const normalized = String(withoutLanguage).toUpperCase().replace(/\s+/g, ' ').trim();
  const provider = [...PROVIDER_PREFIXES].sort((a, b) => b.length - a.length).find((candidate) => {
    const pattern = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp(`(?:^|[\\s|:;,_\\-–—/▎❘❙❚┃│¦])${pattern}(?:$|[\\s|:;,_\\-–—/▎❘❙❚┃│¦])`, 'i').test(normalized);
  });
  return provider ? slugify(provider) : '';
}

function getVersionKey(item, rawTitle, language, fallback) {
  const providerKey = getProviderKey(rawTitle || item?.metadata?.rawTitle || item?.title || item?.seriesTitle);
  if (providerKey) return `${language.code || 'ORIGINAL'}:${providerKey}`;
  const providerSeriesId = getProviderSeriesId(item);
  if (providerSeriesId) return `${language.code || 'ORIGINAL'}:provider-${providerSeriesId}`;
  return language.code || String(item?.id || item?.streamUrl || fallback || 'ORIGINAL');
}

function toEpisodeNumber(value, { allowZero = false } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || (!allowZero && number === 0)) return null;
  return number;
}

const SERIES_EPISODE_PATTERNS = [
  /^(?<series>.+?)[\s._-]+s(?<season>\d{1,2})\s*e(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
  /^(?<series>.+?)[\s._-]+(?<season>\d{1,2})x(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
  /^(?<series>.+?)[\s._-]+season\s*(?<season>\d{1,2})[\s._-]+episode\s*(?<episode>\d{1,3})(?:[\s._-]+(?<episodeTitle>.*))?$/i,
];

function getProviderSeriesId(item) {
  const metadata = item?.metadata || {};
  const value = (
    metadata.providerSeriesId ||
    metadata.xtreamSeriesId ||
    (metadata.xtreamType === 'series' ? metadata.xtreamId : '') ||
    item?.providerSeriesId ||
    ''
  );
  return String(value || '').trim();
}

function getProviderEpisodeId(item) {
  const metadata = item?.metadata || {};
  return String(
    metadata.providerEpisodeId ||
    metadata.xtreamEpisodeId ||
    item?.providerEpisodeId ||
    '',
  ).trim();
}

export function parseSeriesEpisodeIdentity(item = {}) {
  const rawTitle = typeof item === 'string'
    ? item
    : getRawTitle(item, item.title || item.name || item.episodeTitle || '');
  const title = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  const explicitSeason = toEpisodeNumber(
    typeof item === 'string' ? null : item.seasonNumber ?? item.season ?? item.metadata?.seasonNumber ?? item.metadata?.season,
    { allowZero: true },
  );
  const explicitEpisode = toEpisodeNumber(
    typeof item === 'string' ? null : item.episodeNumber ?? item.episode ?? item.metadata?.episodeNumber ?? item.metadata?.episode,
    { allowZero: true },
  );
  const patternMatch = SERIES_EPISODE_PATTERNS
    .map((pattern) => title.match(pattern))
    .find(Boolean);
  const seasonNumber = explicitSeason ?? toEpisodeNumber(patternMatch?.groups?.season, { allowZero: true });
  const episodeNumber = explicitEpisode ?? toEpisodeNumber(patternMatch?.groups?.episode, { allowZero: true });
  const seriesTitle = cleanSeriesTitle(
    typeof item === 'string'
      ? patternMatch?.groups?.series || title
      : item.seriesTitle || item.metadata?.providerApiTitle || patternMatch?.groups?.series || item.title || title,
  );
  const explicitEpisodeTitle = typeof item === 'string' ? '' : item.episodeTitle || item.metadata?.episodeTitle || '';
  const parsedEpisodeTitle = patternMatch?.groups?.episodeTitle
    ? cleanMediaTitle(patternMatch.groups.episodeTitle)
    : '';
  const normalizedExplicitTitle = explicitEpisodeTitle
    ? cleanMediaTitle(explicitEpisodeTitle)
    : '';
  const hasReliableEpisodeIdentity = seasonNumber !== null && episodeNumber !== null;
  const episodeTitle = (
    normalizedExplicitTitle &&
    !SERIES_EPISODE_PATTERNS.some((pattern) => pattern.test(normalizedExplicitTitle))
      ? normalizedExplicitTitle
      : parsedEpisodeTitle
  ) || (hasReliableEpisodeIdentity ? `Episode ${episodeNumber}` : cleanMediaTitle(typeof item === 'string' ? title : item?.title || title));

  return {
    providerSeriesId: getProviderSeriesId(typeof item === 'string' ? {} : item),
    providerEpisodeId: getProviderEpisodeId(typeof item === 'string' ? {} : item),
    seriesTitle: seriesTitle || cleanMediaTitle(title),
    seasonNumber,
    episodeNumber,
    episodeTitle,
    hasReliableEpisodeIdentity,
    identitySource: getProviderSeriesId(typeof item === 'string' ? {} : item)
      ? 'provider-id'
      : hasReliableEpisodeIdentity
        ? 'explicit-or-title'
        : 'unresolved',
  };
}

export function getSeriesTextDirection(value) {
  return /[\u0590-\u08ff]/u.test(String(value || '')) ? 'rtl' : 'ltr';
}

function getSeriesSourceKey(item) {
  const metadata = item?.metadata || {};
  return slugify(
    metadata.provider ||
    metadata.xtream?.serverUrl ||
    item?.sourceUrl ||
    'catalog',
  ) || 'catalog';
}

function getSeriesGroupIdentity(item, rawSeriesTitle, rawVersionTitle) {
  const providerSeriesId = getProviderSeriesId(item);
  const titleKey = normalizeMediaKey(rawSeriesTitle);
  const sourceKey = getSeriesSourceKey(item);
  const hasVersionSignal = Boolean(getLanguagePrefix(rawVersionTitle) || getProviderKey(rawVersionTitle));

  // A provider Series ID remains attached to each version and is used for
  // episode lookup. When the provider also supplies an explicit language or
  // edition marker, the canonical title plus that metadata is a sufficiently
  // strong relationship signal to present one show with real alternate
  // versions. Unmarked provider IDs stay separate.
  if (providerSeriesId && titleKey && hasVersionSignal) {
    return {
      key: `family:${sourceKey}:${titleKey}`,
      seriesId: slugify(titleKey),
      providerSeriesId,
      confidence: 'provider-id-with-version-metadata',
    };
  }

  if (providerSeriesId) {
    return {
      key: `provider:${sourceKey}:${providerSeriesId}`,
      seriesId: `provider-${slugify(sourceKey)}-${slugify(providerSeriesId)}`,
      providerSeriesId,
      confidence: 'provider-id',
    };
  }

  // For imported M3U-style records with no provider identity, an explicit
  // language/provider marker can support a family grouping.
  if (titleKey && hasVersionSignal) {
    return {
      key: `family:${sourceKey}:${titleKey}`,
      seriesId: slugify(titleKey),
      providerSeriesId: '',
      confidence: 'metadata-version',
    };
  }

  return {
    key: `title:${sourceKey}:${titleKey || slugify(rawSeriesTitle)}`,
    seriesId: slugify(titleKey || rawSeriesTitle) || 'untitled-series',
    providerSeriesId: '',
    confidence: titleKey ? 'title-fallback' : 'unresolved',
  };
}

function episodeSort(a, b) {
  const aSeason = Number.isInteger(a.seasonNumber) ? a.seasonNumber : Number.POSITIVE_INFINITY;
  const bSeason = Number.isInteger(b.seasonNumber) ? b.seasonNumber : Number.POSITIVE_INFINITY;
  const aEpisode = Number.isInteger(a.episodeNumber) ? a.episodeNumber : Number.POSITIVE_INFINITY;
  const bEpisode = Number.isInteger(b.episodeNumber) ? b.episodeNumber : Number.POSITIVE_INFINITY;
  return (
    aSeason - bSeason ||
    aEpisode - bEpisode ||
    String(a.episodeTitle || a.title || '').localeCompare(String(b.episodeTitle || b.title || ''), undefined, { sensitivity: 'base' })
  );
}

function versionSort(a, b) {
  const aCode = String(a.languageCode || a.metadata?.languageCode || 'ORIGINAL').toUpperCase();
  const bCode = String(b.languageCode || b.metadata?.languageCode || 'ORIGINAL').toUpperCase();
  const aIndex = LANGUAGE_ORDER.indexOf(aCode);
  const bIndex = LANGUAGE_ORDER.indexOf(bCode);
  const aRank = aIndex >= 0 ? aIndex : LANGUAGE_ORDER.length;
  const bRank = bIndex >= 0 ? bIndex : LANGUAGE_ORDER.length;
  if (aRank !== bRank) return aRank - bRank;
  return (a.languageName || '').localeCompare(b.languageName || '', undefined, { sensitivity: 'base' });
}

export function getMediaLanguageCode(version) {
  return cleanLanguageCode(version?.languageCode || version?.metadata?.languageCode || 'ORIGINAL') || 'ORIGINAL';
}

export function getMediaLanguageLabel(version) {
  const label = version?.languageName || version?.metadata?.languageName || '';
  if (label && label !== 'Original') return label;

  const code = getMediaLanguageCode(version);
  if (code && code !== 'ORIGINAL') return languageNameFromCode(code);
  return 'Original';
}

export function getMediaVersionSelectionKey(item) {
  return String(
    item?.id ||
    item?.seriesId ||
    normalizeMediaKey(item?.seriesTitle || item?.title || item?.name) ||
    '',
  ).trim();
}

export function getMediaLanguageVersions(item) {
  if (!item) return [];
  const rawVersions = Array.isArray(item.versions) && item.versions.length
    ? item.versions
    : [item.sourceItem || item];
  const seenLanguages = new Set();

  return rawVersions
    .map((version) => ({
      ...version,
      languageCode: getMediaLanguageCode(version),
      languageName: getMediaLanguageLabel(version),
    }))
    .filter((version) => {
      const languageKey = version.languageCode || version.id;
      if (seenLanguages.has(languageKey)) return false;
      seenLanguages.add(languageKey);
      return true;
    })
    .sort(versionSort);
}

export function getProviderMediaVersions(item) {
  if (!item) return [];

  const versionSources = [
    item.seriesVersions,
    item.versions,
    item.sourceSeries?.versions,
    item.sourceItem?.versions,
  ];
  const candidates = [];

  for (const source of versionSources) {
    if (Array.isArray(source)) candidates.push(...source);
  }

  if (!candidates.length && item.sourceItem) candidates.push(item.sourceItem);
  if (!candidates.length) candidates.push(item);

  const seen = new Set();
  return candidates
    .map((version) => ({
      ...version,
      languageCode: getMediaLanguageCode(version),
      languageName: getMediaLanguageLabel(version),
    }))
    .filter((version) => {
      const versionKey = String(version.id || version.streamUrl || version.metadata?.streamUrl || version.languageCode || '').trim();
      const languageKey = String(version.languageCode || '').trim();
      const key = versionKey || languageKey;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(versionSort);
}

export function getSelectedMediaVersion(item, audioSelections = {}) {
  if (!item) return null;
  const versions = getProviderMediaVersions(item);
  const rememberedId = audioSelections[getMediaVersionSelectionKey(item)];
  const selectedId = rememberedId || item.selectedVersionId || item.activeVersionId || item.sourceItem?.id;
  return versions.find((version) => version.id === selectedId) || versions[0] || item.sourceItem || item;
}

export function getMediaVersionEpisodes(item, version = getSelectedMediaVersion(item)) {
  const versionEpisodes = Array.isArray(version?.episodes) ? version.episodes : [];
  if (versionEpisodes.length) return versionEpisodes;

  const episodes = Array.isArray(item?.episodes) ? item.episodes : [];
  if (!episodes.length) return [];

  const languageCode = getMediaLanguageCode(version);
  const matchingEpisodes = episodes.filter((episode) => getMediaLanguageCode(episode) === languageCode);
  return matchingEpisodes.length ? matchingEpisodes : episodes;
}

function applyVersionMetadata(item, mediaTitle, rawTitle, language) {
  const rawCategory = item.category || item.groupTitle || item.subtitle || item.metadata?.groupTitle || item.metadata?.genre || '';
  const displayCategory = getCleanCategory(rawCategory, item.type === 'series' ? 'Series' : item.type === 'movie' ? 'Movies' : 'Recommended');
  return {
    ...item,
    title: mediaTitle,
    displayTitle: mediaTitle,
    cleanTitle: mediaTitle,
    lang: language.code,
    versionTitle: mediaTitle,
    versionDisplayTitle: getVersionDisplayTitle(rawTitle, mediaTitle, language),
    rawTitle,
    languageCode: language.code,
    languageName: language.name,
    versionLabel: language.name,
    metadata: {
      ...(item.metadata || {}),
      rawCategory,
      displayCategory,
      languageCode: language.code,
      languageName: language.name,
      cleanTitle: mediaTitle,
      rawVersionTitle: rawTitle,
    },
  };
}

export function groupMovieItems(movieItems) {
  const groups = new Map();

  for (const item of movieItems) {
    const rawTitle = getVersionTitleCandidate(item, getRawTitle(item, item.title || item.name));
    const titleCandidate = getCleanTitleCandidate(item, rawTitle);
    const mediaTitle = cleanMediaTitle(titleCandidate || rawTitle);
    const mediaKey = slugify(normalizeMediaKey(titleCandidate || rawTitle) || mediaTitle) || item.id || slugify(rawTitle);
    const groupId = `movie-${mediaKey}`;
    const language = getMediaLanguage(item, rawTitle);
    const rawCategory = item.category || item.groupTitle || item.subtitle || item.metadata?.groupTitle || item.metadata?.genre || '';
    const displayCategory = getCleanCategory(rawCategory, 'Recommended');
    const current = groups.get(groupId) || {
      ...item,
      id: groupId,
      title: mediaTitle,
      displayTitle: mediaTitle,
      cleanTitle: mediaTitle,
      rawTitle: mediaTitle,
      displayProviderTitle: mediaTitle,
      type: 'movie',
      category: displayCategory,
      logoUrl: getArtwork(item),
      coverUrl: getArtwork(item),
      posterUrl: getArtwork(item),
      streamUrl: '',
      metadata: {
        ...(item.metadata || {}),
        groupedMovie: true,
        rawCategory,
        displayCategory,
        cleanTitle: mediaTitle,
        languageCode: language.code,
        languageName: language.name,
      },
      sourceItem: item,
      versions: [],
      _versionMap: new Map(),
    };

    if (!current.coverUrl && getArtwork(item)) {
      current.logoUrl = getArtwork(item);
      current.coverUrl = getArtwork(item);
      current.posterUrl = getArtwork(item);
    }

    const versionKey = getVersionKey(item, rawTitle, language, groupId);
    if (!current._versionMap.has(versionKey)) {
      current._versionMap.set(versionKey, applyVersionMetadata(item, mediaTitle, rawTitle, language));
    }
    groups.set(groupId, current);
  }

  return Array.from(groups.values())
    .map((movie) => {
      const versions = Array.from(movie._versionMap.values()).sort(versionSort);
      delete movie._versionMap;

      const primaryVersion = versions.find((version) => ['EN', 'ENG'].includes(version.languageCode)) || versions[0] || movie.sourceItem;
      return {
        ...movie,
        title: movie.cleanTitle || movie.title,
        displayTitle: movie.cleanTitle || movie.title,
        cleanTitle: movie.cleanTitle || movie.title,
        rawTitle: movie.cleanTitle || movie.title,
        sourceItem: primaryVersion,
        streamUrl: primaryVersion?.streamUrl || movie.streamUrl || '',
        languageCode: primaryVersion?.languageCode || 'ORIGINAL',
        languageName: primaryVersion?.languageName || 'Original',
        selectedVersion: primaryVersion?.languageCode || 'ORIGINAL',
        selectedVersionId: primaryVersion?.id || '',
        activeVersionId: primaryVersion?.id || '',
        metadata: {
          ...(movie.metadata || {}),
          cleanTitle: movie.cleanTitle || movie.title,
          rawCategory: movie.metadata?.rawCategory || primaryVersion?.metadata?.rawCategory || '',
          displayCategory: movie.metadata?.displayCategory || primaryVersion?.metadata?.displayCategory || movie.category || 'Recommended',
          languageCode: primaryVersion?.languageCode || movie.metadata?.languageCode || 'ORIGINAL',
          languageName: primaryVersion?.languageName || movie.metadata?.languageName || 'Original',
        },
        versions,
        subtitle: movie.category || 'Movie',
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

export function groupSeriesShows(seriesItems) {
  const groups = new Map();

  for (const item of seriesItems) {
    const rawVersionTitle = getVersionTitleCandidate(item, getRawTitle(item, item.seriesTitle || item.title));
    const parsedEpisodeIdentity = item.streamUrl ? parseSeriesEpisodeIdentity(item) : null;
    const parsedSeriesTitle = parsedEpisodeIdentity?.hasReliableEpisodeIdentity
      ? parsedEpisodeIdentity.seriesTitle
      : '';
    const rawSeriesTitle = parsedSeriesTitle || getCleanTitleCandidate(item, rawVersionTitle);
    const seriesTitle = cleanSeriesTitle(rawSeriesTitle);
    const groupIdentity = getSeriesGroupIdentity(item, rawSeriesTitle, rawVersionTitle);
    const seriesKey = groupIdentity.key;
    const language = getMediaLanguage(item, rawVersionTitle || rawSeriesTitle);
    const rawCategory = item.category || item.groupTitle || item.subtitle || item.metadata?.groupTitle || item.metadata?.genre || '';
    const displayCategory = getCleanCategory(rawCategory, 'Recommended');
    const current = groups.get(seriesKey) || {
      id: groupIdentity.seriesId,
      title: seriesTitle,
      displayTitle: seriesTitle,
      cleanTitle: seriesTitle,
      rawTitle: seriesTitle,
      seriesId: groupIdentity.seriesId,
      seriesTitle,
      subtitle: 'Series',
      type: 'series',
      category: displayCategory,
      logoUrl: getArtwork(item),
      coverUrl: getArtwork(item),
      posterUrl: getArtwork(item),
      streamUrl: '',
      accent: item.accent || 'var(--accent)',
      palette: item.palette || ['var(--accent)', 'var(--accent-alt)', '#101010'],
      metadata: {
        ...(item.metadata || {}),
        groupedSeries: true,
        seriesIdentityConfidence: groupIdentity.confidence,
        providerSeriesId: groupIdentity.providerSeriesId,
        providerSeriesIds: groupIdentity.providerSeriesId ? [groupIdentity.providerSeriesId] : [],
        rawCategory,
        displayCategory,
        cleanTitle: seriesTitle,
        languageCode: language.code,
        languageName: language.name,
      },
      sourceItem: item,
      episodes: [],
      versions: [],
      _versionMap: new Map(),
    };

    if (groupIdentity.providerSeriesId && !current.metadata.providerSeriesIds.includes(groupIdentity.providerSeriesId)) {
      current.metadata.providerSeriesIds.push(groupIdentity.providerSeriesId);
    }

    if (!current.coverUrl && getArtwork(item)) {
      current.logoUrl = getArtwork(item);
      current.coverUrl = getArtwork(item);
      current.posterUrl = getArtwork(item);
    }

    const versionKey = getVersionKey(item, rawVersionTitle || rawSeriesTitle, language, `${seriesKey}:original`);
    const version = current._versionMap.get(versionKey) || {
      ...applyVersionMetadata(item, seriesTitle, rawSeriesTitle, language),
      id: item.id || versionKey,
      title: seriesTitle,
      rawTitle: rawSeriesTitle,
      seriesId: groupIdentity.seriesId,
      seriesTitle,
      type: 'series',
      streamUrl: '',
      episodes: [],
      providerSeriesId: groupIdentity.providerSeriesId,
    };

    if (!getArtwork(version) && getArtwork(item)) {
      version.logoUrl = getArtwork(item);
      version.coverUrl = getArtwork(item);
      version.posterUrl = getArtwork(item);
    }

    if (item.streamUrl) {
      const episodeIdentity = parseSeriesEpisodeIdentity(item);
      const episode = {
        ...item,
        title: item.episodeTitle || item.title,
        subtitle: episodeIdentity.hasReliableEpisodeIdentity
          ? `Season ${episodeIdentity.seasonNumber}, Episode ${episodeIdentity.episodeNumber}`
          : 'Episode metadata unavailable',
        seasonNumber: episodeIdentity.seasonNumber,
        episodeNumber: episodeIdentity.episodeNumber,
        episodeTitle: episodeIdentity.episodeTitle,
        seriesId: groupIdentity.seriesId,
        seriesTitle,
        languageCode: language.code,
        languageName: language.name,
        providerSeriesId: episodeIdentity.providerSeriesId || groupIdentity.providerSeriesId,
        providerEpisodeId: episodeIdentity.providerEpisodeId,
        metadata: {
          ...(item.metadata || {}),
          languageCode: language.code,
          languageName: language.name,
          rawVersionTitle: rawSeriesTitle,
          providerSeriesId: episodeIdentity.providerSeriesId || groupIdentity.providerSeriesId,
          providerEpisodeId: episodeIdentity.providerEpisodeId,
          seriesIdentityConfidence: groupIdentity.confidence,
        },
      };
      current.episodes.push(episode);
      version.episodes.push(episode);
    }

    current._versionMap.set(versionKey, version);
    groups.set(seriesKey, current);
  }

  return Array.from(groups.values())
    .map((show) => {
      const versions = Array.from(show._versionMap.values()).map((version) => ({
        ...version,
        title: show.title,
        seriesTitle: show.title,
        episodes: (version.episodes || []).sort(episodeSort),
      })).sort(versionSort);
      delete show._versionMap;

      const primaryVersion = versions.find((version) => ['EN', 'ENG'].includes(version.languageCode)) || versions[0] || show.sourceItem;
      return {
        ...show,
        title: show.cleanTitle || show.title,
        displayTitle: show.cleanTitle || show.title,
        cleanTitle: show.cleanTitle || show.title,
        rawTitle: show.cleanTitle || show.title,
        seriesTitle: show.cleanTitle || show.seriesTitle || show.title,
        sourceItem: primaryVersion,
        languageCode: primaryVersion?.languageCode || show.languageCode || 'ORIGINAL',
        languageName: primaryVersion?.languageName || show.languageName || 'Original',
        selectedVersion: primaryVersion?.languageCode || 'ORIGINAL',
        selectedVersionId: primaryVersion?.id || '',
        activeVersionId: primaryVersion?.id || '',
        metadata: {
          ...(show.metadata || {}),
          cleanTitle: show.cleanTitle || show.title,
          rawCategory: show.metadata?.rawCategory || primaryVersion?.metadata?.rawCategory || '',
          displayCategory: show.metadata?.displayCategory || primaryVersion?.metadata?.displayCategory || show.category || 'Recommended',
          languageCode: primaryVersion?.languageCode || show.metadata?.languageCode || 'ORIGINAL',
          languageName: primaryVersion?.languageName || show.metadata?.languageName || 'Original',
        },
        episodes: show.episodes.sort(episodeSort),
        versions,
        subtitle: show.episodes.length ? `${show.episodes.length} episodes` : 'Series',
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

export function groupEpisodesBySeason(episodes) {
  const seasons = new Map();

  for (const episode of episodes) {
    const seasonNumber = Number.isInteger(episode.seasonNumber) ? episode.seasonNumber : null;
    if (!seasons.has(seasonNumber)) seasons.set(seasonNumber, []);
    seasons.get(seasonNumber).push(episode);
  }

  return Array.from(seasons.entries())
    .sort(([a], [b]) => {
      if (a === null) return 1;
      if (b === null) return -1;
      return a - b;
    })
    .map(([seasonNumber, seasonEpisodes]) => ({
      seasonNumber,
      episodes: seasonEpisodes.sort(episodeSort),
    }));
}

export function getSeriesDetailState({ loading = false, error = '', episodes = [] } = {}) {
  if (loading) return 'loading';
  if (error) return 'error';
  return Array.isArray(episodes) && episodes.length ? 'populated' : 'empty';
}
