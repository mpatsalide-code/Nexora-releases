import { AlertCircle, Check, Crown, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { PREMIUM_PLANS } from '../services/premiumPlans.js';
import { syncSubscriptionStatus } from '../services/subscriptionService.js';
import { hasActiveNexoraPlusPackage } from '../services/userDataService.js';
import { isFeatureEnabled } from '../services/featureFlags.js';

export default function PremiumUpgradeModal({ user, settings = {}, context = '', onClose, onUpdateSettings }) {
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [status, setStatus] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const { isCloudAuthEnabled, getFreshAccessToken } = useAuth();
  const premiumActive = hasActiveNexoraPlusPackage(settings);
  const contextCopy = {
    search: {
      label: 'Unlock Universal Search',
      message: 'Search your entire Nexora library instantly with Nexora Premium.',
    },
    watchlist: {
      label: 'Unlock Watchlist',
      message: 'Save your favorite Movies, Series and Live channels with Nexora Premium.',
    },
    downloads: {
      label: 'Unlock Offline Downloads',
      message: 'Keep Movies and Series available offline with Nexora Premium.',
    },
  }[context] || null;

  useEffect(() => {
    if (!isCloudAuthEnabled || !user?.id) return;
    syncSubscriptionStatus(user.id, (patch) => onUpdateSettings?.(patch)).catch((error) => {
      console.error('Nexora subscription sync: unexpected error:', error);
    });
  }, [isCloudAuthEnabled, onUpdateSettings, user?.id]);

  async function startCheckout() {
    if (!selectedPlanId) {
      setStatus('Choose a plan to continue.');
      return;
    }
    if (!window.nexora?.createStripeCheckoutSession) {
      setStatus('Payments are unavailable. Restart Nexora and try again.');
      return;
    }
    if (!isCloudAuthEnabled) {
      setStatus('Sign in with a Nexora cloud account to upgrade.');
      return;
    }
    if (checkoutBusy) return;
    if (!isFeatureEnabled('premium_checkout_enabled')) {
      setStatus('Premium purchases are temporarily unavailable. Please try again later.');
      return;
    }

    setCheckoutBusy(true);
    setStatus('');
    try {
      const accessToken = await getFreshAccessToken();
      if (!accessToken) {
        setStatus('Sign in with a Nexora cloud account to upgrade.');
        return;
      }
      const result = await window.nexora.createStripeCheckoutSession(selectedPlanId, accessToken);
      if (!result?.ok || !result?.url) {
        setStatus(result?.error || 'Nexora could not start checkout.');
        return;
      }
      window.open(result.url, '_blank');
    } catch (error) {
      console.error('Nexora premium checkout: unexpected error:', error);
      setStatus(error?.message || 'Nexora could not start checkout.');
    } finally {
      setCheckoutBusy(false);
    }
  }

  return (
    <div className="premium-upgrade-backdrop" role="presentation" onClick={onClose}>
      <section
        className="premium-upgrade-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Upgrade to Premium"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="premium-upgrade-header">
          <span className="premium-upgrade-icon" aria-hidden="true"><Crown size={22} /></span>
          <span>
            <small>{premiumActive ? 'CURRENT PLAN: PREMIUM' : 'NEXORA PREMIUM'}</small>
            <strong>Choose your plan</strong>
          </span>
          <button type="button" onClick={onClose} aria-label="Close premium plans"><X size={19} /></button>
        </header>

        <div className="premium-upgrade-content">
          <div className="premium-upgrade-copy">
            {contextCopy ? <span className="premium-upgrade-context">{contextCopy.label}</span> : null}
            <h2>Choose the plan that works for you.</h2>
            <p>{contextCopy?.message || 'All plans include the complete Nexora Premium experience. Choose the billing option that works best for you.'} Nexora does not sell or include channels, movies, or series.</p>
          </div>

          <div className="premium-upgrade-plans" aria-label="Premium plans">
            {PREMIUM_PLANS.map((plan) => {
              const selected = selectedPlanId === plan.id;
              return (
                <button
                  type="button"
                  key={plan.id}
                  className={`${selected ? 'selected' : ''}${plan.recommended ? ' recommended' : ''}`}
                  onClick={() => { setSelectedPlanId(plan.id); setStatus(''); }}
                  aria-pressed={selected}
                >
                  <span className="premium-plan-heading">
                    <span><strong>{plan.name}</strong><small>{plan.period}</small></span>
                    {plan.badge ? <em>{plan.badge}</em> : null}
                  </span>
                  <span className="premium-plan-price">{plan.price}</span>
                  {plan.subtitle ? <span className="premium-plan-subtitle">{plan.subtitle}</span> : null}
                  <span className="premium-plan-features">
                    {plan.features.map((feature) => <span key={feature}><Check size={15} />{feature}</span>)}
                  </span>
                </button>
              );
            })}
          </div>

          {status ? <p className="premium-upgrade-status" role="alert"><AlertCircle size={16} />{status}</p> : null}

          <footer className="premium-upgrade-actions">
            <button type="button" className="primary" onClick={startCheckout} disabled={checkoutBusy || !selectedPlanId}>
              {checkoutBusy ? 'Starting checkout…' : 'Continue'}
            </button>
            <button type="button" onClick={onClose}>Not now</button>
          </footer>
        </div>
      </section>
    </div>
  );
}
