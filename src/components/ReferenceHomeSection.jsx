import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, Check, ChevronLeft, ChevronRight, Download, Play, X } from 'lucide-react';
import DashboardTopBar from './DashboardTopBar.jsx';
import { shouldResumeContinueWatching } from '../services/continueWatchingService.js';

const HOME_LIMITS = Object.freeze({ continue: 8, live: 8, movies: 12, seriesScan: 24, episodes: 8 });

function firstValue(...values) {
  return values.flat().find((value) => typeof value === 'string' && value.trim()) || '';
}

function artwork(item) {
  return firstValue(
    item?.customCoverUrl,
    item?.coverUrl,
    item?.posterUrl,
    item?.imageUrl,
    item?.thumbnailUrl,
    item?.logoUrl,
    item?.metadata?.providerApiArtworkUrl,
    item?.metadata?.epgIconUrl,
  );
}

function backdrop(item) {
  return firstValue(
    item?.backdropUrl,
    item?.backgroundUrl,
    item?.fanartUrl,
    item?.backdrop,
    item?.metadata?.backdropUrl,
    item?.metadata?.backdrop,
    item?.metadata?.backdrop_path,
    item?.sourceItem?.backdropUrl,
    item?.sourceItem?.backdrop,
    artwork(item),
  );
}

function title(item) {
  return item?.seriesTitle || item?.displayTitle || item?.cleanTitle || item?.title || item?.name || 'Untitled';
}

function year(item) {
  const value = item?.year || item?.metadata?.year || item?.releaseDate || item?.metadata?.releaseDate || '';
  return String(value).match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
}

function rating(item) {
  const value = item?.rating || item?.metadata?.rating || item?.metadata?.voteAverage || '';
  const numeric = Number.parseFloat(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric.toFixed(1).replace(/\.0$/, '') : '';
}

function subtitle(item, { includeType = true } = {}) {
  const rawGenre = item?.genre || item?.category || item?.metadata?.genre || item?.metadata?.displayCategory || '';
  const mediaType = item?.type === 'series' ? 'TV Series' : item?.type === 'live' ? 'Live now' : item?.type === 'movie' ? 'Movie' : '';
  const genre = String(rawGenre).toLowerCase() === `${item?.type}s` || String(rawGenre).toLowerCase() === item?.type ? '' : rawGenre;
  return [genre, year(item), includeType ? mediaType : ''].filter(Boolean).join(' • ');
}

function heroTitle(item) {
  const value = title(item)
    .replace(/^\s*\([^)]*\)\s*[|:-]?\s*/i, '')
    .replace(/^\s*(?:4k[-+]?a\+?|4k[-+]?amz|a\+|uhd|fhd|hd|apple\+?|amz|amazon|netflix|disney\+?)\s*[-:|]\s*/i, '')
    .trim();
  return value.length > 54 ? `${value.slice(0, 51).trim()}…` : value;
}

function heroCandidates(movies, series, continueItems, live) {
  const continueKeys = new Set(continueItems.map(contentIdentity));
  const seen = new Set();
  return [...movies, ...series, ...continueItems, ...live]
    .filter((item) => {
      if (!item || !title(item).trim() || !artwork(item) || !backdrop(item) || isPlaceholderLive(item)) return false;
      const key = contentIdentity(item) || itemIdentity(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item) => ({ item, isContinue: continueKeys.has(contentIdentity(item)), score: (backdrop(item) !== artwork(item) ? 8 : 0) + (description(item) ? 3 : 0) + (rating(item) ? Number(rating(item)) : 0) + (item.type === 'movie' ? 3 : 0) }))
    .sort((a, b) => (b.score - a.score) || Number(a.isContinue) - Number(b.isContinue))
    .map(({ item }) => item)
    .slice(0, 8);
}

function description(item) {
  return item?.description || item?.plot || item?.metadata?.plot || item?.metadata?.description || '';
}

function openItem(item, { onPlay, onSelectMovie, onSelectSeries }) {
  if (!item) return;
  if (item.type === 'series') {
    if (shouldResumeContinueWatching(item)) onPlay?.(item);
    else onSelectSeries?.(item);
  }
  else if (item.type === 'movie') onSelectMovie?.(item);
  else onPlay?.(item);
}

function progressPercent(item) {
  const elapsed = Number(item?.progressSeconds);
  const duration = Number(item?.durationSeconds);
  if (!Number.isFinite(elapsed) || !Number.isFinite(duration) || elapsed <= 0 || duration <= 0) return null;
  return Math.min(100, Math.max(2, (elapsed / duration) * 100));
}

const LandscapeCard = memo(function LandscapeCard({
  item,
  onOpen,
  onRemove,
  showProgress = false,
  detail = '',
}) {
  const image = artwork(item);
  const percent = showProgress ? progressPercent(item) : null;
  return (
    <button type="button" className="reference-landscape-card" onClick={() => onOpen(item)} aria-label={`Open ${title(item)}`}>
      <span className="reference-card-art" style={image ? { backgroundImage: `url("${image}")` } : undefined}>
        <span className="reference-card-play"><Play size={15} fill="currentColor" /></span>
        {onRemove ? (
          <span
            className="reference-card-remove"
            role="button"
            tabIndex={0}
            aria-label={`Remove ${title(item)} from Continue Watching`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onRemove(item.historyKey || item.id);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              event.stopPropagation();
              onRemove(item.historyKey || item.id);
            }}
          >
            <X size={14} />
          </span>
        ) : null}
      </span>
      {percent !== null ? <span className="reference-card-progress"><i style={{ width: `${percent}%` }} /></span> : null}
      <strong>{title(item)}</strong>
      <small>{detail || subtitle(item)}</small>
    </button>
  );
});

function liveProgram(item) {
  return firstValue(
    item?.currentProgram,
    item?.nowPlaying,
    item?.program,
    item?.metadata?.currentProgram,
    item?.metadata?.nowPlaying,
    item?.metadata?.program,
    item?.metadata?.epgNow,
  );
}

function liveProgress(item) {
  const end = Number(item?.metadata?.epgNowEndsAt);
  const programmes = item?.metadata?.epgProgrammes;
  const current = Array.isArray(programmes)
    ? programmes.find((entry) => Number(entry?.start) <= Date.now() && Date.now() < Number(entry?.stop))
    : null;
  const start = Number(current?.start);
  const stop = Number(current?.stop || end);
  if (!Number.isFinite(start) || !Number.isFinite(stop) || stop <= start) return null;
  return Math.min(100, Math.max(2, ((Date.now() - start) / (stop - start)) * 100));
}

const LiveCard = memo(function LiveCard({ item, onOpen }) {
  const image = artwork(item);
  const programme = liveProgram(item);
  const percent = liveProgress(item);
  return (
    <button type="button" className="reference-live-card" onClick={() => onOpen(item)} aria-label={`Play ${title(item)}`}>
      <span className="reference-live-logo" style={image ? { backgroundImage: `url("${image}")` } : undefined}>
        {!image ? <Play size={20} fill="currentColor" /> : null}
      </span>
      <span className="reference-live-copy">
        <strong>{programme || title(item)}</strong>
        <small>{programme ? title(item) : subtitle(item)}</small>
        {percent !== null ? <span className="reference-live-progress"><i style={{ width: `${percent}%` }} /></span> : null}
      </span>
    </button>
  );
});

const PosterCard = memo(function PosterCard({ item, onOpen }) {
  const image = artwork(item);
  const itemRating = rating(item);
  return (
    <button type="button" className="reference-poster-card" onClick={() => onOpen(item)} aria-label={`Open ${title(item)}`}>
      <span className="reference-poster-art" style={image ? { backgroundImage: `url("${image}")` } : undefined}>
        {itemRating ? <small>★ {itemRating}</small> : null}
      </span>
      <strong>{title(item)}</strong>
    </button>
  );
});

function Row({ title: rowTitle, children, onViewAll, emptyMessage = '', variant = '' }) {
  return (
    <section className={`reference-home-row${variant ? ` is-${variant}` : ''}`}>
      <header>
        <h2>{rowTitle}</h2>
        {onViewAll ? <button type="button" onClick={onViewAll}>View All</button> : null}
      </header>
      {emptyMessage ? (
        <div className="reference-home-empty"><Play size={18} /><span>{emptyMessage}</span></div>
      ) : (
        <div className="reference-home-row-content">
          {children}
          <span className="reference-row-next" aria-hidden="true"><ChevronRight size={20} /></span>
        </div>
      )}
    </section>
  );
}

function selectHero(movies, series, continueItems, live) {
  let best = null;
  let bestScore = -1;
  const consider = (item, typeBoost = 0) => {
    if (!item || !artwork(item)) return;
    const hasDedicatedBackdrop = backdrop(item) !== artwork(item);
    const score = typeBoost
      + (hasDedicatedBackdrop ? 8 : 0)
      + (description(item) ? 3 : 0)
      + (rating(item) ? 2 : 0)
      + (title(item).length <= 54 ? 1 : 0);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  };
  continueItems.slice(0, 8).forEach((item) => consider(item, 5));
  movies.slice(0, 80).forEach((item) => consider(item, 6));
  series.slice(0, 60).forEach((item) => consider(item, 6));
  if (!best) live.slice(0, 12).forEach((item) => consider(item));
  return best;
}

function latestEpisodes(series) {
  const result = [];
  for (const show of series.slice(0, HOME_LIMITS.seriesScan)) {
    const episodes = Array.isArray(show?.episodes) ? show.episodes : [];
    const episode = episodes.at(-1);
    if (!episode) continue;
    result.push({ show, episode });
    if (result.length >= HOME_LIMITS.episodes) break;
  }
  return result;
}

function itemIdentity(item) {
  return String(item?.id || item?.streamId || item?.metadata?.xtreamId || title(item)).trim().toLowerCase();
}

function contentIdentity(item) {
  return title(item)
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\b(?:s\d{1,2}e\d{1,2}|\d{4})\b/gi, ' ')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
}

function isPlaceholderLive(item) {
  const value = `${title(item)} ${liveProgram(item)}`.toLowerCase();
  return value.includes('no event streaming')
    || value.includes('8k exclusive')
    || value.includes('fanatiz ppv')
    || value.includes('test channel')
    || value.includes('placeholder');
}

function rankedLiveItems(live) {
  const seen = new Set();
  const useful = live.filter((item) => !isPlaceholderLive(item));
  return [...useful]
    .sort((a, b) => {
      const score = (item) => Number(item?.metadata?.viewers || item?.metadata?.viewerCount || item?.metadata?.priority || 0);
      return score(b) - score(a);
    })
    .filter((item) => {
      const key = contentIdentity(item) || itemIdentity(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, HOME_LIMITS.live);
}

function ReferenceHomeSection({
  user,
  profileAvatar,
  movies,
  series,
  live,
  continueItems,
  favorites = [],
  downloads = [],
  onPlay,
  onSelectMovie,
  onSelectSeries,
  onSearch,
  onOpenAccount,
  onOpenPremium,
  onToggleFavorite,
  onDownload,
  onRemoveContinue,
  isFavorite,
  onViewSection,
}) {
  const handlers = useMemo(() => ({ onPlay, onSelectMovie, onSelectSeries }), [onPlay, onSelectMovie, onSelectSeries]);
  const heroItems = useMemo(() => heroCandidates(movies, series, continueItems, live), [continueItems, live, movies, series]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  useEffect(() => setHeroIndex(0), [heroItems]);
  useEffect(() => {
    if (heroPaused || heroItems.length < 2) return undefined;
    const timer = window.setInterval(() => setHeroIndex((current) => (current + 1) % heroItems.length), 8000);
    return () => window.clearInterval(timer);
  }, [heroItems.length, heroPaused]);
  const hero = heroItems[heroIndex] || selectHero(movies, series, continueItems, live);
  const heroRailItems = useMemo(() => heroItems.length
    ? [0, 1, 2].map((offset) => ({ item: heroItems[(heroIndex + offset) % heroItems.length], index: (heroIndex + offset) % heroItems.length }))
    : [], [heroIndex, heroItems]);
  const heroArt = backdrop(hero);
  const heroIsFavorite = hero ? isFavorite?.(hero) : false;
  const continueCards = useMemo(() => continueItems.slice(0, HOME_LIMITS.continue), [continueItems]);
  const liveCards = useMemo(() => rankedLiveItems(live), [live]);
  const movieCards = useMemo(() => {
    const seen = new Set();
    return movies.filter((item) => {
      const key = contentIdentity(item) || itemIdentity(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, HOME_LIMITS.movies);
  }, [movies]);
  const episodeCards = useMemo(() => latestEpisodes(series), [series]);
  const seriesCards = useMemo(() => {
    const seen = new Set();
    return series.filter((item) => {
      const key = contentIdentity(item) || itemIdentity(item);
      if (!key || seen.has(key) || !artwork(item)) return false;
      seen.add(key);
      return true;
    }).slice(0, HOME_LIMITS.movies);
  }, [series]);
  const watchlistCards = useMemo(() => favorites.slice(0, HOME_LIMITS.movies), [favorites]);
  const downloadedCards = useMemo(() => downloads.filter((item) => ['downloaded', 'completed'].includes(item.status)).slice(0, HOME_LIMITS.movies), [downloads]);
  const recommendedCards = useMemo(() => {
    // Keep this row meaningfully different from Recently Added and Watchlist.
    // Prefer series when available, then movies, while excluding anything the
    // user is already watching, favorited, or has just seen in the movie row.
    const excluded = new Set([
      ...continueItems.map(contentIdentity),
      ...favorites.map(contentIdentity),
      ...movieCards.map(contentIdentity),
      ...seriesCards.map(contentIdentity),
    ]);
    const candidates = [...series, ...movies];
    const seen = new Set();
    return candidates.filter((item) => {
      const key = contentIdentity(item) || itemIdentity(item);
      if (!key || excluded.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, HOME_LIMITS.movies);
  }, [continueItems, favorites, movieCards, movies, series, seriesCards]);
  const open = useCallback((item) => openItem(item, handlers), [handlers]);
  const view = useCallback((section) => () => onViewSection?.(section), [onViewSection]);

  return (
    <section className="reference-home">
      <DashboardTopBar user={user} profileAvatar={profileAvatar} onSearch={onSearch} onOpenAccount={onOpenAccount} onOpenPremium={onOpenPremium} />

      <section className={`reference-hero${heroArt ? ' has-artwork' : ''}`} style={heroArt ? { backgroundImage: `url("${heroArt}")` } : undefined}>
        <div className="reference-hero-shade" />
        <div className="reference-hero-copy">
          <span>{hero?.mediaType === 'episode' ? 'Continue Watching' : 'Featured'}</span>
          <h1 dir="auto">{hero ? heroTitle(hero) : 'Your entertainment, beautifully organized'}</h1>
          <p>{hero ? [subtitle(hero), rating(hero) ? `★ ${rating(hero)}` : ''].filter(Boolean).join(' • ') : 'Add a playlist to bring live TV, movies and series into your Nexora library.'}</p>
          <small dir="auto">{description(hero) || (hero ? '' : 'Your movies, series and live channels will appear here.')}</small>
          <div>
            <button type="button" className="reference-watch" onClick={() => open(hero)} disabled={!hero}><Play size={17} fill="currentColor" /> Watch Now</button>
            {hero ? (
              <button type="button" className={`reference-list${heroIsFavorite ? ' is-active' : ''}`} onClick={() => onToggleFavorite?.(hero)} aria-pressed={heroIsFavorite}>
                {heroIsFavorite ? <Check size={18} /> : <Bookmark size={18} />} Watchlist
              </button>
            ) : null}
            {hero && hero.type !== 'live' && onDownload ? <button type="button" className="reference-list reference-download" onClick={() => onDownload(hero)}><Download size={18} /> Download</button> : null}
          </div>
        </div>
        {heroItems.length > 1 ? (
          <div className="reference-hero-controls" onMouseEnter={() => setHeroPaused(true)} onMouseLeave={() => setHeroPaused(false)}>
            <button type="button" onClick={() => setHeroIndex((heroIndex - 1 + heroItems.length) % heroItems.length)} aria-label="Previous featured item"><ChevronLeft size={16} /></button>
            {heroItems.map((item, index) => <button key={itemIdentity(item)} type="button" className={index === heroIndex ? 'is-active' : ''} onClick={() => setHeroIndex(index)} aria-label={`Show featured item ${index + 1}`} />)}
            <button type="button" onClick={() => setHeroIndex((heroIndex + 1) % heroItems.length)} aria-label="Next featured item"><ChevronRight size={16} /></button>
          </div>
        ) : null}
        <aside className="reference-hero-rail" aria-label="Featured picks">
          {heroRailItems.map(({ item, index }, railIndex) => <button key={`rail:${itemIdentity(item)}:${railIndex}`} type="button" className={index === heroIndex ? 'is-active' : ''} onClick={() => setHeroIndex(index)}><span style={{ backgroundImage: `url("${artwork(item)}")` }} /><strong>{heroTitle(item)}</strong><small>{rating(item) ? `★ ${rating(item)}` : subtitle(item)}</small></button>)}
        </aside>
      </section>

      <Row title="Continue Watching" variant="continue" emptyMessage={continueCards.length ? '' : 'Start watching a movie or episode and it will appear here.'}>
        {continueCards.map((item) => (
          <LandscapeCard
            key={item.historyKey || item.id}
            item={item}
            showProgress
            onOpen={open}
            onRemove={onRemoveContinue}
          />
        ))}
      </Row>

      {liveCards.length ? (
        <Row title="Trending Live TV" variant="live" onViewAll={view('live')}>
          {liveCards.map((item) => <LiveCard key={item.id} item={item} onOpen={open} />)}
        </Row>
      ) : null}

      {movieCards.length ? (
        <Row title="New Movies" variant="posters" onViewAll={view('movie')}>
          {movieCards.map((item) => <PosterCard key={item.id} item={item} onOpen={open} />)}
        </Row>
      ) : null}

      {seriesCards.length ? (
        <Row title="Series Worth Watching" variant="posters" onViewAll={view('series')}>
          {seriesCards.map((item) => <PosterCard key={`series:${itemIdentity(item)}`} item={item} onOpen={open} />)}
        </Row>
      ) : episodeCards.length ? (
        <Row title="Series Worth Watching" variant="episodes" onViewAll={view('series')}>
          {episodeCards.map(({ show, episode }) => <LandscapeCard key={`${show.id}:${episode.id}`} item={{ ...episode, seriesTitle: show.title, coverUrl: episode.coverUrl || artwork(show), type: 'series' }} detail={`S${episode.seasonNumber || 1} E${episode.episodeNumber || 1}${episode.episodeTitle ? ` • ${episode.episodeTitle}` : ''}`} onOpen={() => onSelectSeries?.(show)} />)}
        </Row>
      ) : null}

      {watchlistCards.length ? <Row title="Watchlist" variant="posters" onViewAll={view('favorites')}>
        {watchlistCards.map((item) => <PosterCard key={`watchlist:${item.id}`} item={item} onOpen={open} />)}
      </Row> : null}
      {recommendedCards.length ? <Row title="Top Picks" variant="posters" onViewAll={view('movie')}>
        {recommendedCards.map((item) => <PosterCard key={`recommended:${item.id}`} item={item} onOpen={open} />)}
      </Row> : null}
      {downloadedCards.length ? <Row title="Recently Downloaded" variant="posters" onViewAll={view('downloads')}>
        {downloadedCards.map((item) => <PosterCard key={`download:${item.id}`} item={item} onOpen={open} />)}
      </Row> : null}
    </section>
  );
}

export default memo(ReferenceHomeSection);
