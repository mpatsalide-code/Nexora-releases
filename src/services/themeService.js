const THEME_STORAGE_KEY = 'nexora:theme';
const DEFAULT_THEME = 'classic';
const MASTER_LOGO_PATH = './assets/logos/nexora-wordmark-light.png';
const FALLBACK_LOGO_PATH = './assets/logos/nexora-wordmark-color.png';
const LEGACY_THEME_ALIASES = {
  purple: 'classic',
  blue: 'ocean',
};

function hexToRgb(hex = '') {
  const normalized = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(normalized)) {
    return { r: 168, g: 85, b: 247 };
  }
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(hexA, hexB, weight = 0.5) {
  const left = hexToRgb(hexA);
  const right = hexToRgb(hexB);
  const mix = (a, b) => Math.round((a * (1 - weight)) + (b * weight));
  return `#${[mix(left.r, right.r), mix(left.g, right.g), mix(left.b, right.b)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

export const NEXORA_THEME_OPTIONS = [
  {
    id: 'classic',
    displayName: 'Classic',
    accentColor: '#3157FF',
    secondaryColor: '#7353FF',
  },
  {
    id: 'ocean',
    displayName: 'Ocean',
    accentColor: '#00B7FF',
    secondaryColor: '#377DFF',
  },
  {
    id: 'forest',
    displayName: 'Forest',
    accentColor: '#2FA36B',
    secondaryColor: '#53CFA0',
  },
  {
    id: 'midnight',
    displayName: 'Midnight',
    accentColor: '#8FA3BF',
    secondaryColor: '#6478A8',
  },
].map((theme) => ({
  ...theme,
  logoPath: MASTER_LOGO_PATH,
  accentGlow: rgba(theme.accentColor, 0.55),
  accentSoft: rgba(theme.accentColor, 0.18),
  accentBorder: rgba(theme.accentColor, 0.32),
  accentAlt: mixHex(theme.accentColor, '#ffffff', 0.42),
  accentStrong: mixHex(theme.accentColor, '#0b1220', 0.34),
  accentHover: mixHex(theme.accentColor, '#ffffff', 0.14),
}));

export const NEXORA_THEMES = Object.fromEntries(
  NEXORA_THEME_OPTIONS.map((theme) => [theme.id, theme]),
);

export function getNexoraTheme(theme) {
  const normalizedKey = LEGACY_THEME_ALIASES[theme] || theme;
  return NEXORA_THEMES[normalizedKey] || NEXORA_THEMES[DEFAULT_THEME];
}

export function normalizeNexoraTheme(theme) {
  return getNexoraTheme(theme).id;
}

export function getStoredNexoraTheme() {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  return normalizeNexoraTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
}

export function saveStoredNexoraTheme(theme) {
  const nextTheme = normalizeNexoraTheme(theme);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  }
  return nextTheme;
}

export function applyNexoraTheme(theme) {
  const nextTheme = getNexoraTheme(theme);
  if (typeof document === 'undefined') return nextTheme.id;

  const root = document.documentElement;
  root.dataset.nexoraTheme = nextTheme.id;
  root.style.setProperty('--accent', nextTheme.accentColor);
  root.style.setProperty('--app-accent', nextTheme.accentColor);
  root.style.setProperty('--accent-2', nextTheme.accentStrong);
  root.style.setProperty('--accent-glow', nextTheme.accentGlow);
  root.style.setProperty('--accent-soft', nextTheme.accentSoft);
  root.style.setProperty('--accent-border', nextTheme.accentBorder);
  root.style.setProperty('--accent-alt', nextTheme.accentAlt);
  root.style.setProperty('--nx-color-primary', nextTheme.accentColor);
  root.style.setProperty('--nx-color-primary-hover', nextTheme.accentHover);
  root.style.setProperty('--nx-color-secondary', nextTheme.secondaryColor);
  root.style.setProperty('--nx-color-accent-soft', nextTheme.accentSoft);
  root.style.setProperty('--nx-color-border-active', nextTheme.accentBorder);
  root.style.setProperty('--nx-shadow-active', `inset 0 0 28px ${rgba(nextTheme.accentColor, 0.1)}`);
  root.style.setProperty('--nx-focus-ring', `0 0 0 3px ${rgba(nextTheme.accentColor, 0.2)}`);
  root.style.setProperty('--nx-accent-gradient', `linear-gradient(135deg, ${nextTheme.accentColor}, ${nextTheme.secondaryColor})`);
  return nextTheme.id;
}

export function getNexoraLogoPath(theme) {
  return getNexoraTheme(theme).logoPath || MASTER_LOGO_PATH;
}

export function getFallbackNexoraLogoPath() {
  return FALLBACK_LOGO_PATH;
}
