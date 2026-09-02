export function createPlaybackGenerationGuard() {
  let generation = 0;
  return {
    next() { generation += 1; return generation; },
    current() { return generation; },
    isCurrent(value) { return value === generation; },
  };
}
