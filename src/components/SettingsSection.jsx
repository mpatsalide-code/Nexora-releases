import {
  ArrowLeft,
  BellOff,
  Check,
  ChevronRight,
  Crown,
  Download,
  Info,
  Keyboard,
  KeyRound,
  Languages,
  LockKeyhole,
  LogOut,
  Monitor,
  Palette,
  RefreshCw,
  ShieldCheck,
  Subtitles,
  UserRound,
  Camera,
  Trash2,
  X,
} from 'lucide-react';
import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { NEXORA_THEME_OPTIONS, normalizeNexoraTheme } from '../services/themeService.js';
import { getPremiumPlanDisplayName } from '../services/premiumPlanLabels.js';
import NexoraWordmark from './NexoraWordmark.jsx';
import ProfileManager from './ProfileManager.jsx';
import ProfileSelector from './ProfileSelector.jsx';
import {
  DEFAULT_PLAYER_KEYBINDS,
  PLAYER_KEYBIND_ACTIONS,
  createPlayerKeybindSettings,
  formatPlayerKey,
  getPlayerKeybindConflict,
  isValidPlayerKey,
  keyEventToPlayerKey,
  normalizePlayerKeybinds,
} from '../player/playerKeybinds.js';
import {
  createParentalPinRecord,
  hasActiveNexoraPlusPackage,
  hasParentalPin,
  isValidParentalPin,
  verifyParentalPin,
} from '../services/userDataService.js';
import { getProviderHealthRows, readProviderSignals, subscribeProviderHealth } from '../services/providerHealth.js';
import { analyticsConsentEnabled, setAnalyticsConsent } from '../services/analyticsService.js';

const SourceManager = lazy(() => import('./SourceManager.jsx'));

const SETTINGS_TABS = [
  { id: 'general', label: 'General' },
  { id: 'sources', label: 'Sources' },
  { id: 'playback', label: 'Playback' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'categories', label: 'Categories' },
  { id: 'subtitles', label: 'Subtitles' },
  { id: 'account', label: 'Account' },
  { id: 'premium', label: 'Premium' },
  { id: 'keybinds', label: 'Keybinds' },
  { id: 'about', label: 'About' },
];

const ROOT_VIEW = 'root';
const PARENTAL_VIEW = 'parental';
const ACCOUNT_VIEW = 'account-manage';
export const SETTINGS_HISTORY_KEY = 'nexoraSettingsSubview';

export function clearTransientSettingsNavigationState() {
  if (!window.history.state?.[SETTINGS_HISTORY_KEY]) return;
  const nextState = { ...window.history.state };
  delete nextState[SETTINGS_HISTORY_KEY];
  window.history.replaceState(nextState, '');
}

function platformLabel(platform = '') {
  if (platform === 'darwin') return 'macOS';
  if (platform === 'win32') return 'Windows';
  if (platform === 'linux') return 'Linux';
  return platform || 'Desktop';
}

function normalizePinInput(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 4);
}

function readProfileImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new globalThis.FileReader();
    reader.onerror = () => reject(new Error('The selected image could not be read.'));
    reader.onload = () => {
      const image = new globalThis.Image();
      image.onerror = () => reject(new Error('The selected file is not a supported image.'));
      image.onload = () => {
        const size = 320;
        const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        canvas.getContext('2d').drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function SettingsRow({ icon: Icon, title, detail, children, unavailable = false }) {
  return (
    <div className={`settings-reference-row${unavailable ? ' is-unavailable' : ''}`}>
      <span className="settings-reference-row-icon" aria-hidden="true"><Icon size={18} /></span>
      <span className="settings-reference-row-copy">
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
      </span>
      <span className="settings-reference-row-control">{children}</span>
    </div>
  );
}

export function NexoraSwitch({ checked, label, onChange, disabled = false }) {
  return (
    <button
      type="button"
      className={`settings-switch${checked ? ' active' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="settings-switch-track" aria-hidden="true"><span className="settings-switch-thumb" /></span>
      <small>{checked ? 'On' : 'Off'}</small>
    </button>
  );
}

function SettingsToggle(props) { return <NexoraSwitch {...props} />; }

function SettingsGroup({ id, title, description, icon: Icon, open, onToggle, children }) {
  return (
    <section className={`settings-accordion${open ? ' is-open' : ''}`}>
      <h2>
        <button type="button" className="settings-accordion-trigger" aria-expanded={open} aria-controls={`${id}-content`} onClick={onToggle}>
          {Icon ? <Icon size={18} aria-hidden="true" /> : null}
          <span><strong>{title}</strong>{description ? <small>{description}</small> : null}</span>
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </h2>
      <div id={`${id}-content`} className="settings-accordion-content" hidden={!open}>{children}</div>
    </section>
  );
}

export function NexoraSelect({ label, children, ...props }) {
  return <span className="nexora-select-wrap"><select aria-label={label} {...props}>{children}</select><ChevronRight size={15} aria-hidden="true" /></span>;
}

function KeybindsSection({ value, onChange }) {
  const [capturingActionId, setCapturingActionId] = useState('');
  const [captureError, setCaptureError] = useState('');
  const captureButtonRef = useRef(null);
  const keybinds = useMemo(() => normalizePlayerKeybinds(value), [value]);

  useEffect(() => {
    if (!capturingActionId) return undefined;

    const handleCapture = (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();

      if (event.key === 'Escape') {
        setCapturingActionId('');
        setCaptureError('');
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        setCaptureError('Use one key without Command, Control, Option, or Shift.');
        return;
      }

      const nextKey = keyEventToPlayerKey(event);
      if (!nextKey || !isValidPlayerKey(nextKey)) {
        setCaptureError('That key cannot be used for a Player shortcut.');
        return;
      }

      const conflict = getPlayerKeybindConflict(capturingActionId, nextKey, keybinds);
      if (conflict) {
        setCaptureError(`${formatPlayerKey(nextKey)} is already assigned to ${conflict.label}.`);
        return;
      }

      onChange?.(createPlayerKeybindSettings({
        ...keybinds.bindings,
        [capturingActionId]: nextKey,
      }));
      setCapturingActionId('');
      setCaptureError('');
    };

    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [capturingActionId, keybinds, onChange]);

  useEffect(() => {
    if (!capturingActionId) return undefined;
    const frame = window.requestAnimationFrame(() => captureButtonRef.current?.focus?.({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [capturingActionId]);

  function resetToDefaults() {
    if (!window.confirm('Reset all Player shortcuts to their defaults?')) return;
    onChange?.(createPlayerKeybindSettings(DEFAULT_PLAYER_KEYBINDS));
    setCapturingActionId('');
    setCaptureError('');
  }

  const groups = ['Playback', 'Audio', 'Display', 'Live TV'];
  return (
    <div className="settings-keybinds" aria-label="Keyboard shortcuts">
      <div className="settings-keybinds-header">
        <div>
          <span className="settings-subview-symbol" aria-hidden="true"><Keyboard size={20} /></span>
          <p className="reference-page-kicker">Keybinds</p>
          <h2>Keyboard shortcuts</h2>
          <p>Customize keyboard controls for the Nexora player.</p>
        </div>
        <button type="button" className="settings-row-action" onClick={resetToDefaults}>Reset to defaults</button>
      </div>
      {groups.map((group) => (
        <section className="settings-keybind-group" key={group} aria-labelledby={`settings-keybind-${group.toLowerCase()}`}>
          <h3 id={`settings-keybind-${group.toLowerCase()}`}>{group}</h3>
          {PLAYER_KEYBIND_ACTIONS.filter((action) => action.group === group).map((action) => {
            const capturing = capturingActionId === action.id;
            return (
              <div className="settings-keybind-row" key={action.id}>
                <span>{action.label}</span>
                <button
                  ref={capturing ? captureButtonRef : null}
                  type="button"
                  className={`settings-keybind-button${capturing ? ' is-capturing' : ''}`}
                  onClick={() => {
                    setCaptureError('');
                    setCapturingActionId(action.id);
                  }}
                  aria-label={`${action.label}: ${capturing ? 'Press a key' : formatPlayerKey(keybinds.bindings[action.id])}`}
                >
                  {capturing ? 'Press a key…' : formatPlayerKey(keybinds.bindings[action.id])}
                </button>
                {capturing ? (
                  <button
                    type="button"
                    className="settings-keybind-cancel"
                    onClick={() => { setCapturingActionId(''); setCaptureError(''); }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            );
          })}
        </section>
      ))}
      {captureError ? <p className="settings-form-message error" role="alert">{captureError}</p> : null}
    </div>
  );
}

function SettingsSection({
  user,
  settings,
  playlists = [],
  nexoraTheme,
  onThemeChange,
  onUpdateSettings,
  onOpenPremium,
  onImportPlaylist,
  onReloadPlaylist,
  onRemovePlaylist,
  initialTab = 'general',
  resetToken = 0,
}) {
  const [activeTab, setActiveTab] = useState('general');
  const [accordionOpen, setAccordionOpen] = useState(true);
  const settingsPanelRef = useRef(null);
  const [settingsSubview, setSettingsSubview] = useState(ROOT_VIEW);
  const [appInfo, setAppInfo] = useState(null);
  const [updateState, setUpdateState] = useState({ status: 'idle', message: '' });
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [relaunching, setRelaunching] = useState(false);
  const [relaunchError, setRelaunchError] = useState('');
  const [providerSignals, setProviderSignals] = useState(() => readProviderSignals());
  const [signingOut, setSigningOut] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [parentalUnlocked, setParentalUnlocked] = useState(false);
  const [parentalPin, setParentalPin] = useState('');
  const [parentalNewPin, setParentalNewPin] = useState('');
  const [parentalRemovePin, setParentalRemovePin] = useState('');
  const [parentalMessage, setParentalMessage] = useState('');
  const [parentalError, setParentalError] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [profileMode, setProfileMode] = useState(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalStatus, setPortalStatus] = useState('');
  const avatarInputRef = useRef(null);
  const { signOut, isCloudAuthEnabled, getFreshAccessToken } = useAuth();
  const currentTheme = normalizeNexoraTheme(nexoraTheme);
  const parentalControls = settings?.parentalControls || {};
  const parentalEnabled = hasParentalPin(settings);
  const premiumEnabled = hasActiveNexoraPlusPackage(settings);
  const profileAvatar = settings?.profileAvatar || user?.user_metadata?.avatar_url || '';
  useEffect(() => subscribeProviderHealth(setProviderSignals), []);
  useEffect(() => {
    setAccordionOpen(true);
    settingsPanelRef.current?.scrollTo?.({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  async function handleManageSubscription() {
    if (portalBusy) return;
    if (!window.nexora?.openStripeCustomerPortal) {
      setPortalStatus('Subscription management is unavailable on this build. Please restart Nexora and try again.');
      return;
    }
    if (!isCloudAuthEnabled) {
      setPortalStatus('Sign in with a Nexora cloud account to manage your subscription.');
      return;
    }

    setPortalBusy(true);
    setPortalStatus('');
    try {
      const accessToken = await getFreshAccessToken();
      if (!accessToken) {
        setPortalStatus('Your session expired, please log in again.');
        return;
      }
      const result = await window.nexora.openStripeCustomerPortal(accessToken);
      if (!result?.ok) {
        setPortalStatus(result?.error || 'The billing portal could not be opened.');
      }
    } catch {
      setPortalStatus('The billing portal could not be opened. Please try again.');
    } finally {
      setPortalBusy(false);
    }
  }

  async function handleAvatarFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Choose a PNG, JPEG, WebP, or other image file.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setAvatarError('Choose an image smaller than 12 MB.');
      return;
    }
    try {
      const profileAvatarData = await readProfileImage(file);
      onUpdateSettings({ profileAvatar: profileAvatarData });
      setAvatarError('');
    } catch (error) {
      setAvatarError(error.message || 'The profile picture could not be updated.');
    }
  }

  useEffect(() => {
    let cancelled = false;
    window.nexora?.getAppInfo?.()
      .then((info) => { if (!cancelled) setAppInfo(info); })
      .catch(() => { if (!cancelled) setAppInfo(null); });
    window.nexora?.getUpdateState?.()
      .then((state) => { if (!cancelled && state) setUpdateState(state); })
      .catch(() => {});
    const unsubscribe = window.nexora?.onUpdateStatus?.((state) => {
      if (!cancelled && state) setUpdateState(state);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    setActiveTab(SETTINGS_TABS.some((tab) => tab.id === initialTab) ? initialTab : 'general');
    setAccordionOpen(true);
    setSettingsSubview(ROOT_VIEW);
    setSignOutConfirmOpen(false);
    setParentalUnlocked(false);
    setParentalPin('');
    setParentalNewPin('');
    setParentalRemovePin('');
    setParentalMessage('');
    setParentalError('');
    setUpdateModalOpen(false);
    clearTransientSettingsNavigationState();
  }, [initialTab, resetToken]);

  useEffect(() => {
    function returnToSettingsRoot() {
      setSettingsSubview(ROOT_VIEW);
      setSignOutConfirmOpen(false);
    }

    function handleBackShortcut(event) {
      const isBack = event.key === 'BrowserBack' || (event.altKey && event.key === 'ArrowLeft');
      const isEscape = event.key === 'Escape';
      if (isEscape && signOutConfirmOpen) {
        event.preventDefault();
        setSignOutConfirmOpen(false);
        return;
      }
      if (isEscape && updateModalOpen) {
        event.preventDefault();
        setUpdateModalOpen(false);
        return;
      }
      if ((isBack || isEscape) && settingsSubview !== ROOT_VIEW) {
        event.preventDefault();
        returnToSettingsRoot();
        if (window.history.state?.[SETTINGS_HISTORY_KEY]) window.history.back();
      }
    }

    window.addEventListener('popstate', returnToSettingsRoot);
    window.addEventListener('keydown', handleBackShortcut);
    return () => {
      window.removeEventListener('popstate', returnToSettingsRoot);
      window.removeEventListener('keydown', handleBackShortcut);
    };
  }, [settingsSubview, signOutConfirmOpen, updateModalOpen]);

  useEffect(() => () => clearTransientSettingsNavigationState(), []);

  const updateLabel = useMemo(() => {
    if (updateState.status === 'checking') return 'Checking…';
    if (updateState.status === 'available') return 'View update';
    if (updateState.status === 'current') return 'Check again';
    return 'Check for updates';
  }, [updateState.status]);

  function resetParentalForm() {
    setParentalPin('');
    setParentalNewPin('');
    setParentalRemovePin('');
    setParentalMessage('');
    setParentalError('');
    setParentalUnlocked(false);
  }

  function openSubview(view) {
    if (view === PARENTAL_VIEW) resetParentalForm();
    const nextState = { ...window.history.state, [SETTINGS_HISTORY_KEY]: view };
    if (settingsSubview === ROOT_VIEW) window.history.pushState(nextState, '');
    else window.history.replaceState(nextState, '');
    setSettingsSubview(view);
  }

  function closeSubview() {
    setSettingsSubview(ROOT_VIEW);
    setSignOutConfirmOpen(false);
    if (window.history.state?.[SETTINGS_HISTORY_KEY]) window.history.back();
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      console.error('Failed to sign out:', error);
      setSigningOut(false);
      setSignOutConfirmOpen(false);
    }
  }

  async function handleUpdateAction() {
    if (updateState.status === 'checking') return;
    if (updateState.status === 'available') {
      setUpdateModalOpen(true);
      return;
    }
    const result = await window.nexora?.checkForUpdates?.();
    if (result?.status === 'available') setUpdateModalOpen(true);
  }

  async function handleOpenUpdateDownload() {
    const result = await window.nexora?.openUpdateDownload?.();
    if (!result?.ok) {
      setUpdateModalOpen(false);
      setUpdateState((state) => ({
        ...state,
        status: 'error',
        message: result?.error || 'Unable to open the Nexora download page.',
      }));
      return;
    }
    setUpdateModalOpen(false);
  }

  async function handleRelaunch() {
    if (relaunching) return;
    const result = await window.nexora?.confirmDialog?.({
      title: 'Reload Nexora',
      message: 'Restart Nexora now?',
      detail: 'Your local library and settings will be preserved. The app will close and reopen automatically.',
      confirmLabel: 'Reload app',
      cancelLabel: 'Cancel',
    });
    if (!result?.confirmed) return;
    setRelaunchError('');
    setRelaunching(true);
    try {
      if (typeof window.nexora?.relaunchApp === 'function') {
        const response = await window.nexora.relaunchApp();
        if (response?.ok === false) throw new Error('Nexora could not be restarted.');
      } else {
        window.location.reload();
      }
    } catch (error) {
      console.error('Failed to restart Nexora:', error);
      setRelaunching(false);
      setRelaunchError('Restart failed. Please close and reopen Nexora manually.');
    }
  }

  function updateParentalControl(key, value) {
    onUpdateSettings?.({
      parentalControls: {
        ...parentalControls,
        [key]: value,
      },
    });
  }

  async function handleSetParentalPin(event) {
    event.preventDefault();
    setParentalError('');
    setParentalMessage('');
    if (!isValidParentalPin(parentalNewPin)) {
      setParentalError('PIN must be exactly 4 digits.');
      return;
    }
    const pinRecord = await createParentalPinRecord(parentalNewPin);
    onUpdateSettings?.({
      parentalControls: {
        ...parentalControls,
        ...pinRecord,
        enablePin: true,
        lockAdultCategories: true,
        lockSettings: true,
        requirePinBeforePlayback: true,
      },
    });
    setParentalUnlocked(true);
    setParentalNewPin('');
    setParentalMessage('PIN set. Playback restrictions are active on this device.');
  }

  async function handleUnlockParentalSettings(event) {
    event.preventDefault();
    setParentalError('');
    const verified = await verifyParentalPin(parentalControls, parentalPin).catch(() => false);
    if (!verified) {
      setParentalError('Incorrect PIN.');
      return;
    }
    setParentalUnlocked(true);
    setParentalPin('');
    setParentalMessage('Parental settings unlocked for this session.');
  }

  async function handleChangeParentalPin(event) {
    event.preventDefault();
    setParentalError('');
    setParentalMessage('');
    const verified = await verifyParentalPin(parentalControls, parentalPin).catch(() => false);
    if (!verified) {
      setParentalError('Current PIN is incorrect.');
      return;
    }
    if (!isValidParentalPin(parentalNewPin)) {
      setParentalError('New PIN must be exactly 4 digits.');
      return;
    }
    const pinRecord = await createParentalPinRecord(parentalNewPin);
    onUpdateSettings?.({
      parentalControls: {
        ...parentalControls,
        ...pinRecord,
        enablePin: true,
      },
    });
    setParentalPin('');
    setParentalNewPin('');
    setParentalMessage('PIN changed successfully.');
  }

  async function handleRemoveParentalPin(event) {
    event.preventDefault();
    setParentalError('');
    setParentalMessage('');
    const verified = await verifyParentalPin(parentalControls, parentalRemovePin).catch(() => false);
    if (!verified) {
      setParentalError('Current PIN is incorrect.');
      return;
    }
    const result = await window.nexora?.confirmDialog?.({
      title: 'Remove Parental Control',
      message: 'Remove the parental PIN and disable playback restrictions on this device?',
      detail: 'Anyone using this device will be able to open restricted content and settings.',
      confirmLabel: 'Remove PIN',
      cancelLabel: 'Cancel',
    });
    if (!result?.confirmed) return;
    onUpdateSettings?.({
      parentalControls: {
        enablePin: false,
        lockAdultCategories: false,
        lockSettings: false,
        requirePinBeforePlayback: false,
      },
    });
    resetParentalForm();
    setParentalMessage('Parental control has been removed.');
  }

  function renderGeneral() {
    return (
      <div className="settings-reference-group" aria-label="General settings">
        <div className="settings-subsection-label">Provider health</div>
        {getProviderHealthRows(providerSignals).map((row) => (
          <SettingsRow key={row.key} icon={ShieldCheck} title={row.key === 'overall' ? 'Provider Health' : row.label} detail={row.key === 'overall' ? 'Local connection status from recent catalog, EPG, and playback activity.' : `Independent ${row.label} health evidence.`}>
            <span className="settings-status-label"><Check size={14} /> {row.state.charAt(0) + row.state.slice(1).toLowerCase()}</span>
          </SettingsRow>
        ))}
        <div className="settings-subsection-label">Appearance</div>
        <SettingsRow icon={Palette} title="Appearance" detail="Choose Nexora's real accent theme.">
          <NexoraSelect label="Appearance theme" value={currentTheme} onChange={(event) => onThemeChange?.(event.target.value)}>
            {NEXORA_THEME_OPTIONS.map((theme) => (
              <option key={theme.id} value={theme.id}>{theme.displayName}</option>
            ))}
          </NexoraSelect>
        </SettingsRow>
        <div className="settings-subsection-label">App behavior</div>
        <SettingsRow
          icon={RefreshCw}
          title="Reload Nexora"
          detail={relaunchError || (relaunching ? 'Restarting Nexora…' : 'Restart the app and refresh its local session.')}
        >
          <button type="button" className="settings-row-action" onClick={handleRelaunch} disabled={relaunching}>
            <RefreshCw size={15} className={relaunching ? 'settings-reload-spinning' : ''} />
            {relaunching ? 'Restarting…' : 'Reload app'}
          </button>
        </SettingsRow>
        <SettingsRow icon={ShieldCheck} title="Product analytics" detail="Optional, privacy-conscious usage measurements. No searches, URLs, credentials, or message content are collected.">
          <SettingsToggle checked={analyticsConsentEnabled()} label="Product analytics" onChange={(value) => { setAnalyticsConsent(value); onUpdateSettings?.({ analyticsConsent: value }); }} />
        </SettingsRow>
        <SettingsRow icon={Languages} title="Language" detail="The current Nexora interface is available in English only." unavailable>
          <span className="settings-unavailable-label">English</span>
        </SettingsRow>
        <div className="settings-subsection-label">Safety & privacy</div>
        <SettingsRow icon={LockKeyhole} title="Parental Controls" detail={parentalEnabled ? 'A local PIN protects restricted playback.' : 'Set a local PIN for restricted playback.'}>
          <button type="button" className="settings-row-action" onClick={() => openSubview(PARENTAL_VIEW)}>
            {parentalEnabled ? 'On' : 'Off'} <ChevronRight size={15} />
          </button>
        </SettingsRow>
        <SettingsRow icon={BellOff} title="Notifications" detail="Notification preferences are not implemented in this build." unavailable>
          <span className="settings-unavailable-label">Unavailable</span>
        </SettingsRow>
      </div>
    );
  }

  function renderPlayback() {
    return (
      <div className="settings-reference-group" aria-label="Playback settings">
        <SettingsRow icon={Monitor} title="Display Mode" detail="Desktop is the supported presentation for this release." unavailable>
          <span className="settings-status-label"><Check size={14} /> Desktop</span>
        </SettingsRow>
        <SettingsRow icon={RefreshCw} title="Resume Playback" detail="Nexora automatically resumes genuine saved progress; there is no separate preference." unavailable>
          <span className="settings-status-label"><Check size={14} /> Automatic</span>
        </SettingsRow>
        <SettingsRow icon={RefreshCw} title="Automatically play next episode" detail="Start the next episode when a Series episode ends.">
          <SettingsToggle checked={settings?.autoNextEpisode !== false} label="Automatically play next episode" onChange={(value) => onUpdateSettings?.({ autoNextEpisode: value })} />
        </SettingsRow>
        <SettingsRow icon={Info} title="Stream Selection" detail="Quality, audio source, and fallback handling remain automatic or are chosen per title in the player." unavailable>
          <span className="settings-unavailable-label">Per title</span>
        </SettingsRow>
      </div>
    );
  }

  function renderKeybinds() {
    return (
      <KeybindsSection
        value={settings?.playerKeybinds}
        onChange={(playerKeybinds) => onUpdateSettings?.({ playerKeybinds })}
      />
    );
  }

  function renderSources() {
    return (
      <Suspense fallback={<div className="settings-source-loading" role="status">Loading source management…</div>}>
        <SourceManager
          user={user}
          activeProfileId={settings?.activeProfileId || 'default'}
          variant="settings"
          playlists={playlists}
          onImportPlaylist={onImportPlaylist}
          onReloadPlaylist={onReloadPlaylist}
          onRemovePlaylist={onRemovePlaylist}
        />
      </Suspense>
    );
  }

  function renderSubtitles() {
    return (
      <div className="settings-reference-group" aria-label="Subtitle settings">
        <SettingsRow icon={Subtitles} title="Preferred language" detail="Choose a stable language match when available.">
          <NexoraSelect label="Preferred subtitle language" value={settings?.subtitleLanguage || ''} onChange={(event) => onUpdateSettings?.({ subtitleLanguage: event.target.value })}>
            <option value="">Automatic</option><option value="en">English</option><option value="es">Spanish</option><option value="fr">French</option><option value="de">German</option>
          </NexoraSelect>
        </SettingsRow>
        <SettingsRow icon={Subtitles} title="Subtitle size" detail="Applied when the playback engine supports styling.">
          <NexoraSelect label="Subtitle size" value={settings?.subtitleSize || 'medium'} onChange={(event) => onUpdateSettings?.({ subtitleSize: event.target.value })}>
            <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option>
          </NexoraSelect>
        </SettingsRow>
      </div>
    );
  }

  function renderDownloads() {
    return <div className="settings-reference-group" aria-label="Download settings">
      <SettingsRow icon={Download} title="Offline downloads" detail="Movies and series episodes use encrypted local storage in the desktop app."><span className="settings-status-label"><Check size={14} /> Desktop</span></SettingsRow>
      <SettingsRow icon={Download} title="Concurrent downloads" detail="The scheduler keeps two downloads active at a time."><span className="settings-status-label">2 active</span></SettingsRow>
    </div>;
  }

  function renderCategories() {
    return <div className="settings-reference-group" aria-label="Category settings">
      <SettingsRow icon={Monitor} title="Category browsing" detail="Movie, series, and Live TV categories are searchable and virtualized for large provider catalogs."><span className="settings-status-label"><Check size={14} /> Enabled</span></SettingsRow>
      <SettingsRow icon={RefreshCw} title="Provider category recovery" detail="Legacy catalogs recover category names and counts from stored media when metadata is missing."><span className="settings-status-label"><Check size={14} /> Automatic</span></SettingsRow>
    </div>;
  }

  function renderAccount() {
    const profiles = Array.isArray(settings?.profiles) && settings.profiles.length ? settings.profiles : [{ profileId: 'default', displayName: 'Main Profile', avatar: 'blue' }];
    const activeProfile = profiles.find((profile) => profile.profileId === settings?.activeProfileId) || profiles[0];
    const switchProfile = (profileId) => {
      if (!profileId || profileId === activeProfile.profileId) { setProfileMode(null); return; }
      window.dispatchEvent(new window.CustomEvent('nexora-profile-switch'));
      onUpdateSettings?.({ activeProfileId: profileId });
      setProfileMode(null);
    };
    return (
      <div className="settings-reference-group" aria-label="Account settings">
        <div className="settings-subsection-label">Profiles</div>
        <SettingsRow icon={UserRound} title="Current profile" detail="Sources, watchlists, and viewing history stay separate by profile.">
          <div className="settings-profile-summary"><span className={`profile-avatar profile-avatar-${activeProfile.avatar || 'blue'}`}>{String(activeProfile.displayName || 'Profile').slice(0, 1).toUpperCase()}</span><strong>{activeProfile.displayName}</strong><button type="button" className="settings-row-action" onClick={() => setProfileMode('choose')}>Switch Profile</button><button type="button" className="settings-row-action" onClick={() => setProfileMode('manage')}>Manage Profiles</button></div>
        </SettingsRow>
        {profileMode === 'manage' ? <ProfileManager profiles={profiles} activeProfileId={activeProfile.profileId} onChange={(nextProfiles) => onUpdateSettings?.({ profiles: nextProfiles })} /> : null}
        {profileMode === 'choose' ? <ProfileSelector profiles={profiles} activeProfileId={activeProfile.profileId} onSelect={switchProfile} onManage={() => setProfileMode('manage')} onClose={() => setProfileMode(null)} /> : null}
        <div className="settings-subsection-label">Account</div>
        <SettingsRow icon={UserRound} title={user?.email || 'Signed-in profile'} detail="Current Nexora account">
          <button type="button" className="settings-row-action" onClick={() => openSubview(ACCOUNT_VIEW)}>Manage <ChevronRight size={15} /></button>
        </SettingsRow>
        <div className="settings-subsection-label">Security</div>
        <SettingsRow icon={ShieldCheck} title="Parental Controls" detail={parentalEnabled ? 'PIN protection is configured on this device.' : 'No parental PIN is configured.'}>
          <button type="button" className="settings-row-action" onClick={() => openSubview(PARENTAL_VIEW)}>Manage <ChevronRight size={15} /></button>
        </SettingsRow>
        <div className="settings-subsection-label">Session</div>
        <SettingsRow icon={LogOut} title="Sign Out" detail="End this session and return to Login.">
          <button type="button" className="settings-signout-button" onClick={() => setSignOutConfirmOpen(true)}>Sign out</button>
        </SettingsRow>
      </div>
    );
  }

  function renderAbout() {
    return (
      <div className="settings-reference-group" aria-label="About Nexora">
        <div className="settings-about-brand">
          <NexoraWordmark className="settings-about-wordmark" />
          <div>
            <strong>Nexora</strong>
            <span>Version {appInfo?.version || '0.1.20-beta.5-manual.6'}</span>
          </div>
          <span className="settings-unavailable-label">{platformLabel(appInfo?.platform || window.nexora?.platform)}</span>
        </div>
        <SettingsRow icon={RefreshCw} title="Software Update" detail={updateState.message || 'Use the desktop updater to check for a newer Nexora release.'}>
          <button type="button" className="settings-row-action" onClick={handleUpdateAction} disabled={updateState.status === 'checking' || updateState.status === 'downloading'}>
            {updateLabel}
          </button>
        </SettingsRow>
      </div>
    );
  }

  function renderPremium() {
    const subscription = settings?.nexoraPlusPackage || {};
    const periodEnd = subscription.currentPeriodEnd
      ? new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
      : '';
    const planId = String(settings?.nexoraPlusPlanId || '').trim();
    const planLabel = premiumEnabled ? getPremiumPlanDisplayName(planId) : 'Free';
    return (
      <div className="settings-reference-group settings-premium-group" aria-label="Premium settings">
        <SettingsRow
          icon={Crown}
          title={premiumEnabled ? 'Nexora Premium' : 'Nexora Free'}
          detail="Premium includes offline downloads, Watchlist & Favorites, Universal Search, and other Nexora tools. It does not include IPTV channels, movies, or series."
        >
          <span className="settings-plan-badge"><Crown size={14} /> {premiumEnabled ? 'Active' : 'Free'}</span>
        </SettingsRow>
        <SettingsRow icon={ShieldCheck} title="Current plan" detail={periodEnd ? `${subscription.cancelAtPeriodEnd ? 'Access ends' : 'Renews'} ${periodEnd}` : 'No renewal or expiry information is available.'}>
          <span className="settings-status-label">{planLabel}</span>
        </SettingsRow>
        <SettingsRow icon={RefreshCw} title={premiumEnabled ? 'Manage Premium' : 'Upgrade to Premium'} detail={premiumEnabled ? 'Open the secure Stripe Billing Portal to manage your subscription.' : 'Unlock offline downloads and other application convenience features.'}>
          <button
            type="button"
            className="settings-row-action settings-premium-action"
            onClick={premiumEnabled ? handleManageSubscription : onOpenPremium}
            disabled={premiumEnabled && portalBusy}
          >
            {premiumEnabled ? (portalBusy ? 'Opening…' : 'Manage') : 'View plans'} <ChevronRight size={15} />
          </button>
        </SettingsRow>
        {portalStatus ? <p className="settings-form-message error" role="status">{portalStatus}</p> : null}
      </div>
    );
  }

  function renderParentalSubview() {
    const restrictionsUnlocked = !parentalEnabled || parentalControls.lockSettings === false || parentalUnlocked;
    return (
      <>
        <header className="settings-subview-header">
          <button type="button" className="settings-subview-back" onClick={closeSubview}><ArrowLeft size={17} /> Back to Settings</button>
          <p className="reference-page-kicker">Security</p>
          <h1>Parental Controls</h1>
          <p>Protect playback using Nexora's existing device-local 4-digit PIN.</p>
        </header>
        <section className="settings-reference-panel settings-subview-panel">
          {!parentalEnabled ? (
            <form className="settings-parental-form" onSubmit={handleSetParentalPin}>
              <span className="settings-subview-symbol"><KeyRound size={22} /></span>
              <div className="settings-form-copy">
                <h2>Set a parental PIN</h2>
                <p>Nexora will require this PIN before restricted playback. The PIN is hashed and stored locally on this device.</p>
              </div>
              <label>
                <span>New 4-digit PIN</span>
                <input autoFocus inputMode="numeric" maxLength={4} type="password" value={parentalNewPin} onChange={(event) => setParentalNewPin(normalizePinInput(event.target.value))} autoComplete="new-password" />
              </label>
              <button type="submit" className="settings-primary-button">Set PIN</button>
            </form>
          ) : !restrictionsUnlocked ? (
            <form className="settings-parental-form" onSubmit={handleUnlockParentalSettings}>
              <span className="settings-subview-symbol"><LockKeyhole size={22} /></span>
              <div className="settings-form-copy">
                <h2>Parental settings are locked</h2>
                <p>Enter the existing PIN to change playback restrictions or the PIN itself.</p>
              </div>
              <label>
                <span>Current PIN</span>
                <input autoFocus inputMode="numeric" maxLength={4} type="password" value={parentalPin} onChange={(event) => setParentalPin(normalizePinInput(event.target.value))} autoComplete="current-password" />
              </label>
              <button type="submit" className="settings-primary-button">Unlock Settings</button>
            </form>
          ) : (
            <div className="settings-reference-group">
              <SettingsRow icon={ShieldCheck} title="Lock Adult Categories" detail="Treat adult, explicit, and 18+ provider categories as restricted.">
                <SettingsToggle label="Lock adult categories" checked={parentalControls.lockAdultCategories !== false} onChange={(value) => updateParentalControl('lockAdultCategories', value)} />
              </SettingsRow>
              <SettingsRow icon={LockKeyhole} title="Lock Parental Settings" detail="Require the PIN before changing these controls.">
                <SettingsToggle label="Lock parental settings" checked={parentalControls.lockSettings !== false} onChange={(value) => updateParentalControl('lockSettings', value)} />
              </SettingsRow>
              <SettingsRow icon={KeyRound} title="Require PIN Before Playback" detail="Ask for the PIN before starting restricted movies, episodes, or channels.">
                <SettingsToggle label="Require PIN before playback" checked={parentalControls.requirePinBeforePlayback !== false} onChange={(value) => updateParentalControl('requirePinBeforePlayback', value)} />
              </SettingsRow>
              <div className="settings-parental-actions-grid">
                <form className="settings-parental-form compact" onSubmit={handleChangeParentalPin}>
                  <div className="settings-form-copy">
                    <h2>Change PIN</h2>
                    <p>Confirm the current PIN before replacing it.</p>
                  </div>
                  <label><span>Current PIN</span><input inputMode="numeric" maxLength={4} type="password" value={parentalPin} onChange={(event) => setParentalPin(normalizePinInput(event.target.value))} autoComplete="current-password" /></label>
                  <label><span>New PIN</span><input inputMode="numeric" maxLength={4} type="password" value={parentalNewPin} onChange={(event) => setParentalNewPin(normalizePinInput(event.target.value))} autoComplete="new-password" /></label>
                  <button type="submit" className="settings-primary-button">Change PIN</button>
                </form>
                <form className="settings-parental-form compact danger" onSubmit={handleRemoveParentalPin}>
                  <div className="settings-form-copy">
                    <h2>Remove parental control</h2>
                    <p>This disables the PIN and all configured playback restrictions.</p>
                  </div>
                  <label><span>Current PIN</span><input inputMode="numeric" maxLength={4} type="password" value={parentalRemovePin} onChange={(event) => setParentalRemovePin(normalizePinInput(event.target.value))} autoComplete="current-password" /></label>
                  <button type="submit" className="settings-danger-button">Remove PIN</button>
                </form>
              </div>
            </div>
          )}
          {parentalError ? <p className="settings-form-message error" role="alert">{parentalError}</p> : null}
          {parentalMessage ? <p className="settings-form-message" role="status">{parentalMessage}</p> : null}
        </section>
      </>
    );
  }

  function renderAccountSubview() {
    return (
      <>
        <header className="settings-subview-header">
          <button type="button" className="settings-subview-back" onClick={closeSubview}><ArrowLeft size={17} /> Back to Settings</button>
          <p className="reference-page-kicker">Account</p>
          <h1>Manage Account</h1>
          <p>Review the signed-in Nexora profile and device-level account controls.</p>
        </header>
        <section className="settings-reference-panel settings-subview-panel">
          <div className="settings-account-identity">
            <span className="settings-account-avatar">
              {profileAvatar ? <img src={profileAvatar} alt="" /> : String(user?.email || 'N').slice(0, 1).toUpperCase()}
            </span>
            <div><strong>{user?.email || 'Signed-in profile'}</strong><small>Authenticated Nexora account</small></div>
            <span className="settings-plan-badge"><Crown size={14} /> {premiumEnabled ? 'Premium' : 'Free'}</span>
          </div>
          <div className="settings-profile-photo">
            <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarFile} />
            <div>
              <strong>Profile picture</strong>
              <small>Stored only in Nexora's local settings on this device.</small>
              {avatarError ? <p role="alert">{avatarError}</p> : null}
            </div>
            <button type="button" className="settings-row-action" onClick={() => avatarInputRef.current?.click()}>
              <Camera size={15} /> {profileAvatar ? 'Change' : 'Choose'}
            </button>
            {settings?.profileAvatar ? (
              <button type="button" className="settings-avatar-remove" onClick={() => {
                setAvatarError('');
                onUpdateSettings({ profileAvatar: '' });
              }}>
                <Trash2 size={15} /> Remove
              </button>
            ) : null}
          </div>
          <div className="settings-reference-group">
            <SettingsRow icon={ShieldCheck} title="Parental Controls" detail={parentalEnabled ? 'PIN protection is configured on this device.' : 'No parental PIN is configured.'}>
              <button type="button" className="settings-row-action" onClick={() => openSubview(PARENTAL_VIEW)}>Manage <ChevronRight size={15} /></button>
            </SettingsRow>
            <SettingsRow icon={LogOut} title="Sign Out" detail="End this session and return to Login.">
              <button type="button" className="settings-signout-button" onClick={() => setSignOutConfirmOpen(true)}>Sign out</button>
            </SettingsRow>
          </div>
        </section>
      </>
    );
  }

  function renderSignOutConfirmation() {
    if (!signOutConfirmOpen) return null;
    return (
      <div className="settings-confirm-backdrop" role="presentation" onClick={() => setSignOutConfirmOpen(false)}>
        <section className="settings-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-signout-title" onClick={(event) => event.stopPropagation()}>
          <button type="button" className="settings-confirm-close" aria-label="Close sign-out confirmation" onClick={() => setSignOutConfirmOpen(false)}><X size={18} /></button>
          <span className="settings-subview-symbol"><LogOut size={22} /></span>
          <h2 id="settings-signout-title">Sign out of Nexora?</h2>
          <p>Your local library remains on this device, but you will need to sign in again to continue.</p>
          <div className="settings-confirm-actions">
            <button type="button" className="settings-secondary-button" onClick={() => setSignOutConfirmOpen(false)}>Cancel</button>
            <button type="button" className="settings-danger-button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
          </div>
        </section>
      </div>
    );
  }

  function renderUpdateConfirmation() {
    if (!updateModalOpen || updateState.status !== 'available') return null;
    const currentVersion = appInfo?.version || 'the current version';
    return (
      <div className="settings-confirm-backdrop" role="presentation" onClick={() => setUpdateModalOpen(false)}>
        <section
          className="settings-confirm-dialog settings-update-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-update-title"
          onClick={(event) => event.stopPropagation()}
        >
          <button type="button" className="settings-confirm-close" aria-label="Close update prompt" onClick={() => setUpdateModalOpen(false)}><X size={18} /></button>
          <span className="settings-subview-symbol"><Download size={22} /></span>
          <h2 id="settings-update-title">Update available</h2>
          <p>
            Nexora {updateState.version} is available.
            <br />
            You are currently using {currentVersion}.
            <br />
            Do you want to download?
          </p>
          {updateState.releaseNotes ? <small className="settings-update-notes">{updateState.releaseNotes}</small> : null}
          <div className="settings-confirm-actions">
            <button type="button" className="settings-secondary-button" onClick={() => setUpdateModalOpen(false)}>Not now</button>
            <button type="button" className="settings-primary-button" onClick={handleOpenUpdateDownload}>
              <Download size={15} /> Download
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (settingsSubview !== ROOT_VIEW) {
    return (
      <main className="settings-reference-section settings-reference-subview">
        {settingsSubview === PARENTAL_VIEW ? renderParentalSubview() : renderAccountSubview()}
        {renderSignOutConfirmation()}
      </main>
    );
  }

  return (
    <main className="settings-reference-section">
      <header className="settings-reference-header">
        <p className="reference-page-kicker">Preferences</p>
        <h1>Settings</h1>
      </header>
      <div className="settings-reference-tabs" role="tablist" aria-label="Settings categories">
        {SETTINGS_TABS.map((tab) => (
          <button type="button" role="tab" key={tab.id} aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>
      <section
        ref={settingsPanelRef}
        className={`settings-reference-panel${activeTab === 'sources' ? ' settings-sources-panel' : ''}`}
        role="tabpanel"
        aria-label={`${SETTINGS_TABS.find((tab) => tab.id === activeTab)?.label} settings`}
      >
        <SettingsGroup
          id={`settings-${activeTab}`}
          title={{ general: 'Appearance & health', sources: 'Connected sources', playback: 'Playback behavior', downloads: 'Offline downloads', categories: 'Catalog categories', subtitles: 'Subtitle preferences', account: 'Profiles & account', premium: 'Membership & billing', keybinds: 'Keyboard controls', about: 'Nexora & updates' }[activeTab]}
          description=""
          open={accordionOpen}
          onToggle={() => setAccordionOpen((value) => !value)}
        >
          {activeTab === 'general' ? renderGeneral() : null}
          {activeTab === 'sources' ? renderSources() : null}
          {activeTab === 'playback' ? renderPlayback() : null}
          {activeTab === 'subtitles' ? renderSubtitles() : null}
          {activeTab === 'downloads' ? renderDownloads() : null}
          {activeTab === 'categories' ? renderCategories() : null}
          {activeTab === 'account' ? renderAccount() : null}
          {activeTab === 'premium' ? renderPremium() : null}
          {activeTab === 'keybinds' ? renderKeybinds() : null}
          {activeTab === 'about' ? renderAbout() : null}
        </SettingsGroup>
      </section>
      {renderUpdateConfirmation()}
      {renderSignOutConfirmation()}
    </main>
  );
}

export default memo(SettingsSection);
