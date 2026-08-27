export function createLatestSeekIntent() {
  let pending = null;
  let version = 0;

  return {
    set(targetTime) {
      version += 1;
      pending = { targetTime, version };
      return pending;
    },
    take() {
      const intent = pending;
      pending = null;
      return intent;
    },
    peek() {
      return pending;
    },
    clear() {
      pending = null;
    },
  };
}
