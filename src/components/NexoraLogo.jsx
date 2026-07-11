import { useEffect, useState } from 'react';
import { getFallbackNexoraLogoPath, getNexoraLogoPath } from '../services/themeService.js';

export default function NexoraLogo({
  theme,
  alt = 'Nexora',
  className = '',
  ariaHidden = false,
}) {
  const primaryLogo = getNexoraLogoPath(theme);
  const fallbackLogo = getFallbackNexoraLogoPath();
  const [src, setSrc] = useState(primaryLogo);

  useEffect(() => {
    setSrc(primaryLogo);
  }, [primaryLogo]);

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      aria-hidden={ariaHidden}
      onError={() => {
        if (src !== fallbackLogo) setSrc(fallbackLogo);
      }}
    />
  );
}
