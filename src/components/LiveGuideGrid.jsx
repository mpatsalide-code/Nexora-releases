import { ChevronLeft, ChevronRight, Locate } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { fetchXtreamEpg } from '../services/xtreamService.js';
import { getEpgSchedule, formatEpgTimeRange, getStartingSoon, searchEpgProgrammes, getAvailableEpgDays } from '../services/epgService.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';

const PIXELS_PER_MINUTE = 4;
const DAY_WIDTH_PX = 24 * 60 * PIXELS_PER_MINUTE;
const GUIDE_ROW_HEIGHT = 56;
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
  const [expandedDescription, setExpandedDescription] = useState('');
  const [programmeQuery, setProgrammeQuery] = useState('');
  const [focusedProgrammeKey, setFocusedProgrammeKey] = useState('');
  const guideScrollRef = useRef(null);
  const timelineScrollRef = useRef(null);
  const fetchedIdsRef = useRef(new Set());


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

  const hourMarks = useMemo(() => Array.from({ length: 24 }, (_, hour) => hour), []);
  const featured = items[0];
  const featuredSchedule = featured ? getEpgSchedule(featured.metadata?.epgProgrammes || xtreamProgrammes[featured.id] || []) : null;
  const allProgrammes = useMemo(() => items.flatMap((item) => (item.metadata?.epgProgrammes || xtreamProgrammes[item.id] || []).map((programme) => ({ ...programme, channel: item.title, channelItem: item }))), [items, xtreamProgrammes]);
  const availableDays = useMemo(() => getAvailableEpgDays(allProgrammes), [allProgrammes]);
  const safeDayOffset = Math.min(dayOffset, Math.max(0, availableDays.length - 1));
  const dayOrigin = availableDays[safeDayOffset]?.start || startOfDay(Date.now());
  const dayEnd = dayOrigin + 24 * 60 * 60 * 1000;
  const nowLinePosition = safeDayOffset === 0 && dayOrigin <= Date.now() && Date.now() < dayEnd ? (Date.now() - dayOrigin) / 60000 * PIXELS_PER_MINUTE : -1;
  const startingSoon = getStartingSoon(allProgrammes).slice(0, 8);
  const programmeResults = searchEpgProgrammes(allProgrammes, programmeQuery);

  const scrollToNow = useCallback((behavior = 'smooth') => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const nowOffsetMinutes = (Date.now() - dayOrigin) / 60000;
    const target = Math.max(0, nowOffsetMinutes * PIXELS_PER_MINUTE - 160);
    el.scrollTo({ left: target, behavior });
  }, [dayOrigin]);

  useEffect(() => {
    scrollToNow('auto');
  }, [safeDayOffset, scrollToNow]);

  useEffect(() => {
    if (dayOffset !== safeDayOffset) setDayOffset(safeDayOffset);
  }, [dayOffset, safeDayOffset]);

  const focusProgramme = useCallback((programme) => {
    const start = Number.isFinite(programme?.start) ? programme.start : Date.parse(programme?.start || '');
    const targetDay = availableDays.findIndex((day) => day.start === startOfDay(start));
    if (targetDay >= 0) setDayOffset(targetDay);
    const channelIndex = items.findIndex((item) => item.id === programme?.channelItem?.id);
    if (channelIndex >= 0) {
      window.requestAnimationFrame(() => guideScrollRef.current?.scrollTo({ top: channelIndex * GUIDE_ROW_HEIGHT, behavior: 'smooth' }));
    }
    const key = `${programme?.channelItem?.id || programme?.channel}-${start}`;
    setFocusedProgrammeKey(key);
    window.requestAnimationFrame(() => [...document.querySelectorAll('[data-programme-key]')].find((node) => node.dataset.programmeKey === key)?.focus());
  }, [availableDays, items]);

  const handleProgrammeResult = useCallback((programme) => {
    const now = Date.now();
    if (Number.isFinite(programme.start) && programme.start <= now && (!Number.isFinite(programme.stop) || now < programme.stop)) {
      onPlay(programme.channelItem);
      return;
    }
    // Future results navigate to the existing Guide; past results are metadata-only.
    if (Number.isFinite(programme.start) && programme.start > now) focusProgramme(programme);
  }, [focusProgramme, onPlay]);

  return (
    <div className="live-guide-grid">
      <div className="live-guide-toolbar">
        <input className="live-guide-programme-search" type="search" value={programmeQuery} onChange={(event) => setProgrammeQuery(event.target.value)} placeholder="Search programmes" aria-label="Search programmes" />
        <div className="live-guide-day-nav">
          <button type="button" onClick={() => setDayOffset((current) => Math.max(0, current - 1))} disabled={dayOffset === 0}>
            <ChevronLeft size={16} />
          </button>
          <span>{availableDays[safeDayOffset]?.label || 'Guide'}</span>
          <button type="button" onClick={() => setDayOffset((current) => Math.min(Math.max(0, availableDays.length - 1), current + 1))} disabled={!availableDays.length || safeDayOffset >= availableDays.length - 1}>
            <ChevronRight size={16} />
          </button>
        </div>
        <button type="button" className="live-guide-now-button" onClick={() => { setDayOffset(0); scrollToNow('smooth'); }}>
          <Locate size={15} />
          Now
        </button>
      </div>
      {startingSoon.length ? <section className="live-guide-starting-soon"><h3>Starting Soon</h3>{startingSoon.map((programme) => <button type="button" key={`${programme.channel}-${programme.title}-${programme.start}`} onClick={() => { if (programme.start <= Date.now()) onPlay(programme.channelItem); }}><strong>{programme.title}</strong><small>{programme.channel} · {new Date(programme.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></button>)}</section> : null}
      {programmeQuery ? <section className="live-guide-search-results"><h3>Programmes</h3>{programmeResults.length ? programmeResults.map((programme) => <button type="button" key={`${programme.channel}-${programme.title}-${programme.start}`} onClick={() => handleProgrammeResult(programme)} aria-label={`${programme.title} on ${programme.channel || 'Live'}`}><strong>{programme.title}</strong><small>{programme.channel || 'Live'} · {Number.isFinite(programme.start) ? new Date(programme.start).toLocaleString() : ''}</small></button>) : <p>No programmes found</p>}</section> : null}
      {featuredSchedule?.now || featuredSchedule?.next ? (
        <section className="live-guide-summary" aria-label="Programme summary">
          <h3>{featured?.title}</h3>
          {featuredSchedule.now ? <article><strong>Now · {featuredSchedule.now.title}</strong><small>{formatEpgTimeRange(featuredSchedule.now)}</small>{featuredSchedule.now.description ? <><p className={expandedDescription === featuredSchedule.now.title ? '' : 'is-truncated'}>{featuredSchedule.now.description}</p><button type="button" onClick={() => setExpandedDescription((current) => current === featuredSchedule.now.title ? '' : featuredSchedule.now.title)}>{expandedDescription === featuredSchedule.now.title ? 'Less' : 'More'}</button></> : null}</article> : null}
          {featuredSchedule.next ? <article><strong>Next · {featuredSchedule.next.title}</strong><small>{formatEpgTimeRange(featuredSchedule.next)}</small></article> : null}
          {featuredSchedule.later.slice(0, 3).map((programme) => <article key={`${programme.title}-${programme.start}`}><strong>Later · {programme.title}</strong><small>{formatEpgTimeRange(programme)}</small></article>)}
        </section>
      ) : null}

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
                      data-programme-key={`${item.id}-${block.start}`}
                      autoFocus={focusedProgrammeKey === `${item.id}-${block.start}`}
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
