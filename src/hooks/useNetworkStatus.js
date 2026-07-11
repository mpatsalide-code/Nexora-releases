import { useEffect, useState } from 'react';
import { getIsOnline, subscribeNetworkStatus } from '../services/networkStatus.js';

export function useNetworkStatus() {
  const [online, setOnlineState] = useState(() => getIsOnline());

  useEffect(() => subscribeNetworkStatus(setOnlineState), []);

  return online;
}
