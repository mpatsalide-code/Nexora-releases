export function shouldResumeContinueWatching(item = {}) {
  return item?.type === 'series' && (
    item.mediaType === 'episode' ||
    item.episodeNumber != null ||
    item.seasonNumber != null
  );
}
