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

export function formatDownloadSpeed(value) {
  const speed = Number(value);
  return Number.isFinite(speed) && speed > 0 ? `${formatDownloadBytes(speed)}/s` : '';
}

export function formatDownloadEta(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 120) return `${Math.round(value)} sec left`;
  const minutes = Math.max(1, Math.round(value / 60));
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${hours}h${remainder ? ` ${remainder}m` : ''} left`;
}

export function getOfflineStorageBytes(downloads = []) {
  return downloads.reduce((sum, item) => {
    const value = Number(item?.fileSize || item?.bytesDownloaded || item?.downloadedBytes || item?.totalBytes || 0);
    return sum + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
}
