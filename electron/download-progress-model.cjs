const DEFAULT_ALPHA = 0.2;
const DEFAULT_WARMUP_MS = 2500;
const DEFAULT_STALL_MS = 6000;

function finiteNonNegative(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function createTransferEstimator(options = {}) {
  const alpha = Math.min(1, Math.max(0.01, Number(options.alpha) || DEFAULT_ALPHA));
  const warmupMs = Math.max(0, Number(options.warmupMs ?? DEFAULT_WARMUP_MS));
  const stallMs = Math.max(1000, Number(options.stallMs ?? DEFAULT_STALL_MS));
  const state = {
    startedAt: 0,
    lastAt: 0,
    lastBytes: 0,
    lastIncreaseAt: 0,
    smoothedSpeed: 0,
    sampleCount: 0,
    initialized: false,
  };

  return {
    reset(bytes = 0, now = Date.now()) {
      const timestamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
      const received = finiteNonNegative(bytes);
      state.startedAt = timestamp;
      state.lastAt = timestamp;
      state.lastBytes = received;
      state.lastIncreaseAt = timestamp;
      state.smoothedSpeed = 0;
      state.sampleCount = 0;
      state.initialized = true;
    },
    sample(bytes = 0, totalBytes = 0, now = Date.now(), status = 'downloading') {
      const timestamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
      const received = finiteNonNegative(bytes);
      const total = finiteNonNegative(totalBytes);
      const normalizedStatus = String(status || '').toLowerCase();

      if (!state.initialized || received < state.lastBytes) {
        this.reset(received, timestamp);
      } else {
        const elapsedMs = timestamp - state.lastAt;
        const delta = received - state.lastBytes;
        if (delta > 0 && elapsedMs > 0) {
          const instantSpeed = delta / (elapsedMs / 1000);
          state.smoothedSpeed = state.smoothedSpeed > 0
            ? (alpha * instantSpeed) + ((1 - alpha) * state.smoothedSpeed)
            : instantSpeed;
          state.sampleCount += 1;
          state.lastIncreaseAt = timestamp;
        }
        state.lastAt = timestamp;
        state.lastBytes = received;
      }

      const isComplete = normalizedStatus === 'completed' || normalizedStatus === 'downloaded' || received >= total && total > 0;
      const isPaused = normalizedStatus === 'paused';
      const stalled = !isPaused && !isComplete && timestamp - state.lastIncreaseAt >= stallMs;
      const warmed = timestamp - state.startedAt >= warmupMs && state.sampleCount >= 2;
      const speed = !isPaused && !isComplete && !stalled && warmed && state.smoothedSpeed > 0
        ? Math.round(state.smoothedSpeed)
        : null;
      const etaSeconds = speed && total > received && !isComplete
        ? Math.max(0, Math.ceil((total - received) / speed))
        : null;

      return {
        speedBytesPerSecond: speed,
        downloadSpeedBytesPerSecond: speed,
        etaSeconds,
        transferState: stalled ? 'stalled' : warmed ? 'measuring' : 'warming-up',
      };
    },
  };
}

module.exports = { createTransferEstimator };
