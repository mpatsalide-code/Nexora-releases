import { AnimatePresence, motion } from 'framer-motion';
import { lazy, startTransition, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import IntroVideo from './components/IntroVideo.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import OfflineBanner from './components/OfflineBanner.jsx';
import DashboardSidebar from './components/DashboardSidebar.jsx';
import { PlayerShellState } from './player/PlayerShellState.jsx';
import { createPlayerExitRequest } from './player/playerShellModel.js';
import LoginPage from './pages/LoginPage.jsx';
import HomeDashboard from './pages/HomeDashboard.jsx';
import ProfileSelector from './components/ProfileSelector.jsx';

// The player pulls in hls.js, dashjs, and mpegts.js (over 1MB combined), so it
// is loaded lazily and only paid for once playback actually starts.
const PlayerPage = lazy(() => import('./pages/PlayerPage.jsx'));
import { useAuth } from './auth/AuthProvider.jsx';
import { useUserData } from './hooks/useUserData.js';
import { applyNexoraTheme, getStoredNexoraTheme, normalizeNexoraTheme, saveStoredNexoraTheme } from './services/themeService.js';
import { getFavoriteKey, getHistoryKey, isParentalRestrictedContent, verifyParentalPin } from './services/userDataService.js';
import { isDevPremiumBypassEnabled, syncDevPremiumBypassToMain } from './services/isDevPremiumBypass.js';
import { isPremiumFeatureEnabled } from './services/premiumFeatureGate.js';
import { trackAnalytics } from './services/analyticsService.js';

const DEV_PREMIUM_STORAGE_KEY = 'nexora:dev-premium-bypass';

const PLAYER_OVERLAY_TRANSITION = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.16, ease: 'easeOut' },
};
export default function App() {
  const { user, loading: authLoading, signOut } = useAuth();
  const userData = useUserData(user?.id || '');
  const historyRef = useRef(userData.history);
  historyRef.current = userData.history;
  const dashboardUserDataRef = useRef(userData);
  const publishedCatalogKeyRef = useRef(null);
  const [dashboardCatalogGeneration, setDashboardCatalogGeneration] = useState(0);
  const [, requestCatalogCleanupCommit] = useState(0);
  const [, setDevPremiumRerender] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [showLoadingScreen, setShowLoadingScreen] = useState(false);
  const [activeView, setActiveView] = useState('home');
  const [activeMedia, setActiveMedia] = useState(null);
  const [dashboardSection, setDashboardSection] = useState('home');
  const [playerExitRequest, setPlayerExitRequest] = useState(null);
  const playerExitSequenceRef = useRef(0);
  const [nexoraTheme, setNexoraTheme] = useState(() => getStoredNexoraTheme());
  const [parentalPrompt, setParentalPrompt] = useState(null);
  const [parentalPin, setParentalPin] = useState('');
  const [parentalError, setParentalError] = useState('');
  const [profileSelected, setProfileSelected] = useState(false);
  const [profileOverlayMode, setProfileOverlayMode] = useState('choose');

  const [contentReady, setContentReady] = useState(false);
  const appReady = !authLoading && !userData.loading;
  const premiumFeaturesEnabled = isPremiumFeatureEnabled(
    userData.settings || {},
    isDevPremiumBypassEnabled(),
  );
  const liveChannels = (userData.playlists || []).flatMap((playlist) => (playlist.items || []).filter((item) => item?.type === 'live'));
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
  const profiles = Array.isArray(userData.settings?.profiles) ? userData.settings.profiles : [];
  const profileGate = Boolean(user && appReady && profiles.length > 1 && !profileSelected);
  const activateProfile = useCallback((profileId) => {
    if (!profileId || profileSelected) return;
    userData.updateSettings({ activeProfileId: profileId });
    setActiveMedia(null);
    setActiveView('home');
    setPlayerExitRequest(null);
    setProfileSelected(true);
  }, [profileSelected, userData.updateSettings]);
  useEffect(() => { if (!user) { setProfileSelected(false); setProfileOverlayMode('choose'); } else if (profiles.length <= 1) setProfileSelected(true); }, [user, profiles.length]);
  useEffect(() => {
    if (user) return;
    // A genuine sign-out must not leave the previous account's player or
    // dashboard state mounted while the login surface is shown.
    setActiveMedia(null);
    setActiveView('home');
    setDashboardSection('home');
    setPlayerExitRequest(null);
    setContentReady(false);
  }, [user]);
  useEffect(() => {
    const stopForProfile = () => { setActiveMedia(null); setActiveView('home'); setPlayerExitRequest(null); };
    window.addEventListener('nexora-profile-switch', stopForProfile);
    return () => window.removeEventListener('nexora-profile-switch', stopForProfile);
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    void trackAnalytics('app_launch', {}, { userId: user.id, appVersion: import.meta.env.VITE_APP_VERSION || '0.1.20-beta.5-manual.5' });
  }, [user?.id]);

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
    if (import.meta.env.DEV) {
      localStorage.setItem(DEV_PREMIUM_STORAGE_KEY, 'true');
    } else {
      localStorage.removeItem(DEV_PREMIUM_STORAGE_KEY);
    }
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

  const changeNexoraTheme = useCallback((theme) => {
    const nextTheme = saveStoredNexoraTheme(theme);
    applyNexoraTheme(nextTheme);
    setNexoraTheme(nextTheme);
    userData.updateSettings({ nexoraTheme: nextTheme });
  }, [userData.updateSettings]);

  const preparePlayableMedia = useCallback((item) => {
    const historyKey = getHistoryKey(item);
    const savedProgress = historyRef.current.find((entry) => (
      (historyKey && getHistoryKey(entry) === historyKey) ||
      entry.id === item.id
    ));
    return {
      ...item,
      historyKey,
      resumeTime: savedProgress?.completed
        ? 0
        : (savedProgress?.progressSeconds ?? item.resumeTime ?? item.progressSeconds ?? 0),
    };
  }, []);

  const startPlayback = useCallback((item) => {
    console.info('PLAYER_ROUTE_ENTERED', {
      mediaType: item?.type || 'unknown',
      title: item?.seriesTitle || item?.title || 'Nexora',
      streamId: item?.streamId || item?.metadata?.xtreamEpisodeId || item?.metadata?.xtreamId || '',
    });
    if (item._watchlistReturnSection) {
      setDashboardSection(item._watchlistReturnSection);
    } else if (item.type === 'live') {
      setDashboardSection('live');
    } else if (item.type === 'movie') {
      setDashboardSection('movie');
    } else if (item.type === 'series') {
      setDashboardSection('series');
    }
    setActiveMedia(preparePlayableMedia(item));
    setActiveView('player');
    void trackAnalytics('playback_started', { content_type: item?.type === 'live' ? 'live' : item?.type === 'series' ? 'series' : 'movie' }, { userId: user?.id, appVersion: import.meta.env.VITE_APP_VERSION || '0.1.20-beta.5-manual.5' });
  }, [preparePlayableMedia, user?.id]);

  const openPlayer = useCallback((item) => {
    if (isParentalRestrictedContent(item, userData.settings)) {
      setParentalPrompt({ item });
      setParentalPin('');
      setParentalError('');
      return;
    }
    startPlayback(item);
  }, [startPlayback, userData.settings]);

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

  const switchPlayerMedia = useCallback((item) => {
    setActiveMedia(preparePlayableMedia(item));
  }, [preparePlayableMedia]);

  const completePlayerExit = useCallback((destination = null) => {
    setActiveMedia(null);
    setActiveView('home');
    setPlayerExitRequest(null);
    if (destination) setDashboardSection(destination);
  }, []);

  const requestPlayerExit = useCallback((destination) => {
    // Route ownership is independent from playback lifetime. Reveal the
    // requested dashboard section immediately so PiP navigation never leaves
    // the Player page painted underneath the selected route.
    if (destination) {
      setDashboardSection(destination);
      setActiveView('home');
    }
    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      setPlayerExitRequest(null);
      return;
    }
    playerExitSequenceRef.current += 1;
    const request = createPlayerExitRequest(playerExitSequenceRef.current, destination);
    if (request) setPlayerExitRequest(request);
  }, []);

  const changeDashboardSection = useCallback((section) => {
    startTransition(() => {
      setDashboardSection(section);
    });
  }, []);

  const handleCatalogGenerationReady = useCallback((catalogKey) => {
    if (!catalogKey || publishedCatalogKeyRef.current === catalogKey) return;
    if (publishedCatalogKeyRef.current) {
      setDashboardCatalogGeneration((generation) => generation + 1);
      // The keyed handoff deletes the old dashboard fiber tree. A follow-up
      // parent commit clears React's deletion list; without it, exactly one
      // superseded catalog generation (and its Search text cache values) can
      // remain reachable until some unrelated App-level update occurs.
      window.requestAnimationFrame(() => {
        requestCatalogCleanupCommit((sequence) => sequence + 1);
      });
    }
    publishedCatalogKeyRef.current = catalogKey;
  }, []);

  // Retain the grouped catalog and its workers while playback is open. Freeze
  // its props while hidden so progress autosaves cannot rerender the dashboard.
  if (activeView !== 'player') dashboardUserDataRef.current = userData;
  const dashboardUserData = activeView === 'player' ? dashboardUserDataRef.current : userData;

  return (
    <>
      <OfflineBanner />
      {appReady && !user ? (
        <div className="app-ready-shell">
          <LoginPage />
        </div>
      ) : null}

      {appReady && user && profileGate ? <ProfileSelector profiles={profiles} activeProfileId={userData.settings?.activeProfileId} mode={profileOverlayMode} onSelect={activateProfile} onManage={() => setProfileOverlayMode('manage')} onClose={() => setProfileOverlayMode('choose')} onChangeProfiles={(nextProfiles) => userData.updateSettings({ profiles: nextProfiles })} /> : null}
      {appReady && user && !profileGate ? (
        <div className="app-ready-shell">
          <div
            className={`dashboard-route-layer${activeView === 'player' ? ' is-player-cache' : ''}`}
            aria-hidden={activeView === 'player' ? true : undefined}
            inert={activeView === 'player' ? true : undefined}
          >
            <HomeDashboard
              key={dashboardCatalogGeneration}
              user={user}
              userData={dashboardUserData}
              nexoraTheme={nexoraTheme}
              activeSection={dashboardSection}
              onThemeChange={changeNexoraTheme}
              onSectionChange={changeDashboardSection}
              onPlay={openPlayer}
              nowPlaying={activeMedia && activeView !== 'player' ? { title: activeMedia.seriesTitle || activeMedia.title || 'Now playing', presentation: document.pictureInPictureElement ? 'Picture-in-Picture' : 'Playing' } : null}
              onResumePlayer={() => setActiveView('player')}
              onCatalogGenerationReady={handleCatalogGenerationReady}
              onOpenProfileChooser={() => { setProfileOverlayMode('choose'); setProfileSelected(false); }}
              onOpenProfileManager={() => { setProfileOverlayMode('manage'); setProfileSelected(false); }}
              onSignOut={() => { setProfileSelected(false); void signOut?.(); }}
            />
          </div>
          <AnimatePresence>
            {activeMedia ? (
              <motion.div
                key="player"
                className={`player-route-layer${activeView === 'player' ? '' : ' is-pip-background'}`}
                aria-hidden={activeView === 'player' ? undefined : true}
                inert={activeView === 'player' ? undefined : true}
                style={activeView === 'player' ? undefined : { visibility: 'hidden', pointerEvents: 'none' }}
                {...PLAYER_OVERLAY_TRANSITION}
              >
                <DashboardSidebar
                  className="player-windowed-sidebar"
                  activeSection={playerExitRequest?.destination || dashboardSection}
                  onSelectSection={requestPlayerExit}
                  isPremium={premiumFeaturesEnabled}
                  onPremiumFeature={(feature) => requestPlayerExit(feature === 'favorites' ? 'favorites' : feature)}
                  showCounts={false}
                  showPremium={false}
                />
                <section className="player-windowed-content" aria-label="Nexora Player" aria-busy={Boolean(playerExitRequest)}>
                  <Suspense fallback={<PlayerShellState kind="loading" />}>
                    <PlayerPage
                      user={user}
                      media={activeMedia}
                      settings={userData.settings}
                      isFavorite={userData.favorites.some((item) => getFavoriteKey(item) === getFavoriteKey(activeMedia))}
                      exitRequest={playerExitRequest}
                      onBack={completePlayerExit}
                      onProgress={userData.saveProgress}
                      onChangeMedia={switchPlayerMedia}
                      onUpdateSettings={userData.updateSettings}
                      onDownloadComplete={userData.addDownloadRecord}
                      onToggleFavorite={userData.toggleFavoriteItem}
                      liveChannels={liveChannels}
                    />
                  </Suspense>
                </section>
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
