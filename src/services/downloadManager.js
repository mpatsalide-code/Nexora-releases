export const DOWNLOAD_CONCURRENCY = 2;

export class DownloadScheduler {
  constructor({ limit = DOWNLOAD_CONCURRENCY, run = async () => {} } = {}) { this.limit = limit; this.run = run; this.active = new Map(); this.queue = []; this.generation = 0; }
  enqueue(job) {
    if (!job?.id || this.active.has(job.id) || this.queue.some((item) => item.id === job.id)) return false;
    let resolveResult;
    const promise = new Promise((resolve) => { resolveResult = resolve; });
    this.queue.push({ ...job, executionGeneration: ++this.generation, status: 'queued', promise, resolveResult });
    this.pump();
    return promise;
  }
  pump() {
    while (this.active.size < this.limit && this.queue.length) {
      const job = this.queue.shift();
      if (!job || job.status !== 'queued') continue;
      job.status = 'downloading';
      this.active.set(job.id, job);
      const generation = job.executionGeneration;
      Promise.resolve(this.run(job)).catch((error) => ({ ok: false, error: error?.message || 'Download failed.' })).then((result) => {
        if (this.active.get(job.id)?.executionGeneration !== generation) return;
        this.active.delete(job.id);
        job.resolveResult?.(result);
        this.pump();
      });
    }
  }
  pause(id) {
    const job = this.active.get(id);
    if (!job) return false;
    const previousGeneration = job.executionGeneration;
    job.executionGeneration = ++this.generation;
    job.status = 'paused';
    if (typeof window !== 'undefined') window.nexora?.pauseDownload?.(id, previousGeneration);
    this.active.delete(id);
    this.pump();
    return true;
  }
  cancel(id) { const active = this.active.get(id); if (active) { const previousGeneration = active.executionGeneration; active.executionGeneration = ++this.generation; active.status = 'cancelled'; if (typeof window !== 'undefined') window.nexora?.cancelDownload?.(id, previousGeneration); this.active.delete(id); this.pump(); return true; } const index = this.queue.findIndex((job) => job.id === id); if (index >= 0) { const [job] = this.queue.splice(index, 1); job.resolveResult?.({ ok: false, cancelled: true }); return true; } return false; }
}

export const downloadScheduler = new DownloadScheduler({
  run: (job) => {
    if (typeof window === 'undefined' || !window.nexora) return { ok: false, error: 'Desktop downloads unavailable.' };
    if (job.payload?.retry && (window.nexora.retryDownloadWithGeneration || window.nexora.retryDownload)) {
      return (window.nexora.retryDownloadWithGeneration || window.nexora.retryDownload)(job.id, job.payload.ownerId, job.executionGeneration, job.payload.profileId);
    }
    return window.nexora.downloadMedia?.({ ...job.payload, jobId: job.id, generation: job.executionGeneration });
  },
});

export function scheduleDownload(payload = {}) {
  const id = payload.downloadId || payload.mediaId;
  return id ? downloadScheduler.enqueue({ id, payload }) : Promise.resolve({ ok: false, error: 'Invalid download.' });
}

export function enqueueDownloads(items = [], active = 0, limit = DOWNLOAD_CONCURRENCY) {
  const queue = items.filter((item) => item && !['completed', 'downloaded', 'cancelled'].includes(String(item.status || '').toLowerCase()));
  return { active: Math.min(active, limit), queued: queue.slice(Math.max(0, limit - active)) };
}

export function getDownloadProgress(download) {
  const total = Number(download?.totalBytes || download?.fileSize || 0);
  const received = Number(download?.downloadedBytes || download?.bytesDownloaded || 0);
  return total > 0 ? Math.max(0, Math.min(100, received / total * 100)) : null;
}

export function canMarkDownloadComplete({ fileExists, finalized, receivedBytes, expectedBytes } = {}) {
  return Boolean(fileExists && finalized && (!Number.isFinite(expectedBytes) || receivedBytes === expectedBytes));
}
