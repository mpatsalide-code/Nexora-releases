export function getSeriesHydrationTarget(media = {}) {
  const source = media.sourceSeries || media.sourceItem || media;
  const sourceMetadata = source?.metadata || {};
  const mediaMetadata = media.metadata || {};
  const historyKeyMatch = String(media.historyKey || '').match(/^series:xtream-(.+)-episode-/);
  const parentIdMatch = String(media.parentSeriesId || media.seriesId || '').match(/^provider-.+-(\w+)$/);
  const providerSeriesId = String(
    sourceMetadata.providerSeriesId || sourceMetadata.xtreamSeriesId ||
    mediaMetadata.providerSeriesId || mediaMetadata.xtreamSeriesId || historyKeyMatch?.[1] || parentIdMatch?.[1] || '',
  ).trim();
  const xtream = sourceMetadata.xtream || mediaMetadata.xtream;
  if (import.meta?.env?.DEV) {
    console.info('SERIES_NAVIGATION_CONTEXT', {
      hasSourceSeries: Boolean(media.sourceSeries),
      hasXtream: Boolean(xtream),
      hasProviderSeriesId: Boolean(providerSeriesId),
      hasHistoryKey: Boolean(media.historyKey),
    });
  }
  if (!providerSeriesId || !xtream) return null;
  const seriesId = media.seriesId || media.parentSeriesId || `xtream-series-${providerSeriesId}`;
  return {
    ...source,
    ...media,
    id: seriesId,
    seriesId,
    title: media.seriesTitle || source?.seriesTitle || source?.title || media.title,
    seriesTitle: media.seriesTitle || source?.seriesTitle || source?.title || media.title,
    metadata: {
      ...sourceMetadata,
      ...mediaMetadata,
      xtream,
      xtreamType: 'series',
      xtreamId: providerSeriesId,
      providerSeriesId,
      xtreamSeriesId: providerSeriesId,
    },
  };
}

export function episodesRepresentSameItem(left, right) {
  if (!left || !right) return false;
  if (left.id && right.id && left.id === right.id) return true;
  const leftProviderId = left.providerEpisodeId || left.metadata?.providerEpisodeId || left.metadata?.xtreamEpisodeId;
  const rightProviderId = right.providerEpisodeId || right.metadata?.providerEpisodeId || right.metadata?.xtreamEpisodeId;
  if (leftProviderId && rightProviderId && String(leftProviderId) === String(rightProviderId)) return true;
  const leftSeason = Number(left.seasonNumber);
  const rightSeason = Number(right.seasonNumber);
  const leftEpisode = Number(left.episodeNumber);
  const rightEpisode = Number(right.episodeNumber);
  return Number.isInteger(leftSeason) && Number.isInteger(rightSeason)
    && Number.isInteger(leftEpisode) && Number.isInteger(rightEpisode)
    && leftSeason === rightSeason && leftEpisode === rightEpisode;
}

export function mergeSeriesEpisodes(primary = [], secondary = []) {
  const merged = [];
  for (const episode of [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(secondary) ? secondary : [])]) {
    if (!episode || merged.some((existing) => episodesRepresentSameItem(existing, episode))) continue;
    merged.push(episode);
  }
  return merged;
}
