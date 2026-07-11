import { AnimatePresence, motion } from 'framer-motion';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import IntroVideo from './components/IntroVideo.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import OfflineBanner from './components/OfflineBanner.jsx';
import LoginPage from './pages/LoginPage.jsx';
import HomeDashboard from './pages/HomeDashboard.jsx';

// The player pulls in hls.js, dashjs, and mpegts.js (over 1MB combined), so it
// is loaded lazily and only paid for once playback actually starts.
const PlayerPage = lazy(() => import('./pages/PlayerPage.jsx'));
import { useAuth } from './auth/AuthProvider.jsx';
import { useUserData } from './hooks/useUserData.js';
import { prepareStartupExperience } from './services/startupPreloadService.js';
import { applyNexoraTheme, getStoredNexoraTheme, normalizeNexoraTheme, saveStoredNexoraTheme } from './services/themeService.js';
import { getHistoryKey, isParentalRestrictedContent, verifyParentalPin } from './services/userDataService.js';
import { syncDevPremiumBypassToMain } from './services/isDevPremiumBypass.js';

const DEV_PREMIUM_STORAGE_KEY = 'nexora:dev-premium-bypass';

const PLAYER_OVERLAY_TRANSITION = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.16, ease: 'easeOut' },
};
export default function App() {
  const { user, loading: authLoading } = useAuth();
  const userData = useUserData();
  const preloadStartedRef = useRef(false);
  const [, setDevPremiumRerender] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [showLoadingScreen, setShowLoadingScreen] = useState(false);
  const [activeView, setActiveView] = useState('home');
  const [activeMedia, setActiveMedia] = useState(null);
  const [dashboardSection, setDashboardSection] = useState('movie');
  const [nexoraTheme, setNexoraTheme] = useState(() => getStoredNexoraTheme());
  const [parentalPrompt, setParentalPrompt] = useState(null);
  const [parentalPin, setParentalPin] = useState('');
  const [parentalError, setParentalError] = useState('');

  const [contentReady, setContentReady] = useState(false);
  const appReady = !authLoading && !userData.loading;
  // A genuinely empty catalog (e.g. brand-new user, no playlists imported) has
  // no rows to render, so it must not wait for a content-ready signal that will
  // never come.
  const catalogHasItems = (userData.playlists || []).some(
    (playlist) => (playlist.items?.length || 0) > 0,
  );
  // The catalog isn't really "ready" at appReady — the dashboard still groups it
  // in a worker and LibrarySection then renders the rows. For a logged-in user
  // with content, wait for the content-ready signal (fired only once real rows
  // have painted) so we never reveal a skeleton/still-loading dashboard.
  const loadingScreenReady = appReady && (!user || !catalogHasItems || contentReady);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (window.__nexoraContentReady) {
      setContentReady(true);
      return undefined;
    }
    const onReady = () => setContentReady(true);
    window.addEventListener('nexora-content-ready', onReady);
    return () => window.removeEventListener('nexora-content-ready', onReady);
  }, []);

  // Show the branded loading screen only if the catalog isn't fully ready when
  // the intro video ends. If it finished during the intro, skip it entirely.
  useEffect(() => {
    if (introDone && !loadingScreenReady) setShowLoadingScreen(true);
  }, [introDone, loadingScreenReady]);

  // Failsafe only — long enough that it never pre-empts a normal (~15s) catalog
  // render, but bounded so a rendering error can't hang the loader forever.
  useEffect(() => {
    if (!showLoadingScreen || loadingScreenReady) return undefined;
    const timer = window.setTimeout(() => setContentReady(true), 30000);
    return () => window.clearTimeout(timer);
  }, [showLoadingScreen, loadingScreenReady]);

  const dismissLoadingScreen = useCallback(() => setShowLoadingScreen(false), []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    localStorage.setItem(DEV_PREMIUM_STORAGE_KEY, 'true');
    syncDevPremiumBypassToMain();
    const handleDevPremiumChanged = () => setDevPremiumRerender((value) => !value);
    window.addEventListener('nexora-dev-premium-changed', handleDevPremiumChanged);
    return () => window.removeEventListener('nexora-dev-premium-changed', handleDevPremiumChanged);
  }, []);

  useEffect(() => {
    applyNexoraTheme(nexoraTheme);
  }, [nexoraTheme]);

  useEffect(() => {
    if (userData.loading) return;
    const savedTheme = normalizeNexoraTheme(userData.settings?.nexoraTheme || getStoredNexoraTheme());
    setNexoraTheme((currentTheme) => (currentTheme === savedTheme ? currentTheme : savedTheme));
    saveStoredNexoraTheme(savedTheme);
  }, [userData.loading, userData.settings?.nexoraTheme]);

  // Best-effort artwork preloading for the first dashboard rows. Purely a
  // background optimization now — nothing waits on it, and nothing displays
  // its progress, so a slow or failed preload can never block the app.
  useEffect(() => {
    if (preloadStartedRef.current || authLoading || userData.loading || !user) return;
    preloadStartedRef.current = true;
    prepareStartupExperience({ userData }).catch(() => {});
  }, [authLoading, user, userData]);

  function changeNexoraTheme(theme) {
    const nextTheme = saveStoredNexoraTheme(theme);
    applyNexoraTheme(nextTheme);
    setNexoraTheme(nextTheme);
    userData.updateSettings({ nexoraTheme: nextTheme });
  }

  function preparePlayableMedia(item) {
    const historyKey = getHistoryKey(item);
    const savedProgress = userData.history.find((entry) => (
      (historyKey && getHistoryKey(entry) === historyKey) ||
      entry.id === item.id
    ));
    return {
      ...item,
      historyKey,
      resumeTime: item.resumeTime ?? savedProgress?.progressSeconds ?? item.progressSeconds ?? 0,
    };
  }

  function startPlayback(item) {
    console.info('PLAYER_ROUTE_ENTERED', {
      mediaType: item?.type || 'unknown',
      title: item?.seriesTitle || item?.title || 'Nexora',
      streamId: item?.streamId || item?.metadata?.xtreamEpisodeId || item?.metadata?.xtreamId || '',
    });
    if (item.type === 'live') setDashboardSection('live');
    if (item.type === 'movie') setDashboardSection('movie');
    if (item.type === 'series') setDashboardSection('series');
    setActiveMedia(preparePlayableMedia(item));
    setActiveView('player');
  }

  function openPlayer(item) {
    if (isParentalRestrictedContent(item, userData.settings)) {
      setParentalPrompt({ item });
      setParentalPin('');
      setParentalError('');
      return;
    }
    startPlayback(item);
  }

  async function submitParentalPin(event) {
    event.preventDefault();
    const item = parentalPrompt?.item;
    const verified = await verifyParentalPin(userData.settings?.parentalControls || {}, parentalPin).catch(() => false);
    if (!verified) {
      setParentalError('Incorrect PIN.');
      return;
    }
    setParentalPrompt(null);
    setParentalPin('');
    setParentalError('');
    if (item) startPlayback(item);
  }

  function switchPlayerMedia(item) {
    setActiveMedia(preparePlayableMedia(item));
  }

  function closePlayer() {
    setActiveMedia(null);
    setActiveView('home');
  }

  return (
    <>
      <OfflineBanner />
      {appReady && !user ? (
        <div className="app-ready-shell">
          <LoginPage />
        </div>
      ) : null}

      {appReady && user ? (
        <div className="app-ready-shell">
          <HomeDashboard
            user={user}
            userData={userData}
            nexoraTheme={nexoraTheme}
            activeSection={dashboardSection}
            onThemeChange={changeNexoraTheme}
            onSectionChange={setDashboardSection}
            onPlay={openPlayer}
          />
          <AnimatePresence>
            {activeView === 'player' && activeMedia ? (
              <motion.div key="player" className="player-route-layer" {...PLAYER_OVERLAY_TRANSITION}>
                <Suspense fallback={null}>
                  <PlayerPage
                    media={activeMedia}
                    settings={userData.settings}
                    onBack={closePlayer}
                    onProgress={userData.saveProgress}
                    onChangeMedia={switchPlayerMedia}
                    onUpdateSettings={userData.updateSettings}
                    onDownloadComplete={userData.addDownloadRecord}
                  />
                </Suspense>
              </motion.div>
            ) : null}
          </AnimatePresence>
          <AnimatePresence>
            {parentalPrompt ? (
              <motion.div key="parental-pin" className="parental-gate-backdrop" {...PLAYER_OVERLAY_TRANSITION}>
                <form className="parental-gate-modal" onSubmit={submitParentalPin}>
                  <span className="eyebrow">Parental Control</span>
                  <h2>Enter PIN to play</h2>
                  <p>{parentalPrompt.item?.seriesTitle || parentalPrompt.item?.title || 'This item'} is protected by parental controls.</p>
                  <input
                    value={parentalPin}
                    onChange={(event) => setParentalPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                    inputMode="numeric"
                    autoFocus
                    maxLength={4}
                    placeholder="4-digit PIN"
                    type="password"
                  />
                  {parentalError ? <small className="parental-gate-error">{parentalError}</small> : null}
                  <div>
                    <button type="submit" className="primary-button">Unlock</button>
                    <button type="button" className="ghost-button" onClick={() => setParentalPrompt(null)}>Cancel</button>
                  </div>
                </form>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      ) : null}

      {/* Ultra-early fallback, only before the intro/branded loader take over. */}
      {!appReady && !introDone ? (
        <div className="app-loading-fallback">Loading…</div>
      ) : null}

      {showLoadingScreen ? (
        <LoadingScreen
          progress={userData.loadProgress}
          ready={loadingScreenReady}
          onHidden={dismissLoadingScreen}
        />
      ) : null}

      {!introDone ? <IntroVideo onFinished={() => setIntroDone(true)} /> : null}
    </>
  );
}
