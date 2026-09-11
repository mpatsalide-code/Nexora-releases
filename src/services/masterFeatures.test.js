import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveProviderHealth, PROVIDER_HEALTH_STATES } from './providerHealth.js';
import { createDefaultProfile, getProfileSettings, migrateProfiles, removeProfile, removeProfileData, scopeCollection, switchProfile, withProfile } from './profileService.js';
import { chooseSubtitleTrack } from './subtitlePreferences.js';
import { getNextEpisode } from '../player/autoNext.js';

test('provider health derives only from observable signals', () => {
  assert.equal(deriveProviderHealth({ catalogOk: true, epgOk: true, liveOk: true }), PROVIDER_HEALTH_STATES.HEALTHY);
  assert.equal(deriveProviderHealth({ catalogOk: false, epgOk: true }), PROVIDER_HEALTH_STATES.DEGRADED);
  assert.equal(deriveProviderHealth({ catalogOk: false, epgOk: false }), PROVIDER_HEALTH_STATES.UNAVAILABLE);
});
test('profile migration is idempotent and protects default profile', () => {
  const migrated = migrateProfiles({ favorites: ['x'] });
  assert.equal(migrated.profiles[0].profileId, 'default');
  assert.equal(migrateProfiles(migrated), migrated);
  assert.equal(removeProfile(migrated.profiles, 'default').length, 1);
  assert.equal(createDefaultProfile().profileId, 'default');
});
test('profile-scoped collections stay isolated and missing active profile falls back', () => {
  const favorites = [withProfile({ id: 'a' }, 'a'), withProfile({ id: 'b' }, 'b')];
  assert.deepEqual(scopeCollection(favorites, 'a').map((item) => item.id), ['a']);
  assert.equal(switchProfile({ profiles: [createDefaultProfile()], activeProfileId: 'gone' }, 'gone').activeProfileId, 'default');
});
test('deleting a profile cleans only its profile data and preferences', () => {
  const data = { profiles: [createDefaultProfile(), { profileId: 'p-a' }, { profileId: 'p-b' }], activeProfileId: 'p-a', favorites: [{ id: 'a', profileId: 'p-a' }, { id: 'b', profileId: 'p-b' }], history: [{ id: 'ha', profileId: 'p-a' }, { id: 'hb', profileId: 'p-b' }], profilePreferences: { 'p-a': { autoNextEpisode: false }, 'p-b': { autoNextEpisode: true } } };
  const next = removeProfileData(data, 'p-a');
  assert.equal(next.activeProfileId, 'default');
  assert.deepEqual(next.favorites.map((item) => item.id), ['b']);
  assert.deepEqual(next.history.map((item) => item.id), ['hb']);
  assert.equal(next.profilePreferences['p-a'], undefined);
  assert.equal(next.profilePreferences['p-b'].autoNextEpisode, true);
});
test('profile-specific playback preferences resolve independently', () => {
  const settings = { activeProfileId: 'p-a', autoNextEpisode: false, profilePreferences: { 'p-a': { autoNextEpisode: false, subtitleLanguage: 'fr' }, 'p-b': { autoNextEpisode: true, subtitleLanguage: 'en' } } };
  assert.equal(getProfileSettings(settings, 'p-a').autoNextEpisode, false);
  assert.equal(getProfileSettings(settings, 'p-b').autoNextEpisode, true);
  assert.equal(getProfileSettings(settings, 'p-b').subtitleLanguage, 'en');
});
test('subtitle matching uses exact stable metadata', () => {
  assert.equal(chooseSubtitleTrack([{ language: 'en', label: 'English' }, { language: 'en-US' }], 'en').label, 'English');
  assert.equal(chooseSubtitleTrack([{ language: 'en-US' }], 'en'), null);
});
test('auto next resolves authoritative ordered episode identity', () => {
  const next = getNextEpisode([{ id: 'e2', seasonNumber: 1, episodeNumber: 2 }, { id: 'e1', seasonNumber: 1, episodeNumber: 1 }], { id: 'e1' });
  assert.equal(next.id, 'e2');
});
