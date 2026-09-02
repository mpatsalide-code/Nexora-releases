export function isPipSupported({ video, airplayActive = false } = {}) {
  return Boolean(video && !airplayActive && typeof video.requestPictureInPicture === 'function' && typeof document !== 'undefined' && typeof document.exitPictureInPicture === 'function');
}

export function nextPipAction(active) { return active ? 'exit' : 'enter'; }

export function createPipRequestGate() {
  let pending = null;
  return (operation) => {
    if (pending) return pending;
    pending = Promise.resolve().then(operation).finally(() => { pending = null; });
    return pending;
  };
}
