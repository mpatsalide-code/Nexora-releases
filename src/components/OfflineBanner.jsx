import { useState } from 'react';
import { RotateCw, WifiOff } from 'lucide-react';
import { useNetworkStatus } from '../hooks/useNetworkStatus.js';
import { checkConnectivityNow } from '../services/networkStatus.js';

export default function OfflineBanner() {
  const online = useNetworkStatus();
  const [checking, setChecking] = useState(false);

  if (online) return null;

  const handleRetry = async () => {
    setChecking(true);
    await checkConnectivityNow();
    setChecking(false);
  };

  const handleReload = () => {
    window.location.reload();
  };

  return (
    <div className="offline-banner" role="alert">
      <div className="offline-banner-content">
        <WifiOff size={18} />
        <span>No internet connection. Check your Wi-Fi or network settings and try again.</span>
      </div>
      <div className="offline-banner-actions">
        <button type="button" className="offline-banner-retry" onClick={handleRetry} disabled={checking}>
          {checking ? 'Checking…' : 'Retry'}
        </button>
        <button type="button" className="offline-banner-reload" onClick={handleReload}>
          <RotateCw size={14} />
          Reload App
        </button>
      </div>
    </div>
  );
}
