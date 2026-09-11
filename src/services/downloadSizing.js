export function formatDownloadBytes(value) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return 'unavailable';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size >= 10 || unit === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`;
}

export function resolveDownloadEstimate(media = {}, existingDownload = {}, probeBytes = 0, manifestBytes = 0) {
  return [
    media.fileSize, media.size, media.contentLength,
    media.metadata?.fileSize, media.metadata?.size, media.metadata?.contentLength,
    probeBytes, manifestBytes, existingDownload.fileSize, existingDownload.totalBytes,
  ].map(Number).find((value) => Number.isFinite(value) && value > 0) || 0;
}

export function normalizeStorageBytes(freeBytes, totalBytes) {
  const free = Number(freeBytes);
  const total = Number(totalBytes);
  if (!Number.isFinite(free) || free < 0) return null;
  if (Number.isFinite(total) && total > 0) return Math.min(free, total);
  return free;
}
