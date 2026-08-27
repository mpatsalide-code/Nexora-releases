import { ChevronLeft, ChevronRight, Locate } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { fetchXtreamEpg } from '../services/xtreamService.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';

const PIXELS_PER_MINUTE = 4;
const DAY_WIDTH_PX = 24 * 60 * PIXELS_PER_MINUTE;
const GUIDE_ROW_HEIGHT = 56;
const MAX_DAYS_FORWARD = 3;
const XTREAM_FETCH_CONCURRENCY = 4;

function getArtworkUrl(item) {
  return item.logoUrl || item.coverUrl || item.posterUrl || item.metadata?.epgIconUrl || '';
}

function startOfDay(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start.getTime();
}

function getXtreamProgrammeStart(programme) {
  return programme.startTimestamp ? programme.startTimestamp * 1000 : Date.parse(programme.start || '');
}

function getXtreamProgrammeStop(programme) {
  return programme.stopTimestamp ? programme.stopTimestamp * 1000 : Date.parse(programme.stop || '');
}

// Runs async jobs with a small concurrency cap instead of firing every visible
// row's EPG request at once — a guide page can have 30+ rows, and Xtream panels
// don't dedupe per-channel EPG calls the way other requests are cached.
async function runWithConcurrencyLimit(jobs, limit) {
  let cursor = 0;
  const workers = new Array(Math.min(limit, jobs.length)).fill(null).map(async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      await job();
    }
  });
  await Promise.all(workers);
}

const ChannelArtwork = memo(function ChannelArtwork({ item }) {
  const artworkUrl = getArtworkUrl(item);
  const [imageSrc, setImageSrc] = useState(() => (isAssetUrlFailed(artworkUrl) ? '' : getCachedAssetUrl(artworkUrl)));

  useEffect(() => {
    let cancelled = false;
    if (isAssetUrlFailed(artworkUrl)) {
      setImageSrc('');
      return () => { cancelled = true; };
    }
    setImageSrc(getCachedAssetUrl(artworkUrl));
    proxifyAssetUrl(artworkUrl)
      .then((nextUrl) => { if (!cancelled) setImageSrc(nextUrl || artworkUrl || ''); })
      .catch(() => { if (!cancelled) setImageSrc(artworkUrl || ''); });
    return () => { cancelled = true; };
  }, [artworkUrl]);

  if (!imageSrc) {
    return <div className="guide-channel-logo-fallback" aria-hidden="true">{(item.title || '?').slice(0, 1)}</div>;
  }
  return (
    <img
      className="guide-channel-logo"
      src={imageSrc}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => { markAssetUrlFailed(artworkUrl); setImageSrc(''); }}
    />
  );
});

function LiveGuideGrid({ items, onPlay }) {
  const [dayOffset, setDayOffset] = useState(0);
  const [xtreamProgrammes, setXtreamProgrammes] = useState({});
  const guideScrollRef = useRef(null);
  const timelineScrollRef = useRef(null);
  const fetchedIdsRef = useRef(new Set());

  const dayOrigin = useMemo(() => startOfDay(Date.now()) + dayOffset * 24 * 60 * 60 * 1000, [dayOffset]);
  const dayEnd = dayOrigin + 24 * 60 * 60 * 1000;

  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => guideScrollRef.current,
    estimateSize: () => GUIDE_ROW_HEIGHT,
    overscan: 8,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const virtualItems = useMemo(
    () => virtualRows.map((row) => items[row.index]).filter(Boolean),
    [items, virtualRows],
  );

  useEffect(() => {
    const jobs = virtualItems
      .filter((item) => !item.metadata?.epgProgrammes && item.metadata?.xtream && !fetchedIdsRef.current.has(item.id))
      .map((item) => async () => {
        fetchedIdsRef.current.add(item.id);
        try {
          const programmes = await fetchXtreamEpg(item, 20);
          setXtreamProgrammes((current) => ({ ...current, [item.id]: programmes }));
        } catch {
          setXtreamProgrammes((current) => ({ ...current, [item.id]: [] }));
        }
      });
    if (jobs.length) runWithConcurrencyLimit(jobs, XTREAM_FETCH_CONCURRENCY);
  }, [virtualItems]);

  const scrollToNow = useCallback((behavior = 'smooth') => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const nowOffsetMinutes = (Date.now() - dayOrigin) / 60000;
    const target = Math.max(0, nowOffsetMinutes * PIXELS_PER_MINUTE - 160);
    el.scrollTo({ left: target, behavior });
  }, [dayOrigin]);

  useEffect(() => {
    scrollToNow(dayOffset === 0 ? 'auto' : 'auto');
  }, [dayOffset, scrollToNow]);

  const hourMarks = useMemo(() => Array.from({ length: 24 }, (_, hour) => hour), []);

  const nowLinePosition = dayOffset === 0 ? (Date.now() - dayOrigin) / 60000 * PIXELS_PER_MINUTE : -1;

  return (
    <div className="live-guide-grid">
      <div className="live-guide-toolbar">
        <div className="live-guide-day-nav">
          <button type="button" onClick={() => setDayOffset((current) => Math.max(0, current - 1))} disabled={dayOffset === 0}>
            <ChevronLeft size={16} />
          </button>
          <span>{dayOffset === 0 ? 'Today' : dayOffset === 1 ? 'Tomorrow' : new Date(dayOrigin).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          <button type="button" onClick={() => setDayOffset((current) => Math.min(MAX_DAYS_FORWARD, current + 1))} disabled={dayOffset >= MAX_DAYS_FORWARD}>
            <ChevronRight size={16} />
          </button>
        </div>
        <button type="button" className="live-guide-now-button" onClick={() => { setDayOffset(0); scrollToNow('smooth'); }}>
          <Locate size={15} />
          Now
        </button>
      </div>

      <div className="live-guide-body" ref={guideScrollRef}>
        <div className="live-guide-channel-column" style={{ height: rowVirtualizer.getTotalSize() + 34 }}>
          <div className="live-guide-ruler-spacer" />
          {virtualRows.map((virtualRow) => {
            const item = items[virtualRow.index];
            return item ? (
            <button
              type="button"
              key={item.id}
              className="live-guide-channel-cell"
              style={{ transform: `translateY(${virtualRow.start + 34}px)` }}
              onClick={() => onPlay(item)}
            >
              <ChannelArtwork item={item} />
              <span>{item.title}</span>
            </button>
            ) : null;
          })}
        </div>

        <div className="live-guide-timeline-scroll" ref={timelineScrollRef} style={{ height: rowVirtualizer.getTotalSize() + 34 }}>
          <div className="live-guide-ruler" style={{ width: DAY_WIDTH_PX }}>
            {hourMarks.map((hour) => (
              <div key={hour} className="live-guide-hour-mark" style={{ left: hour * 60 * PIXELS_PER_MINUTE }}>
                {new Date(dayOrigin + hour * 60 * 60 * 1000).toLocaleTimeString(undefined, { hour: 'numeric' })}
              </div>
            ))}
            {nowLinePosition >= 0 ? <div className="live-guide-now-line" style={{ left: nowLinePosition }} /> : null}
          </div>

          {virtualRows.map((virtualRow) => {
            const item = items[virtualRow.index];
            if (!item) return null;
            const programmes = item.metadata?.epgProgrammes || xtreamProgrammes[item.id];
            const rowBlocks = (programmes || [])
              .map((programme) => {
                const start = programme.start && typeof programme.start === 'number'
                  ? programme.start
                  : getXtreamProgrammeStart(programme);
                const stop = programme.stop && typeof programme.stop === 'number'
                  ? programme.stop
                  : getXtreamProgrammeStop(programme);
                return { title: programme.title, start, stop };
              })
              .filter((block) => Number.isFinite(block.start) && Number.isFinite(block.stop) && block.stop > dayOrigin && block.start < dayEnd);

            return (
              <div
                key={item.id}
                className="live-guide-timeline-row"
                style={{ width: DAY_WIDTH_PX, transform: `translateY(${virtualRow.start + 34}px)` }}
              >
                {nowLinePosition >= 0 ? <div className="live-guide-now-line" style={{ left: nowLinePosition }} /> : null}
                {rowBlocks.length ? rowBlocks.map((block) => {
                  const clampedStart = Math.max(block.start, dayOrigin);
                  const clampedStop = Math.min(block.stop, dayEnd);
                  const left = (clampedStart - dayOrigin) / 60000 * PIXELS_PER_MINUTE;
                  const width = Math.max(2, (clampedStop - clampedStart) / 60000 * PIXELS_PER_MINUTE);
                  const isLive = dayOffset === 0 && block.start <= Date.now() && Date.now() < block.stop;
                  return (
                    <button
                      type="button"
                      key={`${item.id}-${block.start}`}
                      className={`live-guide-programme-block ${isLive ? 'is-live' : ''}`}
                      style={{ left, width }}
                      title={block.title}
                      onClick={() => onPlay(item)}
                    >
                      {block.title}
                    </button>
                  );
                }) : (
                  <div className="live-guide-programme-block no-data" style={{ left: 0, width: DAY_WIDTH_PX }}>
                    No programme data
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default memo(LiveGuideGrid);
