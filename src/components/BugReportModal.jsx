import { Bug } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { supabase } from '../auth/supabaseClient.js';
import { getDeviceId } from '../services/deviceId.js';

// process.platform values (exposed synchronously as window.nexora.platform)
// aren't the friendly names support will actually want to read.
const PLATFORM_LABELS = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };

function getPlatformLabel() {
  const rawPlatform = window.nexora?.platform || '';
  return PLATFORM_LABELS[rawPlatform] || rawPlatform || 'Unknown';
}

export default function BugReportModal({ onClose }) {
  const { isCloudAuthEnabled, user } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) return;

    setStatus('sending');
    setError('');

    if (!isCloudAuthEnabled || !supabase || !user?.id) {
      setStatus('error');
      setError('You must be signed in with a Nexora cloud account to submit a bug report.');
      return;
    }

    try {
      const appInfo = await window.nexora?.getAppInfo?.().catch(() => null);
      const platform = getPlatformLabel();

      const { error: insertError } = await supabase.from('bug_reports').insert({
        user_id: user.id,
        user_email: user.email || '',
        title: title.trim(),
        description: description.trim(),
        app_version: appInfo?.version || '',
        platform,
        device_info: {
          platform,
          osPlatform: appInfo?.platform || window.nexora?.platform || '',
          appVersion: appInfo?.version || '',
          deviceId: getDeviceId(),
          userAgent: navigator.userAgent,
        },
      });

      if (insertError) throw insertError;
      setStatus('sent');
    } catch (submitError) {
      setStatus('error');
      setError(submitError?.message || 'The report could not be sent.');
    }
  }

  return (
    <div className="iptv-modal-backdrop" role="presentation" onClick={onClose}>
      <section className="iptv-sheet bug-report-sheet" role="dialog" aria-modal="true" aria-label="Report a bug" onClick={(event) => event.stopPropagation()}>
        <header className="iptv-sheet-header">
          <button type="button" onClick={onClose}>Close</button>
          <strong>Report a Bug</strong>
          <span />
        </header>

        <div className="bug-report-content">
          {status === 'sent' ? (
            <div className="bug-report-confirm">
              <Bug size={32} />
              <h3>Report sent</h3>
              <p>Thanks — this was sent to the Nexora team.</p>
              <button type="button" className="primary-button" onClick={onClose}>Close</button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="bug-report-form">
              <p className="bug-report-intro">Found something broken that isn't tied to a specific stream? Describe it here.</p>

              <label className="input-shell">
                <Bug size={18} />
                <input
                  type="text"
                  placeholder="Short title (e.g. Search doesn't clear)"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={200}
                  required
                />
              </label>

              <label className="input-shell bug-report-textarea-shell">
                <textarea
                  placeholder="What happened, and what did you expect instead?"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={2000}
                  rows={5}
                  required
                />
              </label>

              {status === 'error' ? <div className="auth-error">{error}</div> : null}

              <button type="submit" className="primary-button" disabled={status === 'sending'}>
                {status === 'sending' ? 'Sending…' : 'Send Report'}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
