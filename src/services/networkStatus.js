const PING_URL = 'https://www.gstatic.com/generate_204';
const PING_INTERVAL_MS = 20000;
const PING_TIMEOUT_MS = 5000;

let isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener(isOnline));
}

function setOnline(next) {
  if (isOnline === next) return;
  isOnline = next;
  notify();
}

async function pingCheck() {
  if (typeof fetch !== 'function') return true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  try {
    await fetch(`${PING_URL}?_=${Date.now()}`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkConnectivityNow() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setOnline(false);
    return false;
  }
  const reachable = await pingCheck();
  setOnline(reachable);
  return reachable;
}

export function getIsOnline() {
  return isOnline;
}

export function subscribeNetworkStatus(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    checkConnectivityNow();
  });
  window.addEventListener('offline', () => {
    setOnline(false);
  });
  window.setInterval(() => {
    checkConnectivityNow();
  }, PING_INTERVAL_MS);
  checkConnectivityNow();
}
