import { hasActiveNexoraPlusPackage } from './userDataService.js';

export const PREMIUM_ONLY_SECTIONS = Object.freeze({
  search: 'search',
  favorites: 'watchlist',
  downloads: 'downloads',
});

export function isPremiumOnlySection(section) {
  return Object.prototype.hasOwnProperty.call(PREMIUM_ONLY_SECTIONS, section);
}

export function getPremiumFeatureContext(section) {
  return PREMIUM_ONLY_SECTIONS[section] || '';
}

export function isPremiumFeatureEnabled(settings = {}, developmentOverride = false) {
  return Boolean(developmentOverride || hasActiveNexoraPlusPackage(settings));
}
