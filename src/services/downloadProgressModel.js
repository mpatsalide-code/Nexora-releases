const ACTIVE_STATUSES = new Set(['downloading', 'resuming']);
const COMPLETE_STATUSES = new Set(['downloaded', 'completed']);

export function formatDownloadBytes(value) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(size >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function resolveDownloadProgress(download = {}) {
  const status = String(download.status || 'downloaded').toLowerCase();
  const explicit = Number(download.percent ?? download.progress);
  if (COMPLETE_STATUSES.has(status)) return 100;
  if (!ACTIVE_STATUSES.has(status) && status !== 'paused') return 0;

  // HLS providers often do not expose a total byte count. Keep the bar
  // indeterminate until a segment-based percentage or a real total arrives.
  const total = Number(download.totalBytes || 0);
  const received = Number(download.bytesDownloaded || download.downloadedBytes || 0);
  if (Number.isFinite(explicit) && (total > 0 || explicit > 0)) return Math.max(0, Math.min(100, explicit));
  if (total > 0 && received >= 0) return Math.max(0, Math.min(100, received / total * 100));
  return null;
}

export function formatDownloadTransfer(download = {}, formatBytes = () => '') {
  const received = Number(download.bytesDownloaded || download.downloadedBytes || 0);
  const total = Number(download.totalBytes || 0);
  if (!Number.isFinite(received) || received <= 0) return '';
  return `${formatBytes(received)}${total > 0 ? ` / ${formatBytes(total)}` : ''}`;
}
