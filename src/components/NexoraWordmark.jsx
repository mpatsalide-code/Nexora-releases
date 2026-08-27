const WORDMARK_SRC = './assets/logos/nexora-wordmark-transparent.png';

export default function NexoraWordmark({
  surface = 'dark',
  className = '',
  alt = 'Nexora',
  ariaHidden = false,
}) {
  const darkSurface = surface !== 'light';
  const classes = [
    'nexora-wordmark',
    darkSurface ? 'nexora-wordmark--dark' : 'nexora-wordmark--light',
    className,
  ].filter(Boolean).join(' ');

  return (
    <span
      className={classes}
      role={ariaHidden ? undefined : 'img'}
      aria-label={ariaHidden ? undefined : alt}
      aria-hidden={ariaHidden || undefined}
    >
      <img
        className="nexora-wordmark-layer nexora-wordmark-base"
        src={WORDMARK_SRC}
        alt=""
        aria-hidden="true"
      />
      {darkSurface ? (
        <img
          className="nexora-wordmark-layer nexora-wordmark-blue-x"
          src={WORDMARK_SRC}
          alt=""
          aria-hidden="true"
        />
      ) : null}
    </span>
  );
}
