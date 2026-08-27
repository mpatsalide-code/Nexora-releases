import { useEffect, useRef, useState } from 'react';

const INTRO_VIDEO_SRC = './assets/splash/nexora-intro-final.mp4';
const FADE_DURATION_MS = 280;

export default function IntroVideo({ onFinished }) {
  const videoRef = useRef(null);
  const finishRef = useRef(onFinished);
  const finishTimerRef = useRef(null);
  const [fading, setFading] = useState(false);
  finishRef.current = onFinished;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setFading(true);
      finishTimerRef.current = window.setTimeout(() => {
        finishRef.current?.();
      }, FADE_DURATION_MS);
    };

    const handlePlaybackError = () => finish();
    video.addEventListener('ended', finish);
    video.addEventListener('error', handlePlaybackError);

    const playAttempt = video.play();
    playAttempt?.catch(() => {
      // Electron normally permits local autoplay. If the host applies an
      // autoplay policy, keep the intro progressing silently instead of
      // blocking startup on an audio permission decision.
      video.muted = true;
      video.play().catch(finish);
    });

    return () => {
      video.removeEventListener('ended', finish);
      video.removeEventListener('error', handlePlaybackError);
      if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
    };
  }, []);

  return (
    <video
      ref={videoRef}
      className={`intro-video${fading ? ' intro-video-fading' : ''}`}
      src={INTRO_VIDEO_SRC}
      autoPlay
      playsInline
      preload="auto"
      aria-label="Nexora introduction"
    />
  );
}
