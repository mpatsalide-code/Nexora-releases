export function getDownloadStreamUrl(item = {}) {
  return String(
    item.streamUrl || item.playbackUrl || item.url ||
    item.sourceItem?.streamUrl || item.sourceItem?.playbackUrl || item.sourceItem?.url ||
    item.metadata?.streamUrl || item.metadata?.playbackUrl || item.metadata?.downloadUrl || item.metadata?.direct_source || item.metadata?.sourceUrl || item.metadata?.url || ''
  ).trim();
}

export function getDownloadSourceId(item = {}) {
  const explicit = item.sourceId || item.playlistId || item.metadata?.sourceId || item.sourceItem?.sourceId || item.sourceItem?.playlistId;
  if (explicit) return String(explicit);
  const id = String(item.id || '').trim();
  for (const marker of ['-movie-', '-series-', '-live-', '-m3u-']) {
    const index = id.indexOf(marker);
    if (id.startsWith('xtream-') && index > 8) return id.slice(8, index);
  }
  return '';
}
