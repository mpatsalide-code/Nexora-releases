import { useEffect, useRef, useState } from 'react';

const INTRO_VIDEO_SRC = './assets/splash/nexora_intro_v2.mp4';
const FADE_DURATION_MS = 300;

export default function IntroVideo({ onFinished }) {
  const videoRef = useRef(null);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setFading(true);
      window.setTimeout(onFinished, FADE_DURATION_MS);
    };

    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    video.play().catch(finish);

    return () => {
      video.removeEventListener('ended', finish);
      video.removeEventListener('error', finish);
    };
  }, [onFinished]);

  return (
    <video
      ref={videoRef}
      className={`intro-video${fading ? ' intro-video-fading' : ''}`}
      src={INTRO_VIDEO_SRC}
      autoPlay
      playsInline
      preload="auto"
    />
  );
}
