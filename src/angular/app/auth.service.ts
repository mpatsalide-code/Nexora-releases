import { Injectable, signal } from '@angular/core';

const LOCAL_ACCOUNTS_KEY = 'nexora:local-accounts';
const LOCAL_SESSION_KEY = 'nexora:local-session';
const REMEMBER_EMAIL_KEY = 'nexora:remember-email';
const PASSWORD_ITERATIONS = 180000;

function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

function getLocalAccounts(): Record<string, any> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function saveLocalAccounts(accounts: Record<string, any>) {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

function makeLocalUser(email: string) {
  const normalizedEmail = normalizeEmail(email);
  return {
    id: `local-user:${normalizedEmail}`,
    email: normalizedEmail,
    user_metadata: {
      display_name: normalizedEmail.split('@')[0] || 'Nexora User',
    },
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return globalThis.btoa(binary);
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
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

function saveLocalSession(user: any, rememberMe: boolean) {
  const payload = JSON.stringify({ user, savedAt: new Date().toISOString() });
  sessionStorage.setItem(LOCAL_SESSION_KEY, payload);
  if (rememberMe) {
    localStorage.setItem(LOCAL_SESSION_KEY, payload);
  } else {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }
}

function getLocalSessionUser() {
  try {
    const session = JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY) || sessionStorage.getItem(LOCAL_SESSION_KEY) || 'null');
    return session?.user || null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<any | null>(null);
  readonly loading = signal(true);
  readonly rememberedEmail = localStorage.getItem(REMEMBER_EMAIL_KEY) || '';

  async init() {
    this.user.set(getLocalSessionUser());
    this.loading.set(false);
  }

  continueAsLocalProfile(email = 'profile@nexora.local') {
    const localUser = makeLocalUser(email);
    saveLocalSession(localUser, true);
    this.user.set(localUser);
  }

  async signIn(email: string, password: string, rememberMe: boolean) {
    const normalizedEmail = normalizeEmail(email);
    if (rememberMe) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }

    const account = getLocalAccounts()[normalizedEmail];
    if (!account) throw new Error('No Nexora account exists for this email. Create an account first.');
    const passwordHash = await hashPassword(password, account.salt);
    if (passwordHash !== account.passwordHash) throw new Error('Incorrect password. Please try again.');

    const localUser = makeLocalUser(normalizedEmail);
    saveLocalSession(localUser, rememberMe);
    this.user.set(localUser);
  }

  async signUp(email: string, password: string, rememberMe: boolean) {
    const normalizedEmail = normalizeEmail(email);
    const accounts = getLocalAccounts();
    if (accounts[normalizedEmail]) throw new Error('A Nexora account already exists for this email. Login instead.');

    const salt = randomSalt();
    accounts[normalizedEmail] = {
      email: normalizedEmail,
      salt,
      passwordHash: await hashPassword(password, salt),
      createdAt: new Date().toISOString(),
    };
    saveLocalAccounts(accounts);

    const localUser = makeLocalUser(normalizedEmail);
    saveLocalSession(localUser, rememberMe);
    this.user.set(localUser);
  }

  async signOut() {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    sessionStorage.removeItem(LOCAL_SESSION_KEY);
    this.user.set(null);
  }
}
