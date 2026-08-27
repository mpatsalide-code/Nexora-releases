import { getHistoryKey, isUnfinishedProgress } from './userDataService.js';

function getTimestamp(value) {
  const timestamp = Date.parse(value || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function findWatchHistoryEntry(history = [], item = {}) {
  const historyKey = getHistoryKey(item);
  return (Array.isArray(history) ? history : []).find((entry) => (
    (historyKey && getHistoryKey(entry) === historyKey) ||
    (item.id && (entry.id === item.id || entry.stableItemId === item.id))
  )) || null;
}

export function formatPlaybackTime(value) {
  const totalSeconds = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatWatchedAt(value, now = new Date()) {
  const watchedDate = new Date(value || '');
  if (!Number.isFinite(watchedDate.getTime())) return '';

  const currentDate = now instanceof Date ? now : new Date(now);
  const startOfToday = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
  const startOfWatchedDay = new Date(watchedDate.getFullYear(), watchedDate.getMonth(), watchedDate.getDate());
  const dayDifference = Math.round((startOfToday.getTime() - startOfWatchedDay.getTime()) / 86400000);
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(watchedDate);

  if (dayDifference === 0) return `Today at ${time}`;
  if (dayDifference === 1) return `Yesterday at ${time}`;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: watchedDate.getFullYear() === currentDate.getFullYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(watchedDate);
}

export function getWatchProgress(history = [], item = {}) {
  const entry = findWatchHistoryEntry(history, item);
  if (!entry) return null;

  const progressSeconds = Math.max(0, Number(entry.progressSeconds || 0));
  const durationSeconds = Math.max(0, Number(entry.durationSeconds || entry.duration || item.duration || 0));
  const percent = durationSeconds > 0
    ? Math.max(progressSeconds > 0 ? 1 : 0, Math.min(100, Math.round((progressSeconds / durationSeconds) * 100)))
    : 0;
  const completed = entry.completed === true || !isUnfinishedProgress(entry);

  return {
    entry,
    completed,
    progressSeconds,
    durationSeconds,
    percent,
    watchedAt: entry.watchedAt || entry.playbackStartedAt || '',
    watchedAtLabel: formatWatchedAt(entry.watchedAt || entry.playbackStartedAt),
  };
}

export function withSavedWatchProgress(history = [], item = {}) {
  const watchProgress = getWatchProgress(history, item);
  if (!watchProgress) return item;
  return {
    ...item,
    historyKey: getHistoryKey(item),
    progressSeconds: watchProgress.progressSeconds,
    durationSeconds: watchProgress.durationSeconds || item.durationSeconds,
    resumeTime: watchProgress.completed ? 0 : watchProgress.progressSeconds,
    watchedAt: watchProgress.watchedAt,
  };
}

export function sortHistoryNewestFirst(history = []) {
  return [...(Array.isArray(history) ? history : [])]
    .sort((left, right) => getTimestamp(right.watchedAt) - getTimestamp(left.watchedAt));
}
