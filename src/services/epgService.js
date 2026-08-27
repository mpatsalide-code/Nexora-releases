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
