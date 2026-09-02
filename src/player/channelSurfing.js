export function getOrderedLiveChannels(channels = [], currentId = '') {
  const valid = channels.filter((item) => item?.type === 'live' && item.id && item.streamUrl);
  const index = valid.findIndex((item) => item.id === currentId);
  return { channels: valid, index };
}

export function getNextLiveChannel(channels, currentId) {
  const { channels: ordered, index } = getOrderedLiveChannels(channels, currentId);
  if (!ordered.length) return null;
  return ordered[(index + 1 + ordered.length) % ordered.length];
}

export function getPreviousLiveChannel(channels, currentId) {
  const { channels: ordered, index } = getOrderedLiveChannels(channels, currentId);
  if (!ordered.length) return null;
  return ordered[(index - 1 + ordered.length) % ordered.length];
}

export function toggleLastLiveChannel(history, currentId) {
  const entries = Array.isArray(history) ? history.filter(Boolean) : [];
  return entries.find((id) => id !== currentId) || null;
}

export function updateLiveHistory(history, id) {
  if (!id) return Array.isArray(history) ? history : [];
  return [id, ...(Array.isArray(history) ? history.filter((entry) => entry !== id) : [])].slice(0, 2);
}
