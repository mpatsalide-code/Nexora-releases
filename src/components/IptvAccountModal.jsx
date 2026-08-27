import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  HelpCircle,
  List,
  LogOut,
  Mail,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Star,
  UserCircle,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { PREMIUM_PLANS } from '../services/premiumPlans.js';
import { syncSubscriptionStatus } from '../services/subscriptionService.js';
import {
  getDevPremiumBypassStatus,
  setDevPremiumBypassEnabled,
} from '../services/isDevPremiumBypass.js';
import {
  createParentalPinRecord,
  hasActiveNexoraPlusPackage,
  hasParentalPin,
  isValidParentalPin,
  verifyParentalPin,
} from '../services/userDataService.js';

const SETTINGS_VIEWS = {
  MAIN: 'main',
  PARENTAL: 'parental',
  HELP: 'help',
  PRIVACY: 'privacy',
  TERMS: 'terms',
  CREDITS: 'credits',
};

const VIEW_TITLES = {
  [SETTINGS_VIEWS.MAIN]: 'Account',
  [SETTINGS_VIEWS.PARENTAL]: 'Parental Control',
  [SETTINGS_VIEWS.HELP]: 'Help Center',
  [SETTINGS_VIEWS.PRIVACY]: 'Privacy Policy',
  [SETTINGS_VIEWS.TERMS]: 'Terms of Service',
  [SETTINGS_VIEWS.CREDITS]: 'Credits',
};

const HELP_SECTIONS = [
  {
    title: 'FAQ',
    body: 'Import an M3U or Xtream playlist from Add. Nexora groups movies and series by title and keeps Live TV channels separated.',
  },
  {
    title: 'Playback Issues',
    body: 'If a stream does not start, try another version or source. Some providers block streams temporarily or require active provider credentials.',
  },
  {
    title: 'Playlist Issues',
    body: 'Reload the playlist from Add if categories or channel logos look outdated. Broken provider artwork is kept as a local placeholder.',
  },
  {
    title: 'Contact Support',
    body: 'Support contact details will be added when Nexora support is connected. Until then, keep your playlist URL and provider name ready.',
  },
];

function playlistItemCount(playlist) {
  return playlist.itemCount || playlist.items?.length || 0;
}

function accountName(user) {
  return user?.user_metadata?.display_name || user?.email || 'Local IPTV profile';
}

function formatCount(value) {
  return Number(value || 0).toLocaleString();
}

function countPlaylistType(playlists, type) {
  return playlists.reduce((total, playlist) => (
    total + (playlist.items || []).filter((item) => item.type === type).length
  ), 0);
}

function getPlanLabel(settings) {
  if (getDevPremiumBypassStatus() && !hasActiveNexoraPlusPackage(settings)) {
    return 'DEV PLUS';
  }
  return hasActiveNexoraPlusPackage(settings) ? 'PREMIUM' : 'FREE';
}

function getRealPlanLabel(settings = {}) {
  const activeStates = new Set(['active', 'trialing', 'paid', 'valid']);
  const entitlement = String(settings.nexoraPlusEntitlement || settings.subscriptionStatus || '').toLowerCase();
  const packageStatus = String(
    settings.nexoraPlusPackage?.status ||
    settings.plusPackage?.status ||
    settings.activePackage?.status ||
    '',
  ).toLowerCase();
  return (
    settings.plusActive === true ||
    settings.nexoraPlusActive === true ||
    activeStates.has(entitlement) ||
    activeStates.has(packageStatus)
  ) ? 'PREMIUM' : 'FREE';
}

function getActivePlanDisplayName(planId) {
  return PREMIUM_PLANS.find((plan) => plan.id === planId)?.name || 'Premium';
}

function formatSubscriptionRenewalCopy(nexoraPlusPackage) {
  const currentPeriodEnd = nexoraPlusPackage?.currentPeriodEnd;
  if (!currentPeriodEnd) return 'Premium access active';

  const date = new Date(currentPeriodEnd);
  if (Number.isNaN(date.getTime())) return 'Premium access active';

  const formattedDate = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return nexoraPlusPackage?.cancelAtPeriodEnd ? `Cancels on ${formattedDate}` : `Renews on ${formattedDate}`;
}

function getInitials(name) {
  return String(name || 'N')
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'N';
}

function SettingsRow({ icon: Icon, title, detail, value, onClick, disabled = false }) {
  return (
    <button type="button" className="iptv-settings-row" onClick={onClick} disabled={disabled}>
      <span className="iptv-settings-row-icon"><Icon size={17} /></span>
      <span>
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
      </span>
      {value ? <small className="iptv-settings-row-value">{value}</small> : null}
      <ChevronRight size={18} />
    </button>
  );
}

function ToggleRow({ title, detail, checked, onChange }) {
  return (
    <label className="iptv-toggle-row">
      <span>
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export default function IptvAccountModal({
  user,
  playlists,
  counts = {},
  settings = {},
  onClose,
  onOpenAdd,
  onOpenSettings,
  onUpdateSettings,
  openPremiumModal = false,
  premiumEntry = false,
}) {
  const [activeView, setActiveView] = useState(SETTINGS_VIEWS.MAIN);
  const [appInfo, setAppInfo] = useState(null);
  const [updateState, setUpdateState] = useState({ status: 'idle', message: 'Updates have not been checked yet.' });
  const [premiumModalOpen, setPremiumModalOpen] = useState(false);
  const [selectedPremiumPlan, setSelectedPremiumPlan] = useState(null);
  const [signingOut, setSigningOut] = useState(false);
  const [devPremiumEnabled, setDevPremiumEnabled] = useState(false);
  const { signOut, isCloudAuthEnabled, getFreshAccessToken } = useAuth();
  const [premiumStatus, setPremiumStatus] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalStatus, setPortalStatus] = useState('');
  const [parentalPin, setParentalPin] = useState('');
  const [parentalNewPin, setParentalNewPin] = useState('');
  const [parentalUnlocked, setParentalUnlocked] = useState(false);
  const [parentalMessage, setParentalMessage] = useState('');
  const [parentalRemovePromptOpen, setParentalRemovePromptOpen] = useState(false);
  const [parentalRemovePin, setParentalRemovePin] = useState('');
  const [parentalRemoveError, setParentalRemoveError] = useState('');
  const totalItems = playlists.reduce((total, playlist) => total + playlistItemCount(playlist), 0);
  const planLabel = getPlanLabel(settings);
  const username = accountName(user);
  const parentalControls = settings.parentalControls || {};
  const parentalPinSet = hasParentalPin(settings);
  const libraryStats = useMemo(() => ([
    ['Movies', counts.movie ?? countPlaylistType(playlists, 'movie')],
    ['Series', counts.series ?? countPlaylistType(playlists, 'series')],
    ['Channels', counts.live ?? countPlaylistType(playlists, 'live')],
  ]), [counts.live, counts.movie, counts.series, playlists]);

  useEffect(() => {
    if (openPremiumModal) openPremiumPlansModal();
  }, [openPremiumModal]);

  // Refresh premium status when the Account screen loads. See
  // syncSubscriptionStatus — local settings only reflect what was last
  // synced. Also re-synced whenever the Upgrade to Premium modal opens
  // (openPremiumPlansModal below), which covers checking again right after
  // returning from a checkout attempt.
  useEffect(() => {
    if (!isCloudAuthEnabled || !user?.id) return;
    syncSubscriptionStatus(user.id, (patch) => onUpdateSettings?.(patch)).catch((error) => {
      console.error('Nexora subscription sync: unexpected error:', error);
    });
  }, [isCloudAuthEnabled, user?.id, onUpdateSettings]);

  useEffect(() => {
    let cancelled = false;
    window.nexora?.getAppInfo?.()
      .then((info) => {
        if (!cancelled) setAppInfo(info);
      })
      .catch(() => {
        if (!cancelled) setAppInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) {
      setDevPremiumEnabled(getDevPremiumBypassStatus());
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    window.nexora?.getUpdateState?.()
      .then((state) => {
        if (!cancelled && state) setUpdateState(state);
      })
      .catch(() => {});
    const unsubscribe = window.nexora?.onUpdateStatus?.((state) => {
      if (!cancelled && state) setUpdateState(state);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const handleUpdateAction = () => {
    if (updateState.status === 'available') {
      void window.nexora?.downloadUpdate?.();
      return;
    }
    if (updateState.status === 'downloaded') {
      void window.nexora?.installUpdate?.();
      return;
    }
    // Retrying installUpdate here would just hit the same code-signing
    // validation failure again — this app has no Developer ID certificate,
    // so automatic install genuinely cannot succeed until that changes.
    // Point the user at a manual download instead of pretending a retry
    // might work.
    if (updateState.status === 'install-blocked-unsigned') {
      window.open('https://nexora-player.xyz', '_blank');
      return;
    }
    void window.nexora?.checkForUpdates?.();
  };

  const isUpdateBusy = updateState.status === 'checking' || updateState.status === 'downloading';
  const updateActionLabel = updateState.status === 'available'
    ? 'Download'
    : updateState.status === 'downloaded'
      ? 'Restart & Install'
      : updateState.status === 'checking'
        ? 'Checking…'
        : updateState.status === 'downloading'
          ? `Downloading ${updateState.progress ?? 0}%`
          : updateState.status === 'install-blocked-unsigned'
            ? 'Download manually'
            : 'Check for Updates';

  function updateParentalControl(key, value) {
    onUpdateSettings?.({
      parentalControls: {
        ...parentalControls,
        [key]: value,
      },
    });
  }

  function normalizePinInput(value) {
    return String(value || '').replace(/\D/g, '').slice(0, 4);
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      console.error('Failed to sign out:', error);
    } finally {
      setSigningOut(false);
    }
  }

  async function handleSetParentalPin(event) {
    event.preventDefault();
    setParentalMessage('');
    if (!isValidParentalPin(parentalNewPin)) {
      setParentalMessage('PIN must be exactly 4 digits.');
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
    setParentalMessage('PIN set. Non-Kids playback now requires this PIN.');
  }

  async function handleUnlockParentalSettings(event) {
    event.preventDefault();
    const verified = await verifyParentalPin(parentalControls, parentalPin).catch(() => false);
    if (!verified) {
      setParentalMessage('Incorrect PIN.');
      return;
    }
    setParentalUnlocked(true);
    setParentalPin('');
    setParentalMessage('');
  }

  async function handleChangeParentalPin(event) {
    event.preventDefault();
    const verified = await verifyParentalPin(parentalControls, parentalPin).catch(() => false);
    if (!verified) {
      setParentalMessage('Current PIN is incorrect.');
      return;
    }
    if (!isValidParentalPin(parentalNewPin)) {
      setParentalMessage('New PIN must be exactly 4 digits.');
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
    setParentalUnlocked(true);
    setParentalMessage('PIN changed.');
  }

  async function handleRemoveParentalPin() {
    const verified = await verifyParentalPin(parentalControls, parentalRemovePin).catch(() => false);
    if (!verified) {
      setParentalRemoveError('Current PIN is incorrect.');
      return;
    }
    setParentalRemoveError('');
    const result = await window.nexora?.confirmDialog?.({
      title: 'Remove Parental Control',
      message: 'Remove the parental PIN and disable playback restrictions on this device?',
      detail: 'Anyone using this device will be able to open restricted content and settings.',
      confirmLabel: 'Remove PIN',
      cancelLabel: 'Cancel',
    });
    if (!result?.confirmed) {
      closeRemoveParentalPrompt();
      return;
    }
    onUpdateSettings?.({
      parentalControls: {
        enablePin: false,
        lockAdultCategories: false,
        lockSettings: false,
        requirePinBeforePlayback: false,
      },
    });
    setParentalUnlocked(false);
    setParentalPin('');
    setParentalNewPin('');
    setParentalRemovePin('');
    setParentalRemovePromptOpen(false);
    setParentalMessage('Parental control has been removed.');
  }

  function openRemoveParentalPrompt() {
    setParentalRemovePin('');
    setParentalRemoveError('');
    setParentalRemovePromptOpen(true);
  }

  function closeRemoveParentalPrompt() {
    setParentalRemovePromptOpen(false);
    setParentalRemovePin('');
    setParentalRemoveError('');
  }

  async function submitRemoveParentalPin(event) {
    event.preventDefault();
    await handleRemoveParentalPin();
  }

  function handlePremiumPlanSelect(plan) {
    setSelectedPremiumPlan(plan.id);
    setPremiumStatus('');
  }

  function openPremiumPlansModal() {
    setSelectedPremiumPlan(null);
    setPremiumStatus('');
    setPremiumModalOpen(true);
    // Re-check status every time this opens — including right after
    // returning from an external browser checkout, since nothing else tells
    // the app a payment finished.
    if (isCloudAuthEnabled && user?.id) {
      syncSubscriptionStatus(user.id, (patch) => onUpdateSettings?.(patch)).catch((error) => {
        console.error('Nexora subscription sync: unexpected error:', error);
      });
    }
  }

  function closePremiumModal() {
    if (premiumEntry) {
      onClose?.();
      return;
    }
    setPremiumModalOpen(false);
    setPremiumStatus('');
  }

  async function startCheckout() {
    if (!selectedPremiumPlan) {
      setPremiumStatus('Choose a plan to continue.');
      return;
    }
    if (!window.nexora?.createStripeCheckoutSession) {
      setPremiumStatus('Payments are unavailable: the desktop app bridge is missing (try restarting Nexora).');
      console.error('Nexora premium checkout: window.nexora.createStripeCheckoutSession is not available.');
      return;
    }
    if (!isCloudAuthEnabled) {
      setPremiumStatus('You must be signed in with a Nexora cloud account to upgrade.');
      return;
    }
    if (checkoutBusy) return;
    setCheckoutBusy(true);
    setPremiumStatus('');
    try {
      // Fetched fresh here rather than read from context: the token must be
      // valid at the instant it's sent, and getFreshAccessToken
      // force-refreshes it if it's expired or close to it. See
      // AuthProvider.getFreshAccessToken for why relying on cached React
      // state broke this before.
      const accessToken = await getFreshAccessToken();
      if (!accessToken) {
        setPremiumStatus('You must be signed in with a Nexora cloud account to upgrade.');
        return;
      }
      const result = await window.nexora.createStripeCheckoutSession(selectedPremiumPlan, accessToken);
      if (!result?.ok || !result?.url) {
        const message = result?.error || 'Failed to start checkout.';
        console.error('Nexora premium checkout: session creation failed:', message);
        setPremiumStatus(message);
        return;
      }
      // Hosted Stripe Checkout: open in the system browser rather than
      // in-app. window.open is intercepted by the main process's
      // setWindowOpenHandler, which routes it to shell.openExternal.
      window.open(result.url, '_blank');
    } catch (error) {
      console.error('Nexora premium checkout: unexpected error:', error);
      setPremiumStatus(error?.message || 'Failed to start checkout.');
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function openCustomerPortal() {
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

  function renderMainView() {
    return (
      <>
        <section className="iptv-account-hero premium-account-hero">
          <div className="iptv-account-avatar premium-account-avatar">
            <UserCircle size={52} />
            <span>{getInitials(username)}</span>
          </div>
          <div className="account-plan-line">
            <strong>{username}</strong>
            <span className={planLabel === 'PREMIUM' || planLabel === 'DEV PLUS' ? 'plan-badge premium' : 'plan-badge'}>{planLabel}</span>
          </div>
          <p>
            {planLabel === 'PREMIUM'
              ? 'Premium access active'
              : planLabel === 'DEV PLUS'
                ? 'Dev-only Plus mode active'
                : 'Current Plan: Free'
            }
          </p>
          <div className="account-stat-grid" aria-label="Library statistics">
            {libraryStats.map(([label, value]) => (
              <span key={label}>
                <strong>{formatCount(value)}</strong>
                <small>{label}</small>
              </span>
            ))}
          </div>
        </section>

        {settings.plusActive ? (
          <div className="account-subscription-card">
            <span className="iptv-premium-glow" aria-hidden="true" />
            <span className="iptv-premium-copy">
              <span className="iptv-premium-icon"><Star size={20} fill="currentColor" /></span>
              <span>
                <strong>{getActivePlanDisplayName(settings.nexoraPlusPlanId)}</strong>
                <small>{formatSubscriptionRenewalCopy(settings.nexoraPlusPackage)}</small>
              </span>
            </span>
            <button
              type="button"
              className="account-subscription-manage"
              onClick={openCustomerPortal}
              disabled={portalBusy}
            >
              <CreditCard size={17} aria-hidden="true" />
              <span>
                <strong>{portalBusy ? 'Opening…' : 'Manage subscription'}</strong>
                <small>Payment method and cancellation</small>
              </span>
            </button>
          </div>
        ) : (
          <button type="button" className="iptv-premium-banner premium-ready-banner" onClick={openPremiumPlansModal}>
            <span className="iptv-premium-glow" aria-hidden="true" />
            <span className="iptv-premium-copy">
              <span className="iptv-premium-icon"><Star size={20} fill="currentColor" /></span>
              <span>
                <strong>Upgrade to Premium</strong>
                <small>Offline downloads and storage tools</small>
              </span>
            </span>
            <span className="iptv-premium-cta">Upgrade</span>
          </button>
        )}
        {portalStatus ? <p className="account-inline-status" role="status">{portalStatus}</p> : null}

        <h2 className="iptv-settings-section-title">Library</h2>
        <div className="iptv-settings-group">
          <SettingsRow icon={List} title="Playlists" detail="Manage imported sources" value={String(playlists.length)} onClick={onOpenAdd} />
          <button type="button" className="iptv-settings-row" onClick={onOpenAdd}>
            <span className="iptv-settings-row-icon"><span className="iptv-plus-symbol">+</span></span>
            <span>
              <strong>Import Playlist</strong>
              <small>Add M3U or Xtream source</small>
            </span>
          </button>
        </div>

        <h2 className="iptv-settings-section-title">Application</h2>
        <div className="iptv-settings-group">
          <SettingsRow
            icon={Settings}
            title="Settings"
            detail="Appearance, playback, subtitles, parental controls and account"
            onClick={onOpenSettings}
          />
        </div>

        {typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV ? (
          <div className="iptv-settings-group">
            <button
              type="button"
              className={`iptv-settings-row${devPremiumEnabled ? ' active' : ''}`}
              onClick={() => {
                const next = !devPremiumEnabled;
                setDevPremiumEnabled(next);
                setDevPremiumBypassEnabled(next);
              }}
            >
              <span className="iptv-settings-row-icon"><Sparkles size={17} /></span>
              <span>
                <strong>{devPremiumEnabled ? 'Dev Plus forced' : 'Force Dev Plus'}</strong>
                <small>Dev-only local override for offline downloads and premium gating</small>
              </span>
              <small>{devPremiumEnabled ? 'Enabled' : 'Disabled'}</small>
            </button>
          </div>
        ) : null}

        <h2 className="iptv-settings-section-title">Account</h2>
        <div className="iptv-settings-group">
          <div className="iptv-settings-row iptv-settings-row-static">
            <span className="iptv-settings-row-icon"><Mail size={17} /></span>
            <span>
              <strong>{user?.email || 'Signed in'}</strong>
              <small>Signed in</small>
            </span>
          </div>
        </div>

        <div className="iptv-settings-group iptv-signout-group">
          <button type="button" className="ghost-button iptv-signout-button" onClick={handleSignOut} disabled={signingOut}>
            <LogOut size={18} />
            <span>
              <strong>{signingOut ? 'Signing out…' : 'Sign out'}</strong>
              <small>Return to login screen</small>
            </span>
          </button>
        </div>

        <h2 className="iptv-settings-section-title">Support</h2>
        <div className="iptv-settings-group">
          <SettingsRow icon={HelpCircle} title="Get Help" detail="FAQ and troubleshooting" onClick={() => setActiveView(SETTINGS_VIEWS.HELP)} />
          <SettingsRow
            icon={RefreshCw}
            title="Software Update"
            detail={updateState.message}
            value={updateActionLabel}
            disabled={isUpdateBusy}
            onClick={handleUpdateAction}
          />
        </div>

        <h2 className="iptv-settings-section-title">Legal</h2>
        <div className="iptv-settings-group">
          <SettingsRow icon={Shield} title="Privacy Policy" detail="How Nexora handles local app data" onClick={() => setActiveView(SETTINGS_VIEWS.PRIVACY)} />
          <SettingsRow icon={FileText} title="Terms of Service" detail="Usage terms for Nexora" onClick={() => setActiveView(SETTINGS_VIEWS.TERMS)} />
          <SettingsRow icon={FileText} title="Credits" detail="Version, frameworks and licenses" onClick={() => setActiveView(SETTINGS_VIEWS.CREDITS)} />
        </div>

        <p className="iptv-account-footnote">{playlists.length} sources · {formatCount(totalItems)} indexed items</p>
      </>
    );
  }

  function renderParentalView() {
    if (!parentalPinSet) {
      return (
        <div className="iptv-internal-page">
          <section className="iptv-internal-card parental-control-card">
            <h2>Set Parental PIN</h2>
            <p>Create a 4-digit PIN on this device. Once enabled, Nexora asks for the PIN before playing anything that is not clearly marked Kids or Family.</p>
            <form className="parental-pin-form" onSubmit={handleSetParentalPin}>
              <input
                value={parentalNewPin}
                onChange={(event) => setParentalNewPin(normalizePinInput(event.target.value))}
                inputMode="numeric"
                maxLength={4}
                placeholder="4-digit PIN"
                type="password"
              />
              <button type="submit" className="primary-button">Set PIN</button>
            </form>
            {parentalMessage ? <p className="parental-status">{parentalMessage}</p> : null}
          </section>
        </div>
      );
    }

    if (parentalControls.lockSettings !== false && !parentalUnlocked) {
      return (
        <div className="iptv-internal-page">
          <section className="iptv-internal-card parental-control-card">
            <h2>Parental Control Locked</h2>
            <p>Enter your PIN to change playback restrictions on this device.</p>
            <form className="parental-pin-form" onSubmit={handleUnlockParentalSettings}>
              <input
                value={parentalPin}
                onChange={(event) => setParentalPin(normalizePinInput(event.target.value))}
                inputMode="numeric"
                maxLength={4}
                placeholder="Current PIN"
                type="password"
              />
              <button type="submit" className="primary-button">Unlock</button>
            </form>
            <button type="button" className="ghost-button parental-reset-button" onClick={openRemoveParentalPrompt}>
              Remove local parental control
            </button>
            {parentalMessage ? <p className="parental-status">{parentalMessage}</p> : null}
          </section>
        </div>
      );
    }

    return (
      <div className="iptv-internal-page">
        <section className="iptv-internal-card parental-control-card">
          <h2>Parental Control</h2>
          <p>These settings are saved locally on this device. Protected playback currently means anything not clearly marked Kids or Family requires the PIN.</p>
          <div className="iptv-toggle-group">
            <ToggleRow
              title="Lock Adult Categories"
              detail="Treat adult, explicit and 18+ provider categories as restricted."
              checked={parentalControls.lockAdultCategories !== false}
              onChange={(checked) => updateParentalControl('lockAdultCategories', checked)}
            />
            <ToggleRow
              title="Lock Settings"
              detail="Require PIN before changing protected settings."
              checked={parentalControls.lockSettings !== false}
              onChange={(checked) => updateParentalControl('lockSettings', checked)}
            />
            <ToggleRow
              title="Require PIN Before Playback"
              detail="Ask for PIN before starting non-Kids movies, episodes or channels."
              checked={parentalControls.requirePinBeforePlayback !== false}
              onChange={(checked) => updateParentalControl('requirePinBeforePlayback', checked)}
            />
          </div>
        </section>
        <section className="iptv-internal-card parental-control-card">
          <h2>Change PIN</h2>
          <form className="parental-pin-form parental-pin-grid" onSubmit={handleChangeParentalPin}>
            <input
              value={parentalPin}
              onChange={(event) => setParentalPin(normalizePinInput(event.target.value))}
              inputMode="numeric"
              maxLength={4}
              placeholder="Current PIN"
              type="password"
            />
            <input
              value={parentalNewPin}
              onChange={(event) => setParentalNewPin(normalizePinInput(event.target.value))}
              inputMode="numeric"
              maxLength={4}
              placeholder="New PIN"
              type="password"
            />
            <button type="submit" className="primary-button">Change PIN</button>
          </form>
          <button type="button" className="ghost-button parental-reset-button" onClick={openRemoveParentalPrompt}>
            Remove PIN and restrictions
          </button>
          {parentalMessage ? <p className="parental-status">{parentalMessage}</p> : null}
        </section>
      </div>
    );
  }

  async function handleViewLogs() {
    const logPath = await window.nexora?.getLogPath?.();
    if (logPath) window.nexora?.revealPath?.(logPath);
  }

  function renderHelpView() {
    return (
      <div className="iptv-internal-page">
        {HELP_SECTIONS.map((section) => (
          <section className="iptv-internal-card help-topic-card" key={section.title}>
            <h2>{section.title}</h2>
            <p>{section.body}</p>
          </section>
        ))}
        <div className="iptv-settings-group">
          <SettingsRow icon={FileText} title="View Error Logs" detail="Open the local log file for troubleshooting" onClick={handleViewLogs} />
        </div>
      </div>
    );
  }

  function renderPrivacyView() {
    return (
      <div className="iptv-internal-page">
        <section className="iptv-internal-card legal-copy-card">
          <h2>Privacy Policy</h2>
          <p>
            For our full Privacy Policy, including how we handle account data, payments, and third-party services, please visit:{' '}
            <a href="https://nexora-player.xyz/privacy" target="_blank" rel="noopener noreferrer">
              https://nexora-player.xyz/privacy
            </a>
          </p>
        </section>
      </div>
    );
  }

  function renderTermsView() {
    return (
      <div className="iptv-internal-page">
        <section className="iptv-internal-card legal-copy-card">
          <h2>Terms of Service</h2>
          <p>Nexora is a media player and IPTV library interface. You are responsible for the playlists, credentials and content sources you add.</p>
          <p>Use Nexora only with content and provider access you are allowed to use. Provider availability, stream quality and artwork are controlled by the provider.</p>
          <p>Premium subscriptions are billed via Stripe on a recurring basis (weekly, monthly, or annually) until cancelled by the user.</p>
          <p>You may cancel your subscription at any time. Access to Premium features continues until the end of the current billing period.</p>
          <p>Last updated: July 11, 2026</p>
        </section>
      </div>
    );
  }

  function renderCreditsView() {
    return (
      <div className="iptv-internal-page">
        <section className="iptv-internal-card credits-card">
          <h2>Nexora</h2>
          <dl>
            <div>
              <dt>Version</dt>
              <dd>{appInfo?.version || '0.1.4'}</dd>
            </div>
            <div>
              <dt>Frameworks</dt>
              <dd>Electron, React, Vite, HLS.js, Framer Motion, Lucide React</dd>
            </div>
            <div>
              <dt>Nexora Player</dt>
              <dd>
                The optional "Nexora Player" playback engine bundles mpv v0.40.0 and FFmpeg 8.1.2,
                built from unmodified upstream source under the GNU Lesser General Public License
                v3 or later (LGPLv3+), with no GPL-only components enabled. You may obtain the
                exact matching source and this build's configuration from{' '}
                <a href="https://mpv.io/" target="_blank" rel="noopener noreferrer">mpv.io</a>
                {' '}and{' '}
                <a href="https://ffmpeg.org/" target="_blank" rel="noopener noreferrer">ffmpeg.org</a>,
                or contact us for a copy. Full license text:{' '}
                <a href="https://www.gnu.org/licenses/lgpl-3.0.html" target="_blank" rel="noopener noreferrer">
                  gnu.org/licenses/lgpl-3.0
                </a>.
              </dd>
            </div>
            <div>
              <dt>License Information</dt>
              <dd>Third-party frameworks are used under their respective open-source licenses. Playlist content and provider streams belong to their rights holders.</dd>
            </div>
          </dl>
        </section>
      </div>
    );
  }

  function renderActiveView() {
    if (activeView === SETTINGS_VIEWS.PARENTAL) return renderParentalView();
    if (activeView === SETTINGS_VIEWS.HELP) return renderHelpView();
    if (activeView === SETTINGS_VIEWS.PRIVACY) return renderPrivacyView();
    if (activeView === SETTINGS_VIEWS.TERMS) return renderTermsView();
    if (activeView === SETTINGS_VIEWS.CREDITS) return renderCreditsView();
    return renderMainView();
  }

  function renderPremiumPlansModal() {
    if (!premiumModalOpen) return null;
    const realPlanLabel = getRealPlanLabel(settings);
    const currentPlanIsPremium = realPlanLabel === 'PREMIUM';

    return (
      <div className="account-premium-overlay" role="presentation" onClick={closePremiumModal}>
        <section className="account-premium-modal" role="dialog" aria-modal="true" aria-label="Upgrade to Premium" onClick={(event) => event.stopPropagation()}>
          <header className="account-premium-header">
            <button type="button" className="settings-back-button" onClick={closePremiumModal}>
              <ChevronLeft size={17} />
              Close
            </button>
            <strong>Upgrade to Premium</strong>
            <button type="button" className="account-premium-x" onClick={closePremiumModal} aria-label="Close premium plans">
              <X size={18} />
            </button>
          </header>

          <div className="account-premium-body">
            <section className="account-premium-intro">
              <span className={currentPlanIsPremium ? 'plan-badge premium' : 'plan-badge'}>{realPlanLabel}</span>
              <h2>Choose a Nexora plan</h2>
              <p>Premium unlocks app convenience features only. Nexora does not sell or include channels, movies or TV content.</p>
            </section>

            <div className="account-plan-cards">
              {PREMIUM_PLANS.map((plan) => {
                const selected = selectedPremiumPlan === plan.id;
                return (
                  <button
                    type="button"
                    key={plan.id}
                    className={`account-plan-card${selected ? ' selected' : ''}${plan.recommended ? ' recommended' : ''}`}
                    onClick={() => handlePremiumPlanSelect(plan)}
                    aria-pressed={selected}
                  >
                    <span className="account-plan-card-top">
                      <span>
                        <strong>{plan.name}</strong>
                        <small>{plan.period}</small>
                      </span>
                      {plan.badge ? <em>{plan.badge}</em> : null}
                    </span>
                    <span className="account-plan-price">{plan.price}</span>
                    {plan.subtitle ? <span className="account-plan-subtitle">{plan.subtitle}</span> : null}
                    <span className="account-plan-features">
                      {plan.features.map((feature) => (
                        <span key={feature}>
                          <CheckCircle2 size={15} />
                          {feature}
                        </span>
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>

            {premiumStatus ? (
              <p className="account-premium-status account-premium-error">
                <AlertCircle size={16} />
                <span>{premiumStatus}</span>
              </p>
            ) : null}

            <div className="account-premium-actions">
              <button
                type="button"
                className="account-premium-primary"
                onClick={startCheckout}
                disabled={checkoutBusy || !selectedPremiumPlan}
              >
                {checkoutBusy ? 'Starting checkout…' : 'Continue'}
              </button>
              <button type="button" className="account-premium-secondary" onClick={closePremiumModal}>
                Not now
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  function renderParentalRemovePrompt() {
    if (!parentalRemovePromptOpen) return null;

    return (
      <div className="account-premium-overlay" role="presentation" onClick={closeRemoveParentalPrompt}>
        <section className="account-premium-modal parental-remove-modal" role="dialog" aria-modal="true" aria-label="Confirm parental PIN" onClick={(event) => event.stopPropagation()}>
          <header className="account-premium-header">
            <button type="button" className="settings-back-button" onClick={closeRemoveParentalPrompt}>
              <ChevronLeft size={17} />
              Back
            </button>
            <strong>Confirm Current PIN</strong>
            <button type="button" className="account-premium-x" onClick={closeRemoveParentalPrompt} aria-label="Close parental PIN prompt">
              <X size={18} />
            </button>
          </header>

          <div className="account-premium-body">
            <section className="account-premium-intro">
              <h2>Enter your current PIN</h2>
              <p>Nexora requires the current parental PIN before removing playback restrictions on this device.</p>
            </section>

            <form className="parental-pin-form parental-remove-form" onSubmit={submitRemoveParentalPin}>
              <input
                value={parentalRemovePin}
                onChange={(event) => setParentalRemovePin(normalizePinInput(event.target.value))}
                inputMode="numeric"
                autoFocus
                maxLength={4}
                placeholder="Current PIN"
                type="password"
              />
              {parentalRemoveError ? <p className="parental-status">{parentalRemoveError}</p> : null}
              <div className="account-premium-actions">
                <button type="submit" className="account-premium-primary">Continue</button>
                <button type="button" className="account-premium-secondary" onClick={closeRemoveParentalPrompt}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="iptv-modal-backdrop" role="presentation" onClick={onClose}>
      <section className="iptv-sheet iptv-account-sheet" role="dialog" aria-modal="true" aria-label="Account" onClick={(event) => event.stopPropagation()}>
        <header className="iptv-sheet-header">
          {activeView === SETTINGS_VIEWS.MAIN ? (
            <button type="button" onClick={onClose}>Close</button>
          ) : (
            <button type="button" className="settings-back-button" onClick={() => setActiveView(SETTINGS_VIEWS.MAIN)}>
              <ChevronLeft size={17} />
              Back
            </button>
          )}
          <strong>{VIEW_TITLES[activeView]}</strong>
          <span />
        </header>

        <div className="iptv-account-scroll">
          {renderActiveView()}
        </div>
        {renderPremiumPlansModal()}
        {renderParentalRemovePrompt()}
      </section>
    </div>
  );
}
