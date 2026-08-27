import { Film, Monitor, Radio, ShieldCheck } from 'lucide-react';
import NexoraWordmark from './NexoraWordmark.jsx';
import { LOGIN_BRAND_FEATURES } from '../services/loginBrandModel.js';

const FEATURE_ICONS = { live: Radio, movies: Film, series: Monitor };

export default function LoginBrandPanel() {
  return (
    <section className="auth-brand-panel" aria-label="Nexora desktop player">
      <div className="auth-brand-panel-copy">
        <NexoraWordmark className="auth-brand-panel-wordmark" />
        <span className="auth-brand-panel-kicker">Desktop player</span>
        <h2>Everything you watch.<br /><span>One place.</span></h2>
        <p>Connect your own compatible source and enjoy Live TV, Movies and Series through one clean desktop player.</p>
      </div>

      <div className="auth-brand-panel-visual" aria-hidden="true">
        <div className="auth-brand-panel-visual-header">
          <span><i /> NEXORA PLAYER</span>
          <small>LIBRARY</small>
        </div>
        <div className="auth-brand-panel-visual-body">
          <div className="auth-brand-panel-visual-nav">
            {LOGIN_BRAND_FEATURES.map(({ id, title }) => {
              const Icon = FEATURE_ICONS[id];
              return (
                <span key={id} className={id === 'movies' ? 'active' : ''}>
                  <Icon size={14} />
                  {title}
                </span>
              );
            })}
          </div>
          <div className="auth-brand-panel-visual-content">
            <span className="auth-brand-panel-visual-eyebrow">YOUR LIBRARY</span>
            <strong>One focused player<br />for every source.</strong>
            <div className="auth-brand-panel-visual-progress"><i /></div>
            <div className="auth-brand-panel-visual-meta">
              <span>Live</span>
              <span>Movies</span>
              <span>Series</span>
            </div>
          </div>
        </div>
      </div>

      <div className="auth-brand-panel-feature-row">
        {LOGIN_BRAND_FEATURES.map(({ id, title, detail }) => {
          const Icon = FEATURE_ICONS[id];
          return (
            <div key={id}>
              <Icon size={16} aria-hidden="true" />
              <span><strong>{title}</strong><small>{detail}</small></span>
            </div>
          );
        })}
      </div>

      <aside className="auth-brand-panel-disclaimer" role="note">
        <ShieldCheck size={17} aria-hidden="true" />
        <span><strong>Content disclaimer</strong>Nexora does not provide or host any content. This application is a player only.</span>
      </aside>
    </section>
  );
}
