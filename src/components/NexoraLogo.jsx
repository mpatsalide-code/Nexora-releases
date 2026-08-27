import NexoraWordmark from './NexoraWordmark.jsx';

export default function NexoraLogo({
  alt = 'Nexora',
  className = '',
  ariaHidden = false,
}) {
  return (
    <NexoraWordmark
      alt={alt}
      className={className}
      ariaHidden={ariaHidden}
    />
  );
}
