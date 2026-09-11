function parseCompactXmltvTimestamp(raw) {
  const match = String(raw || '').trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-])(\d{2})(\d{2})$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '00', sign, offsetHours, offsetMinutes] = match;
  const utc = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second);
  const offset = ((+offsetHours * 60) + +offsetMinutes) * 60_000;
  return utc - (sign === '+' ? offset : -offset);
}

export function normalizeEpgTimestamp(value, unixValue) {
  const numericUnix = Number(unixValue);
  if (Number.isFinite(numericUnix) && numericUnix > 0) return numericUnix < 1e12 ? numericUnix * 1000 : numericUnix;
  if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  const raw = String(value || '').trim();
  if (!raw) return null;
  const compact = parseCompactXmltvTimestamp(raw);
  if (compact !== null) return compact;
  if (/^\d{10,13}$/.test(raw)) {
    const numeric = Number(raw);
    return raw.length <= 10 ? numeric * 1000 : numeric;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeEpgProgramme(programme) {
  if (!programme) return null;
  return {
    title: String(programme.title || '').trim(),
    description: String(programme.description || programme.desc || '').trim(),
    category: String(programme.category || programme.genre || '').trim(),
    start: normalizeEpgTimestamp(programme.start, programme.startTimestamp ?? programme.start_timestamp),
    stop: normalizeEpgTimestamp(programme.stop || programme.end, programme.stopTimestamp ?? programme.stop_timestamp ?? programme.end_timestamp),
  };
}

export function getProgrammeProgress(programme, now = Date.now()) {
  if (!Number.isFinite(programme?.start) || !Number.isFinite(programme?.stop) || programme.stop <= programme.start) return null;
  return Math.max(0, Math.min(100, ((now - programme.start) / (programme.stop - programme.start)) * 100));
}

export function selectEpgWindow(programmes = [], now = Date.now()) {
  const normalized = programmes.map(normalizeEpgProgramme).filter((programme) => programme?.title).sort((a, b) => (a.start || 0) - (b.start || 0));
  const currentIndex = normalized.findIndex((programme) => Number.isFinite(programme.start) && Number.isFinite(programme.stop) && programme.start <= now && now < programme.stop);
  const current = currentIndex >= 0 ? normalized[currentIndex] : null;
  const next = currentIndex >= 0
    ? normalized.slice(currentIndex + 1).find((programme) => !Number.isFinite(programme.start) || programme.start >= current.stop) || null
    : normalized.find((programme) => Number.isFinite(programme.start) && programme.start > now) || null;
  const newestStop = normalized.reduce((latest, programme) => Math.max(latest, programme.stop || 0), 0);
  return {
    current,
    next,
    progress: getProgrammeProgress(current, now),
    state: current || next ? 'ready' : (normalized.length && newestStop < now ? 'stale' : 'unavailable'),
  };
}

export function getMediaEpgWindow(item, fetchedProgrammes = [], now = Date.now()) {
  const metadata = item?.metadata || {};
  const programmes = metadata.epgProgrammes?.length ? metadata.epgProgrammes : fetchedProgrammes;
  const window = selectEpgWindow(programmes || [], now);
  if (window.current || window.next) return window;
  const current = metadata.epgNow ? normalizeEpgProgramme({
    title: metadata.epgNow,
    description: metadata.epgDescription,
    start: metadata.epgNowStartsAt,
    stop: metadata.epgNowEndsAt,
  }) : null;
  const next = metadata.epgNext ? normalizeEpgProgramme({
    title: metadata.epgNext,
    start: metadata.epgNextStartsAt,
    stop: metadata.epgNextEndsAt,
  }) : null;
  return {
    current,
    next,
    progress: getProgrammeProgress(current, now),
    state: current || next ? 'ready' : 'unavailable',
  };
}

export function formatEpgTimeRange(programme) {
  if (!programme) return '';
  const format = (value) => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (Number.isFinite(programme.start) && Number.isFinite(programme.stop)) return `${format(programme.start)} – ${format(programme.stop)}`;
  if (Number.isFinite(programme.stop)) return `Ends ${format(programme.stop)}`;
  return '';
}

export function readFreshEpgCacheEntry(cache, key, now = Date.now(), ttlMs = 5 * 60 * 1000) {
  const entry = cache?.get?.(key);
  if (!entry || now - entry.createdAt >= ttlMs) return null;
  return entry.items;
}

export function getEpgSchedule(programmes = [], now = Date.now()) {
  const normalized = programmes.map(normalizeEpgProgramme).filter((p) => p?.title).sort((a, b) => (a.start || 0) - (b.start || 0));
  const currentIndex = normalized.findIndex((p) => Number.isFinite(p.start) && Number.isFinite(p.stop) && p.start <= now && now < p.stop);
  return {
    now: currentIndex >= 0 ? normalized[currentIndex] : null,
    next: currentIndex >= 0 ? normalized.slice(currentIndex + 1).find((p) => !Number.isFinite(p.start) || p.start >= normalized[currentIndex].stop) || null : null,
    later: normalized.slice(currentIndex >= 0 ? currentIndex + 1 : 0).filter((p) => !Number.isFinite(p.start) || p.start > now).slice(currentIndex >= 0 ? 1 : 0),
    programmes: normalized,
  };
}

export function getStartingSoon(programmes = [], now = Date.now(), windowMs = 30 * 60 * 1000) {
  return programmes.map(normalizeEpgProgramme).filter((p) => p?.title && Number.isFinite(p.start) && p.start >= now && p.start <= now + windowMs).sort((a, b) => a.start - b.start);
}

export function searchEpgProgrammes(programmes = [], query = '') {
  const term = String(query || '').trim().toLowerCase();
  if (!term) return [];
  return programmes.map((raw) => ({
    ...normalizeEpgProgramme(raw),
    channel: raw?.channel,
    channelItem: raw?.channelItem,
  })).filter((p) => p?.title && [p.title, p.description, p.category].some((v) => String(v || '').toLowerCase().includes(term)));
}

export function normalizeEpgChannelName(value) {
  return String(value || '').toLowerCase().replace(/\b(?:hd|fhd|uhd|4k)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matchEpgChannel(channel, epgChannels = []) {
  const id = String(channel?.metadata?.epgChannelId || channel?.metadata?.tvgId || '').trim();
  if (id) { const exact = epgChannels.find((item) => String(item.id || item.tvgId || '').trim() === id); if (exact) return { channel: exact, confidence: 'EXACT' }; }
  const name = normalizeEpgChannelName(channel?.title || channel?.name);
  const exactName = epgChannels.find((item) => normalizeEpgChannelName(item.name || item.title) === name);
  return exactName ? { channel: exactName, confidence: 'NORMALIZED_EXACT' } : null;
}

export function getAvailableEpgDays(programmes = [], now = Date.now()) {
  const days = new Map();
  programmes.map(normalizeEpgProgramme).filter((p) => p?.title && Number.isFinite(p.start)).forEach((p) => {
    const d = new Date(p.start); d.setHours(0, 0, 0, 0); days.set(d.getTime(), d.getTime());
  });
  return [...days.keys()].sort((a, b) => a - b).map((start) => ({ start, label: start === new Date(now).setHours(0, 0, 0, 0) ? 'Today' : new Date(start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) }));
}
