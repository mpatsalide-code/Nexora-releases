import { useEffect, useMemo, useState } from 'react';
import { Film, Tv } from 'lucide-react';
import { deriveTmdbArtworkUrl, proxifyAssetUrl } from '../services/proxyClient.js';

export default function CatalogArtwork({ item, live = false, className = '' }) {
  const urls = [item?.customCoverUrl, live && item?.logoUrl, item?.coverUrl, item?.posterUrl, item?.logoUrl,
    item?.imageUrl, item?.thumbnailUrl, item?.metadata?.providerApiArtworkUrl, item?.metadata?.epgIconUrl]
    .filter((url) => typeof url === 'string' && url.trim()).map((url) => url.trim());
  const key = JSON.stringify(urls);
  const candidates = useMemo(() => [...new Set(JSON.parse(key).flatMap((url) => [deriveTmdbArtworkUrl(url), url]).filter(Boolean))], [key]);
  const [state, setState] = useState({ key: '', index: 0, src: '', direct: false });
  const index = state.key === key ? state.index : 0;
  const candidate = candidates[index];
  useEffect(() => {
    let cancelled = false;
    setState({ key, index, src: '', direct: false });
    if (candidate) proxifyAssetUrl(candidate).then((src) => {
      if (!cancelled) setState({ key, index, src: src || candidate, direct: !src || src === candidate });
    }).catch(() => { if (!cancelled) setState({ key, index, src: candidate, direct: true }); });
    return () => { cancelled = true; };
  }, [candidate, index, key]);
  const fail = () => setState((current) => current.key !== key ? current : !current.direct
    ? { ...current, src: candidate, direct: true }
    : { key, index: index + 1, src: '', direct: false });
  const title = item?.title || item?.name || 'Untitled';
  if (!candidate || !state.src || state.key !== key) return <span className={live ? `live-tv-art-fallback ${className}` : 'movies-artwork-fallback'} aria-label={`${title} artwork unavailable`}>
    {live ? <Tv size={22} /> : <Film size={28} />}<small>{title}</small>
  </span>;
  return <img className={className} src={state.src} alt="" loading="lazy" decoding="async" onError={fail} />;
}
