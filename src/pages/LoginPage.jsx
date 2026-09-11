import { Eye, EyeOff, LoaderCircle, Lock, Mail, ShieldQuestion, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SECURITY_QUESTIONS, useAuth } from '../auth/AuthProvider.jsx';
import NexoraWordmark from '../components/NexoraWordmark.jsx';

// LoginBrandPanel is intentionally replaced by the coordinated login-v5
// presentation below; authentication logic remains in this page/AuthProvider.

const RECORDS_MISMATCH_MESSAGE = "The information provided doesn't match our records.";

export default function LoginPage() {
  const {
    signIn,
    signUp,
    verifySignupOtp,
    resendSignupOtp,
    resetPassword,
    confirmPasswordReset,
    rememberedEmail,
    isCloudAuthEnabled,
    isLocalAuthEnabled,
    getLocalSecurityQuestion,
    verifyLocalSecurityAnswer,
    resetLocalPassword,
  } = useAuth();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState(rememberedEmail);
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState(Array(6).fill(''));
  const [otpIndex, setOtpIndex] = useState(0);
  const [otpMessage, setOtpMessage] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpFeedback, setOtpFeedback] = useState('idle');
  const [rememberMe, setRememberMe] = useState(Boolean(rememberedEmail));
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [noAccountFound, setNoAccountFound] = useState(false);
  const [securityQuestion, setSecurityQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState('');

  // Local (non-cloud) password reset is a multi-step in-app flow, since a
  // desktop build has no email backend to send a reset link through.
  const [forgotStep, setForgotStep] = useState('email');
  const [forgotQuestionText, setForgotQuestionText] = useState('');
  const [forgotAnswerInput, setForgotAnswerInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState('');

  // Cloud password reset uses Supabase's "Reset Password" email, which shows
  // a plain 6-digit recovery code. The user types that code back in here,
  // then sets a new password. See AuthProvider.resetPassword.
  const [cloudResetStep, setCloudResetStep] = useState('email');
  const [cloudResetCode, setCloudResetCode] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNoAccountFound(false);
    setResetSuccessMessage('');

    try {
      const payload = { email, password, rememberMe, securityQuestion, securityAnswer };
      if (mode === 'login') {
        await signIn(payload);
      } else if (mode === 'signup') {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        const result = await signUp({ ...payload, displayName });
        // Cloud signups with "Confirm email" enabled (Supabase's default)
        // return a user but no session until the confirmation link is
        // clicked — without this, the screen would just sit there with no
        // feedback after a successful signup.
        if (isCloudAuthEnabled && !result?.session) {
          setMode('otp');
          setOtp(Array(6).fill(''));
          setOtpIndex(0);
          setPassword('');
          setConfirmPassword('');
          setOtpMessage(`We sent a 6-digit verification code to ${maskEmail(email)}.`);
        } else if (isCloudAuthEnabled) {
          setResetSuccessMessage('Account created.');
        }
      }
    } catch (submitError) {
      setError(submitError.message);
      setNoAccountFound(submitError.code === 'NO_ACCOUNT');
    } finally {
      setBusy(false);
    }
  }

  function maskEmail(value) {
    const [name, domain] = String(value || '').split('@');
    if (!name || !domain) return 'your email';
    return `${name.slice(0, 1)}${'•'.repeat(Math.min(4, Math.max(2, name.length - 1)))}@${domain}`;
  }

  async function handleOtpSubmit(event) {
    event.preventDefault();
    if (busy || otpFeedback === 'success') return;
    const code = otp.join('');
    if (code.length !== 6) { setError('Enter the 6-digit verification code.'); return; }
    setBusy(true); setError(''); setOtpMessage('Verifying…');
    try {
      await verifySignupOtp(email, code);
      setOtpFeedback('success');
      setOtpMessage('Email verified.');
      window.setTimeout(() => {
        setMode('login');
        setPassword('');
        setResetSuccessMessage('Email verified. You can now sign in.');
      }, 420);
    } catch (verifyError) {
      setOtpMessage('');
      setOtpFeedback('error');
      setError(/expired/i.test(verifyError?.message || '') ? 'This verification code has expired.' : "That code isn't correct. Please try again.");
    } finally { setBusy(false); }
  }

  function updateOtp(index, value) {
    const digit = String(value || '').replace(/\D/g, '').slice(-1);
    const next = [...otp]; next[index] = digit; setOtp(next);
    setOtpFeedback('idle');
    if (digit && index < 5) { setOtpIndex(index + 1); }
  }

  async function resendOtp() {
    if (otpCooldown > 0 || busy) return;
    setBusy(true); setError('');
    try { await resendSignupOtp(email); setOtpCooldown(45); setOtpMessage('A new verification code has been sent.'); }
    catch { setError('Too many attempts. Please wait before trying again.'); }
    finally { setBusy(false); }
  }

  // Keep the cooldown local and bounded without introducing another service.
  useEffect(() => {
    if (!otpCooldown) return undefined;
    const timer = window.setTimeout(() => setOtpCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpCooldown]);

  async function handleResetSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');

    try {
      await resetPassword(email);
      setResetSent(true);
      setCloudResetStep('code');
      setCloudResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCloudResetCodeSubmit(event) {
    event.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(email, cloudResetCode, newPassword);
      setPassword('');
      setResetSuccessMessage('Password updated. Please sign in with your new password.');
      exitForgotMode();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  function handleForgotEmailSubmit(event) {
    event.preventDefault();
    setError('');
    const result = getLocalSecurityQuestion(email);
    if (!result.exists) {
      setError(RECORDS_MISMATCH_MESSAGE);
      return;
    }
    if (!result.hasQuestion) {
      setForgotStep('unavailable');
      return;
    }
    setForgotQuestionText(result.question);
    setForgotAnswerInput('');
    setForgotStep('question');
  }

  async function handleForgotAnswerSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const ok = await verifyLocalSecurityAnswer(email, forgotAnswerInput);
      if (!ok) {
        setError(RECORDS_MISMATCH_MESSAGE);
        return;
      }
      setNewPassword('');
      setConfirmNewPassword('');
      setForgotStep('newPassword');
    } finally {
      setBusy(false);
    }
  }

  async function handleSetNewPasswordSubmit(event) {
    event.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await resetLocalPassword(email, forgotAnswerInput, newPassword);
      setPassword('');
      setResetSuccessMessage('Password updated. Please sign in with your new password.');
      exitForgotMode();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  function enterForgotMode() {
    setMode('forgot');
    setError('');
    setResetSent(false);
    setResetSuccessMessage('');
    setForgotStep('email');
    setForgotAnswerInput('');
    setNewPassword('');
    setConfirmNewPassword('');
    setCloudResetStep('email');
    setCloudResetCode('');
  }

  function exitForgotMode() {
    setMode('login');
    setError('');
    setResetSent(false);
    setForgotStep('email');
    setCloudResetStep('email');
  }

  function renderLocalForgotFlow() {
    if (forgotStep === 'unavailable') {
      return (
        <div className="auth-form">
          <div className="auth-error">
            Password reset is not available for this account because it was created before security questions were added.
            Please contact support or create a new account.
          </div>
          <div className="auth-options">
            <button type="button" onClick={exitForgotMode}>Back to login</button>
          </div>
        </div>
      );
    }

    if (forgotStep === 'question') {
      return (
        <form onSubmit={handleForgotAnswerSubmit} className="auth-form">
          <p className="auth-security-question">{forgotQuestionText}</p>
          <label className="input-shell">
            <ShieldQuestion size={18} />
            <input
              type="text"
              placeholder="Your answer"
              value={forgotAnswerInput}
              onChange={(event) => setForgotAnswerInput(event.target.value)}
              required
            />
          </label>

          {error ? <div className="auth-error">{error}</div> : null}

          <button className="primary-button auth-submit" type="submit" disabled={busy}>
            <ShieldQuestion size={18} />
            <span>{busy ? 'Checking…' : 'Verify answer'}</span>
          </button>

          <div className="auth-options">
            <button type="button" onClick={exitForgotMode}>Back to login</button>
          </div>
        </form>
      );
    }

    if (forgotStep === 'newPassword') {
      return (
        <form onSubmit={handleSetNewPasswordSubmit} className="auth-form">
          <label className="input-shell">
            <Lock size={18} />
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="New password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={6}
              required
            />
            <button type="button" className="icon-button" onClick={() => setShowPassword((current) => !current)} aria-label="Toggle password visibility">
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </label>

          <label className="input-shell">
            <Lock size={18} />
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="Confirm new password"
              value={confirmNewPassword}
              onChange={(event) => setConfirmNewPassword(event.target.value)}
              minLength={6}
              required
            />
          </label>

          {error ? <div className="auth-error">{error}</div> : null}

          <button className="primary-button auth-submit" type="submit" disabled={busy}>
            <Lock size={18} />
            <span>{busy ? 'Saving…' : 'Set new password'}</span>
          </button>

          <div className="auth-options">
            <button type="button" onClick={exitForgotMode}>Back to login</button>
          </div>
        </form>
      );
    }

    return (
      <form onSubmit={handleForgotEmailSubmit} className="auth-form">
        <label className="input-shell">
          <Mail size={18} />
          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>

        {error ? <div className="auth-error">{error}</div> : null}

        <button className="primary-button auth-submit" type="submit">
          <ShieldQuestion size={18} />
          <span>Continue</span>
        </button>

        <div className="auth-options">
          <button type="button" onClick={exitForgotMode}>Back to login</button>
        </div>
      </form>
    );
  }

  return (
    <main className={`auth-page auth-page-reference auth-transition-shell auth-mode-${mode}`}>
      <div className="auth-backdrop" />
      <div className="auth-art-mosaic" aria-hidden="true">
        {Array.from({ length: 20 }).map((_, index) => <span key={index} />)}
      </div>
      <div className="auth-v5-stage">
      <aside className="auth-v5-panel auth-v5-panel-signin" aria-hidden={mode !== 'login'}>
        <NexoraWordmark className="auth-brand-wordmark" />
        <h2>Welcome back.</h2>
        <p>Pick up exactly where you left off, across every screen.</p>
        <button type="button" onClick={() => { setMode('signup'); setError(''); }}>Create account</button>
      </aside>
      <aside className="auth-v5-panel auth-v5-panel-signup" aria-hidden={mode !== 'signup'}>
        <NexoraWordmark className="auth-brand-wordmark" />
        <h2>Make it yours.</h2>
        <p>Create your account and keep your library connected everywhere.</p>
        <button type="button" onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
      </aside>
      <section className="auth-panel onboarding-panel auth-v5-form-panel">
        <div>
          <h1>{mode === 'login' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : mode === 'otp' ? 'Verify your email' : 'Reset your password'}</h1>
          <p>
            {mode === 'forgot'
              ? isCloudAuthEnabled
                ? cloudResetStep === 'code'
                  ? 'Enter the 6-digit code we emailed you, then choose a new password.'
                  : 'Enter your account email and we will send you a 6-digit reset code.'
                : isLocalAuthEnabled
                  ? 'Verify your identity locally on this device to set a new password. No email is sent.'
                  : 'Cloud sign-in is unavailable in this build.'
              : mode === 'signup'
                ? 'Create your Nexora account to keep your experience connected.'
                : isCloudAuthEnabled
                ? 'Sign in to continue watching across all your devices.'
                : isLocalAuthEnabled
                  ? 'Sign in to continue watching on this device.'
                  : 'This build is missing its secure cloud configuration. Install an official Nexora release.'}
          </p>
        </div>

        {mode === 'otp' ? (
          <form onSubmit={handleOtpSubmit} className="auth-form otp-form">
            <p className="auth-otp-label">Verify your email</p>
            <p className="auth-otp-copy">{otpMessage || `We sent a 6-digit verification code to ${maskEmail(email)}.`}</p>
            <div className={`auth-otp-grid auth-otp-${otpFeedback}`} role="group" aria-label="Email verification code">
              {otp.map((digit, index) => (
                <input
                  autoFocus={index === otpIndex}
                  key={index}
                  aria-label={`Verification digit ${index + 1}`}
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  maxLength={1}
                  value={digit}
                  onChange={(event) => { updateOtp(index, event.target.value); if (event.target.value && index < 5) event.currentTarget.nextElementSibling?.focus(); }}
                  onKeyDown={(event) => {
                    const fields = event.currentTarget.parentElement?.querySelectorAll('input');
                    if (event.key === 'Backspace' && !otp[index] && index > 0) { setOtpIndex(index - 1); fields?.[index - 1]?.focus(); }
                    if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); setOtpIndex(index - 1); fields?.[index - 1]?.focus(); }
                    if (event.key === 'ArrowRight' && index < 5) { event.preventDefault(); setOtpIndex(index + 1); fields?.[index + 1]?.focus(); }
                  }}
                  onPaste={(event) => {
                    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                    const fields = event.currentTarget.parentElement?.querySelectorAll('input');
                    if (pasted.length > 0) { event.preventDefault(); const start = index; const next = [...otp]; pasted.slice(0, 6 - start).split('').forEach((value, offset) => { next[start + offset] = value; }); setOtp(next); setOtpFeedback('idle'); const focusIndex = Math.min(5, start + pasted.length); setOtpIndex(focusIndex); fields?.[focusIndex]?.focus(); }
                  }}
                />
              ))}
            </div>
            {otpFeedback === 'success' ? <div className="auth-otp-success-mark" role="status" aria-live="polite">✓ <span>Email verified</span></div> : null}
            {error ? <div className="auth-error" role="alert">{error}</div> : null}
            <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify email'}</button>
            <div className="auth-options">
              <button type="button" onClick={resendOtp} disabled={busy || otpCooldown > 0}>{otpCooldown > 0 ? `Resend code in ${otpCooldown}s` : 'Resend code'}</button>
              <button type="button" onClick={() => { setMode('signup'); setError(''); }}>Change email</button>
            </div>
          </form>
        ) : mode === 'forgot' ? (
          isCloudAuthEnabled ? (
            cloudResetStep === 'code' ? (
              <form onSubmit={handleCloudResetCodeSubmit} className="auth-form">
                <label className="input-shell">
                  <ShieldQuestion size={18} />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="6-digit code from your email"
                    value={cloudResetCode}
                    onChange={(event) => setCloudResetCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    required
                  />
                </label>

                <label className="input-shell">
                  <Lock size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="New password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={6}
                    required
                  />
                  <button type="button" className="icon-button" onClick={() => setShowPassword((current) => !current)} aria-label="Toggle password visibility">
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </label>

                <label className="input-shell">
                  <Lock size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Confirm new password"
                    value={confirmNewPassword}
                    onChange={(event) => setConfirmNewPassword(event.target.value)}
                    minLength={6}
                    required
                  />
                </label>

                {error ? <div className="auth-error">{error}</div> : null}

                <button className="primary-button auth-submit" type="submit" disabled={busy}>
                  <Lock size={18} />
                  <span>{busy ? 'Saving…' : 'Set new password'}</span>
                </button>

                <div className="auth-options">
                  <button type="button" onClick={() => setCloudResetStep('email')}>Didn't get a code? Resend</button>
                  <button type="button" onClick={exitForgotMode}>Back to login</button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetSubmit} className="auth-form">
                <label className="input-shell">
                  <Mail size={18} />
                  <input
                    type="email"
                    placeholder="Email address"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </label>

                {resetSent ? (
                  <div className="auth-success auth-reset-guidance">
                    <span>If an account exists in the current Nexora service, a 6-digit code is on its way.</span>
                    <span>Accounts created in an earlier beta were not transferred. Create the account again before requesting a reset.</span>
                    <button
                      type="button"
                      className="auth-inline-action"
                      onClick={() => {
                        setMode('signup');
                        setResetSent(false);
                        setCloudResetStep('email');
                        setError('');
                      }}
                    >
                      Create account
                    </button>
                  </div>
                ) : null}

                {error ? <div className="auth-error">{error}</div> : null}

                <button className="primary-button auth-submit" type="submit" disabled={busy}>
                  <Mail size={18} />
                  <span>{busy ? 'Sending…' : 'Send reset code'}</span>
                </button>

                <div className="auth-options">
                  <button type="button" onClick={exitForgotMode}>Back to login</button>
                </div>
              </form>
            )
          ) : renderLocalForgotFlow()
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            {mode === 'signup' ? (
              <>
                <div className="auth-field">
                  <label htmlFor="auth-display-name">Name</label>
                  <div className="input-shell"><UserPlus size={18} /><input id="auth-display-name" type="text" value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" required /></div>
                </div>
              </>
            ) : null}

            <div className="auth-field">
              <label htmlFor="auth-email">Email address</label>
              <div className="input-shell">
                <Mail size={18} />
                <input id="auth-email" name="email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" autoFocus={mode === 'login' && !rememberedEmail} required />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <div className="input-shell">
                <Lock size={18} />
                <input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} autoFocus={mode === 'login' && Boolean(rememberedEmail)} minLength={6} required />
                <button type="button" className="icon-button" onClick={() => setShowPassword((current) => !current)} aria-label="Toggle password visibility">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </div>
            </div>

            {mode === 'signup' ? <div className="auth-field">
              <label htmlFor="auth-confirm-password">Confirm password</label>
              <div className="input-shell"><Lock size={18} /><input id="auth-confirm-password" type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={6} required /><button type="button" className="icon-button" onClick={() => setShowPassword((current) => !current)} aria-label="Toggle password visibility">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
            </div> : null}

            {mode === 'signup' && isLocalAuthEnabled ? (
              <>
                <label className="input-shell">
                  <ShieldQuestion size={18} />
                  <select
                    value={securityQuestion}
                    onChange={(event) => setSecurityQuestion(event.target.value)}
                    required
                  >
                    {SECURITY_QUESTIONS.map((question) => (
                      <option key={question} value={question}>{question}</option>
                    ))}
                  </select>
                </label>
                <label className="input-shell">
                  <ShieldQuestion size={18} />
                  <input
                    type="text"
                    placeholder="Your answer"
                    value={securityAnswer}
                    onChange={(event) => setSecurityAnswer(event.target.value)}
                    required
                  />
                </label>
              </>
            ) : null}

            <div className="auth-options">
              {mode === 'login' ? <label className="checkbox-line">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span>Remember me</span>
              </label> : <span />}
              {mode === 'login' ? (
                <button type="button" onClick={enterForgotMode}>Forgot password?</button>
              ) : null}
            </div>

            {mode === 'login' && resetSuccessMessage ? (
              <div className="auth-success" role="status" aria-live="polite">{resetSuccessMessage}</div>
            ) : null}

            {error ? (
              <div className="auth-error" role="alert" aria-live="assertive">
                {error}
                {noAccountFound ? (
                  <button type="button" className="auth-error-action" onClick={() => { setMode('signup'); setError(''); setNoAccountFound(false); }}>
                    Create an account with this email
                  </button>
                ) : null}
              </div>
            ) : null}

            <button className="primary-button auth-submit" type="submit" aria-busy={busy} disabled={busy || (!isCloudAuthEnabled && !isLocalAuthEnabled)}>
              {busy ? <LoaderCircle size={18} className="auth-submit-spinner" aria-hidden="true" /> : mode === 'signup' ? <UserPlus size={18} /> : null}
              <span>{busy ? 'Please wait' : mode === 'login' ? 'Sign In' : 'Sign Up'}</span>
            </button>
            <div className="auth-account-switch">
              <span>{mode === 'login' ? "Don't have an account?" : 'Already have an account?'}</span>
              <button type="button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
                {mode === 'login' ? 'Create account' : 'Sign in'}
              </button>
            </div>
            <p className="auth-panel-note">
              <Lock size={13} aria-hidden="true" />
              Secure sign-in for your Nexora library
            </p>
          </form>
        )}
      </section>
      </div>
    </main>
  );
}
