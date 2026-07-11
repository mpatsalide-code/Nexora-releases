import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const TIME_UPDATE_INTERVAL_MS = 1500;
const TIME_UPDATE_MIN_DELTA_SECONDS = 1.25;

export function usePlayerControls(videoRef) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const timeFrameRef = useRef(0);
  const forceTimeUpdateRef = useRef(false);
  const lastTimeCommitRef = useRef(0);
  const lastCurrentTimeRef = useRef(0);
  const mutedRef = useRef(false);
  const volumeRef = useRef(0.9);
  const playingRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;

    const commitCurrentTime = (force = false) => {
      const now = Date.now();
      if (!force && now - lastTimeCommitRef.current < TIME_UPDATE_INTERVAL_MS) return;

      const nextTime = video.currentTime || 0;
      if (!force && Math.abs(nextTime - lastCurrentTimeRef.current) < TIME_UPDATE_MIN_DELTA_SECONDS) return;

      lastTimeCommitRef.current = now;
      lastCurrentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
    };

    const scheduleCurrentTime = (force = false) => {
      forceTimeUpdateRef.current = forceTimeUpdateRef.current || force;
      if (timeFrameRef.current) return;

      timeFrameRef.current = window.requestAnimationFrame(() => {
        timeFrameRef.current = 0;
        const shouldForce = forceTimeUpdateRef.current;
        forceTimeUpdateRef.current = false;
        commitCurrentTime(shouldForce);
      });
    };

    const onPlay = () => {
      playingRef.current = true;
      setIsPlaying((current) => (current ? current : true));
    };
    const onPause = () => {
      playingRef.current = false;
      setIsPlaying((current) => (current ? false : current));
      scheduleCurrentTime(true);
    };
    const onTimeUpdate = () => scheduleCurrentTime(false);
    const onSeeking = () => scheduleCurrentTime(true);
    const onDurationChange = () => {
      const nextDuration = Number.isFinite(video.duration) ? video.duration : 0;
      setDuration((current) => (Math.abs(current - nextDuration) > 0.5 ? nextDuration : current));
      scheduleCurrentTime(true);
    };
    const onVolumeChange = () => {
      mutedRef.current = video.muted;
      volumeRef.current = video.volume;
      setMuted((current) => (current === video.muted ? current : video.muted));
      setVolume((current) => (Math.abs(current - video.volume) > 0.005 ? video.volume : current));
    };

    playingRef.current = !video.paused;
    setIsPlaying(!video.paused);
    onDurationChange();
    onVolumeChange();
    commitCurrentTime(true);

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('seeking', onSeeking);
    video.addEventListener('seeked', onSeeking);
    video.addEventListener('loadedmetadata', onDurationChange);
    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('volumechange', onVolumeChange);

    return () => {
      window.cancelAnimationFrame(timeFrameRef.current);
      timeFrameRef.current = 0;
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('seeked', onSeeking);
      video.removeEventListener('loadedmetadata', onDurationChange);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('volumechange', onVolumeChange);
    };
  }, [videoRef]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      playingRef.current = true;
      setIsPlaying(true);
      video.play().catch((error) => {
        playingRef.current = false;
        setIsPlaying(false);
        console.error(error);
      });
    } else {
      playingRef.current = false;
      setIsPlaying(false);
      video.pause();
    }
  }, [videoRef]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    video.muted = nextMuted;
    setMuted(nextMuted);
  }, [videoRef]);

  const setVideoVolume = useCallback((nextVolume) => {
    const video = videoRef.current;
    if (!video) return;
    const safeVolume = Math.min(1, Math.max(0, Number(nextVolume) || 0));
    const nextMuted = safeVolume === 0;
    volumeRef.current = safeVolume;
    mutedRef.current = nextMuted;
    video.volume = safeVolume;
    video.muted = nextMuted;
    setVolume(safeVolume);
    setMuted(nextMuted);
  }, [videoRef]);

  const seek = useCallback((nextTime) => {
    const video = videoRef.current;
    if (!video) return;
    const numericTime = Number(nextTime);
    if (!Number.isFinite(numericTime)) return;
    video.currentTime = numericTime;
    lastCurrentTimeRef.current = numericTime;
    setCurrentTime(numericTime);
  }, [videoRef]);

  return useMemo(() => ({
    isPlaying,
    muted,
    volume,
    currentTime,
    duration,
    togglePlay,
    toggleMute,
    setVideoVolume,
    seek,
  }), [currentTime, duration, isPlaying, muted, seek, setVideoVolume, toggleMute, togglePlay, volume]);
}
