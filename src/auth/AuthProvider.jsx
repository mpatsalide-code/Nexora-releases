import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { getFreshSupabaseAccessToken } from './sessionToken.js';

const AuthContext = createContext(null);
const LOCAL_ACCOUNTS_KEY = 'nexora:local-accounts';
const LOCAL_SESSION_KEY = 'nexora:local-session';
const REMEMBER_EMAIL_KEY = 'nexora:remember-email';
const PASSWORD_ITERATIONS = 180000;
const RECORDS_MISMATCH_MESSAGE = "The information provided doesn't match our records.";
const LOCAL_AUTH_ENABLED = import.meta.env.DEV && import.meta.env.VITE_ALLOW_LOCAL_AUTH === 'true';
const AUTH_CONFIGURATION_ERROR = 'Cloud sign-in is not configured for this build. Please install an official Nexora release.';

export const SECURITY_QUESTIONS = [
  "What is your pet's name?",
  'What city were you born in?',
  'What is your favorite movie?',
  "What was your childhood best friend's name?",
  'What is the name of your first school?',
];

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizeSecurityAnswer(answer) {
  return String(answer || '').trim().toLowerCase();
}

function getLocalSessionUser() {
  try {
    const session = JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY) || globalThis.sessionStorage.getItem(LOCAL_SESSION_KEY));
    return session?.user || null;
  } catch {
    return null;
  }
}

function getLocalAccounts() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveLocalAccounts(accounts) {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

function makeLocalUser(email) {
  const normalizedEmail = normalizeEmail(email);
  return {
    id: `local-user:${normalizedEmail}`,
    email: normalizedEmail,
    user_metadata: {
      display_name: normalizedEmail.split('@')[0] || 'Nexora User',
    },
  };
}

function bytesToBase64(bytes) {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return globalThis.btoa(binary);
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

async function hashPassword(password, salt) {
  const encoder = new globalThis.TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations: PASSWORD_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return bytesToBase64(new Uint8Array(derivedBits));
}

function saveLocalSession(user, rememberMe) {
  const payload = JSON.stringify({ user, savedAt: new Date().toISOString() });
  globalThis.sessionStorage.setItem(LOCAL_SESSION_KEY, payload);
  if (rememberMe) {
    localStorage.setItem(LOCAL_SESSION_KEY, payload);
  } else {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribed = false;

    async function loadSession() {
      if (!isSupabaseConfigured || !supabase) {
        localStorage.removeItem('nexora:demo-user');
        const localUser = LOCAL_AUTH_ENABLED ? getLocalSessionUser() : null;
        if (!unsubscribed) {
          setUser(localUser);
          setLoading(false);
        }
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!unsubscribed) {
        setSession(data.session);
        setUser(data.session?.user ?? null);
        setLoading(false);
      }
    }

    loadSession();

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        unsubscribed = true;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
    });

    return () => {
      unsubscribed = true;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async ({ email, password, rememberMe }) => {
    const normalizedEmail = normalizeEmail(email);

    if (!isSupabaseConfigured || !supabase) {
      if (!LOCAL_AUTH_ENABLED) throw new Error(AUTH_CONFIGURATION_ERROR);
      const account = getLocalAccounts()[normalizedEmail];
      if (!account) {
        const error = new Error('No Nexora account exists for this email yet.');
        error.code = 'NO_ACCOUNT';
        throw error;
      }

      const passwordHash = await hashPassword(password, account.salt);
      if (passwordHash !== account.passwordHash) {
        throw new Error('Incorrect password. Please try again.');
      }

      if (rememberMe) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }

      const localUser = makeLocalUser(normalizedEmail);
      saveLocalSession(localUser, rememberMe);
      setUser(localUser);
      return { user: localUser };
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
    if (error) throw error;

    if (rememberMe) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }

    return data;
  }, []);

  const signUp = useCallback(async ({ email, password, rememberMe, displayName, securityQuestion, securityAnswer }) => {
    const normalizedEmail = normalizeEmail(email);

    if (!isSupabaseConfigured || !supabase) {
      if (!LOCAL_AUTH_ENABLED) throw new Error(AUTH_CONFIGURATION_ERROR);
      const accounts = getLocalAccounts();
      if (accounts[normalizedEmail]) {
        throw new Error('A Nexora account already exists for this email. Login instead.');
      }

      if (!SECURITY_QUESTIONS.includes(securityQuestion)) {
        throw new Error('Please choose a security question.');
      }
      const normalizedAnswer = normalizeSecurityAnswer(securityAnswer);
      if (!normalizedAnswer) {
        throw new Error('Please answer your security question.');
      }

      const salt = randomSalt();
      const securitySalt = randomSalt();
      accounts[normalizedEmail] = {
        email: normalizedEmail,
        salt,
        passwordHash: await hashPassword(password, salt),
        securityQuestion,
        securitySalt,
        securityAnswerHash: await hashPassword(normalizedAnswer, securitySalt),
        createdAt: new Date().toISOString(),
      };
      saveLocalAccounts(accounts);

      if (rememberMe) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
      }

      const localUser = makeLocalUser(normalizedEmail);
      saveLocalSession(localUser, rememberMe);
      setUser(localUser);
      return { user: localUser };
    }

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: { data: { display_name: String(displayName || '').trim().slice(0, 120) } },
    });
    if (error) throw error;

    if (rememberMe) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
    }

    return data;
  }, []);

  const verifySignupOtp = useCallback(async (email, token) => {
    if (!isSupabaseConfigured || !supabase) throw new Error(AUTH_CONFIGURATION_ERROR);
    const { data, error } = await supabase.auth.verifyOtp({
      email: normalizeEmail(email),
      token: String(token || '').replace(/\D/g, '').slice(0, 6),
      type: 'signup',
    });
    if (error) throw error;
    return data;
  }, []);

  const resendSignupOtp = useCallback(async (email) => {
    if (!isSupabaseConfigured || !supabase) throw new Error(AUTH_CONFIGURATION_ERROR);
    const { data, error } = await supabase.auth.resend({ email: normalizeEmail(email), type: 'signup' });
    if (error) throw error;
    return data;
  }, []);

  const resetPassword = useCallback(async (email) => {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      throw new Error('Enter your email address first.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Password reset requires cloud sign-in, which is not configured for this build.');
    }

    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail);
    if (error) throw error;
  }, []);

  // Second step of the cloud reset flow: exchange the 6-digit recovery code
  // emailed to the user for a recovery session, then set the new password
  // on it.
  const confirmPasswordReset = useCallback(async (email, code, newPassword) => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Password reset requires cloud sign-in, which is not configured for this build.');
    }
    const normalizedEmail = normalizeEmail(email);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token: String(code || '').trim(),
      type: 'recovery',
    });
    if (verifyError) throw verifyError;

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) throw updateError;
  }, []);

  // Local (non-cloud) accounts have no email backend to send a reset link
  // through, so password reset instead verifies a locally-stored security
  // question/answer and lets the user set a new password in-app.
  const getLocalSecurityQuestion = useCallback((email) => {
    if (!LOCAL_AUTH_ENABLED) {
      return { exists: false, hasQuestion: false, question: '' };
    }
    const normalizedEmail = normalizeEmail(email);
    const account = getLocalAccounts()[normalizedEmail];
    if (!account) {
      return { exists: false, hasQuestion: false, question: '' };
    }
    return {
      exists: true,
      hasQuestion: Boolean(account.securityQuestion && account.securityAnswerHash && account.securitySalt),
      question: account.securityQuestion || '',
    };
  }, []);

  const verifyLocalSecurityAnswer = useCallback(async (email, answer) => {
    if (!LOCAL_AUTH_ENABLED) return false;
    const normalizedEmail = normalizeEmail(email);
    const account = getLocalAccounts()[normalizedEmail];
    if (!account?.securityAnswerHash || !account?.securitySalt) return false;
    const answerHash = await hashPassword(normalizeSecurityAnswer(answer), account.securitySalt);
    return answerHash === account.securityAnswerHash;
  }, []);

  const resetLocalPassword = useCallback(async (email, answer, newPassword) => {
    if (!LOCAL_AUTH_ENABLED) throw new Error(AUTH_CONFIGURATION_ERROR);
    const normalizedEmail = normalizeEmail(email);
    const accounts = getLocalAccounts();
    const account = accounts[normalizedEmail];
    if (!account?.securityAnswerHash || !account?.securitySalt) {
      throw new Error(RECORDS_MISMATCH_MESSAGE);
    }

    const answerHash = await hashPassword(normalizeSecurityAnswer(answer), account.securitySalt);
    if (answerHash !== account.securityAnswerHash) {
      throw new Error(RECORDS_MISMATCH_MESSAGE);
    }

    const newSalt = randomSalt();
    accounts[normalizedEmail] = {
      ...account,
      salt: newSalt,
      passwordHash: await hashPassword(newPassword, newSalt),
    };
    saveLocalAccounts(accounts);
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    globalThis.sessionStorage.removeItem(LOCAL_SESSION_KEY);
    localStorage.removeItem('nexora:demo-user');
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
  }, []);

  // Callers that are about to make an authenticated request (e.g. the
  // checkout endpoint) should call this instead of reading `session` from
  // context directly. `session` in state is a cache kept in sync by
  // onAuthStateChange — fine for rendering, but not something to trust at
  // the exact instant a token is sent over the wire. This fetches the
  // current session fresh and force-refreshes it if it's expired or about
  // to expire, so the token handed to the caller is always valid.
  const getFreshAccessToken = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return null;
    return getFreshSupabaseAccessToken(supabase);
  }, []);

  const value = useMemo(
    () => ({
      user,
      session,
      loading,
      isCloudAuthEnabled: isSupabaseConfigured,
      isLocalAuthEnabled: LOCAL_AUTH_ENABLED,
      rememberedEmail: localStorage.getItem(REMEMBER_EMAIL_KEY) || '',
      signIn,
      signUp,
      verifySignupOtp,
      resendSignupOtp,
      signOut,
      resetPassword,
      confirmPasswordReset,
      getLocalSecurityQuestion,
      verifyLocalSecurityAnswer,
      resetLocalPassword,
      getFreshAccessToken,
    }),
    [
      user,
      session,
      loading,
      signIn,
      signOut,
      signUp,
      verifySignupOtp,
      resendSignupOtp,
      resetPassword,
      confirmPasswordReset,
      getLocalSecurityQuestion,
      verifyLocalSecurityAnswer,
      resetLocalPassword,
      getFreshAccessToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
