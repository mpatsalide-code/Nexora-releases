/**
 * Single-flight, bounded Stream Rescue coordinator.  Playback engines provide
 * the actual retry/fallback operations; this module owns ordering, caps and
 * cancellation so stale attempts cannot reopen old media.
 */
export const RESCUE_STATES = Object.freeze({ IDLE: 'idle', ISSUE_DETECTED: 'issue-detected', RECOVERING: 'recovering', FALLBACK: 'fallback', RESUMING: 'resuming', FAILED: 'failed', CANCELLED: 'cancelled' });

export class StreamRescueCoordinator {
  constructor({ maxAttempts = 3, delays = [0, 500, 1500], onState = () => {} } = {}) {
    this.maxAttempts = Math.max(1, maxAttempts);
    this.delays = delays;
    this.onState = onState;
    this.sequence = 0;
    this.timer = null;
    this.delayResolver = null;
    this.inFlight = null;
    this.state = RESCUE_STATES.IDLE;
  }

  cancel() {
    this.sequence += 1;
    if (this.timer) clearTimeout(this.timer);
    this.delayResolver?.();
    this.timer = null;
    this.delayResolver = null;
    this.state = RESCUE_STATES.CANCELLED;
    this.onState(this.state);
    this.inFlight = null;
  }

  beginSession() { this.cancel(); this.state = RESCUE_STATES.IDLE; return ++this.sequence; }

  async recover({ reason = 'unknown', retryPrimary, fallback, resume } = {}) {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this._recover({ reason, retryPrimary, fallback, resume });
    try { return await this.inFlight; } finally { this.inFlight = null; }
  }

  manualRetry({ reason = 'manual-retry', retryPrimary } = {}) {
    return this.recover({ reason, retryPrimary, fallback: async () => false });
  }

  async _recover({ reason = 'unknown', retryPrimary, fallback, resume } = {}) {
    this.sequence += 1;
    const sequence = this.sequence;
    this.state = RESCUE_STATES.ISSUE_DETECTED;
    this.onState(this.state, { reason, attempt: 0 });
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      if (sequence !== this.sequence) return { ok: false, cancelled: true };
      const delay = this.delays[Math.min(attempt - 1, this.delays.length - 1)] || 0;
      await new Promise((resolve) => { this.delayResolver = resolve; this.timer = setTimeout(resolve, delay); });
      this.timer = null;
      this.delayResolver = null;
      if (sequence !== this.sequence) return { ok: false, cancelled: true };
      this.state = attempt === 1 ? RESCUE_STATES.RECOVERING : RESCUE_STATES.FALLBACK;
      this.onState(this.state, { reason, attempt });
      try {
        const result = attempt === 1 ? await retryPrimary?.({ attempt, reason }) : await fallback?.({ attempt, reason });
        if (result !== false) {
          this.state = RESCUE_STATES.RESUMING;
          this.onState(this.state, { reason, attempt });
          await resume?.({ attempt, reason });
          this.state = RESCUE_STATES.IDLE;
          this.onState(this.state, { reason, attempt });
          return { ok: true, attempt };
        }
      } catch { /* continue to the bounded next attempt */ }
    }
    this.state = RESCUE_STATES.FAILED;
    this.onState(this.state, { reason, attempt: this.maxAttempts });
    return { ok: false, cancelled: false };
  }
}

export function classifyStreamIssue({ error, stalled = false, timedOut = false, isLive = false } = {}) {
  if (stalled) return 'STALL';
  if (timedOut) return 'TIMEOUT';
  const text = String(error?.message || error || '').toLowerCase();
  if (/network|fetch|offline|dns/.test(text)) return 'NETWORK';
  if (/hls|manifest|media error/.test(text)) return 'HLS_FATAL';
  if (/decode|codec/.test(text)) return 'DECODER';
  if (isLive && /ended|connection/.test(text)) return 'SOURCE_UNAVAILABLE';
  return 'UNKNOWN';
}
