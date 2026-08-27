export async function runPlayerExitContract({
  destination = null,
  saveProgress,
  prepareUiForExit,
  destroyPlaybackAdapters,
  stopExternalResources,
  clearRuntimeState,
  exitFullscreen,
  completeExit,
}) {
  const steps = [
    saveProgress,
    prepareUiForExit,
    destroyPlaybackAdapters,
    stopExternalResources,
    clearRuntimeState,
    exitFullscreen,
  ];

  for (const step of steps) {
    if (typeof step !== 'function') continue;
    try {
      await step();
    } catch {
      // Player exit is best-effort by design. One failed adapter or platform
      // cleanup must not trap the user or prevent the remaining cleanup steps.
    }
  }

  await completeExit?.(destination);
}

export async function waitForCleanupAcknowledgement(cleanupPromise, timeoutMs = 2200) {
  let timeoutId;
  try {
    await Promise.race([
      Promise.resolve(cleanupPromise),
      new Promise((resolve) => {
        timeoutId = globalThis.setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) globalThis.clearTimeout(timeoutId);
  }
}
