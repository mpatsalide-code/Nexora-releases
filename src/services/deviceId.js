const DEVICE_ID_KEY = 'nexora:device-id';

// A short, persistent, non-identifying label so repeat bug/stream reports
// from the same install can be told apart even if the reporter's email is
// reused across machines. Generated once and cached in localStorage.
export function getDeviceId() {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;

    const id = (typeof window !== 'undefined' && window.crypto?.randomUUID)
      ? window.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(16).slice(2, 10);

    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return 'unknown';
  }
}
