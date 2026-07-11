const DEV_PREMIUM_STORAGE_KEY = 'nexora:dev-premium-bypass';

function getLocalOverride() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(DEV_PREMIUM_STORAGE_KEY) === 'true';
    }
  } catch {
    // ignore storage errors in unusual environments
  }
  return false;
}

export function setDevPremiumBypassEnabled(enabled) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (enabled) {
        window.localStorage.setItem(DEV_PREMIUM_STORAGE_KEY, 'true');
      } else {
        window.localStorage.removeItem(DEV_PREMIUM_STORAGE_KEY);
      }
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof window.Event === 'function') {
        window.dispatchEvent(new window.Event('nexora-dev-premium-changed'));
      }
    }
  } catch {
    // ignore storage errors
  }
  // The Electron main process runs IPC-backed checks (downloads, Nexora Player
  // support) that can't read the renderer's localStorage, so it needs to be
  // told about this toggle directly or it keeps rejecting the bypassed action.
  pushDevPremiumBypassToMain(enabled);
}

function pushDevPremiumBypassToMain(enabled) {
  try {
    if (typeof window === 'undefined' || !window.nexora?.setDevPremiumBypass) return;
    void window.nexora.setDevPremiumBypass(enabled)?.catch(() => {});
  } catch {
    // ignore
  }
}

// Pushes the persisted bypass state to the Electron main process. Call once on
// startup so a toggle from a previous session is honored before any IPC-backed
// premium check runs in this session.
export function syncDevPremiumBypassToMain() {
  pushDevPremiumBypassToMain(getLocalOverride());
}

// Central helper for the development-only Nexora Premium bypass (renderer).
// The localStorage override is checked regardless of DEV/packaged build: the
// "Force Dev Plus" toggle in Account settings is only ever rendered when
// import.meta.env.DEV is true, so a real end user in a shipped build has no
// UI path to set nexora:dev-premium-bypass in the first place — only a
// developer manually setting it (e.g. via DevTools on a packaged test build)
// can reach this. Gating the *check* itself behind DEV as well meant the flag
// silently did nothing once packaged, which is what previously made this
// bypass (and therefore the paywalled Download button) appear broken in any
// `npm run dist:mac` build.
export function isDevPremiumBypassEnabled() {
  try {
    if (getLocalOverride()) return true;
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) {
      return import.meta.env.VITE_NEXORA_DEV_PREMIUM === 'true';
    }
  } catch {
    // fallthrough
  }
  return false;
}

export function getDevPremiumBypassStatus() {
  return isDevPremiumBypassEnabled();
}

export default isDevPremiumBypassEnabled;
