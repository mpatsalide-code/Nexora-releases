import assert from 'node:assert/strict';
import test from 'node:test';
import { createProfile, createProfilePasswordRecord, hasProfilePassword, migrateProfiles, scopeCollection, switchProfile, verifyProfilePassword, withProfile } from './profileService.js';

test('profiles keep playlists isolated when switching', () => {
  const first = createProfile('Michael', 'blue', '2026-01-01T00:00:00.000Z');
  const second = createProfile('Guest', 'violet', '2026-01-01T00:00:00.000Z');
  const data = { profiles: [first, second], activeProfileId: first.profileId, playlists: [{ id: 'a', profileId: first.profileId }, { id: 'b', profileId: second.profileId }] };
  assert.deepEqual(scopeCollection(data.playlists, first.profileId), [{ id: 'a', profileId: first.profileId }]);
  assert.deepEqual(scopeCollection(data.playlists, switchProfile(data, second.profileId).activeProfileId), [{ id: 'b', profileId: second.profileId }]);
});

test('new profile has no inherited playlist and legacy data migrates once', () => {
  const migrated = migrateProfiles({ playlists: [{ id: 'legacy' }] });
  const profile = createProfile('Guest', 'teal', '2026-01-01T00:00:00.000Z');
  assert.deepEqual(scopeCollection(migrated.playlists, profile.profileId), []);
  assert.equal(scopeCollection(migrated.playlists, 'default')[0].id, 'legacy');
});

test('profile-owned collections retain explicit ownership markers', () => {
  assert.equal(withProfile({ id: 'favorite' }, 'profile-a').profileId, 'profile-a');
});

test('switching profiles exposes no cross-profile collection data', () => {
  const first = createProfile('First', 'blue', '2026-01-01T00:00:00.000Z');
  const second = createProfile('Second', 'violet', '2026-01-01T00:00:00.000Z');
  const data = {
    profiles: [first, second],
    activeProfileId: first.profileId,
    playlists: [{ id: 'source-a', profileId: first.profileId }, { id: 'source-b', profileId: second.profileId }],
    favorites: [{ id: 'fav-a', profileId: first.profileId }, { id: 'fav-b', profileId: second.profileId }],
    history: [{ id: 'hist-a', profileId: first.profileId }, { id: 'hist-b', profileId: second.profileId }],
    downloads: [{ id: 'download-a', profileId: first.profileId }, { id: 'download-b', profileId: second.profileId }],
  };
  const switched = switchProfile(data, second.profileId);
  for (const key of ['playlists', 'favorites', 'history', 'downloads']) {
    assert.deepEqual(scopeCollection(switched[key], switched.activeProfileId), switched[key].filter((item) => item.id.endsWith('-b')));
    if (key === 'playlists' || key === 'downloads') assert.equal(scopeCollection(switched[key], first.profileId).length, 1);
    else assert.equal(scopeCollection(switched[key], first.profileId).length, 0);
  }
});

test('a download started for a non-main profile stays out of Main downloads', () => {
  const main = createProfile('Main', 'blue', '2026-01-01T00:00:00.000Z');
  const guest = createProfile('Guest', 'violet', '2026-01-01T00:00:00.000Z');
  const downloads = [
    { id: 'account-main-movie', ownerId: 'account', profileId: main.profileId, mediaId: 'movie' },
    { id: 'account-guest-movie', ownerId: 'account', profileId: guest.profileId, mediaId: 'movie' },
  ];
  assert.deepEqual(scopeCollection(downloads, guest.profileId).map((item) => item.id), ['account-guest-movie']);
  assert.deepEqual(scopeCollection(downloads, main.profileId).map((item) => item.id), ['account-main-movie']);
});

test('profile avatar persists and password can be set, changed, and removed', async () => {
  const profile = createProfile('Secure guest', 'rose', '2026-01-01T00:00:00.000Z');
  assert.equal(profile.avatar, 'rose');
  const first = { ...profile, ...await createProfilePasswordRecord('first-pass') };
  assert.equal(hasProfilePassword(first), true);
  assert.equal(Object.prototype.hasOwnProperty.call(first, 'password'), false);
  assert.equal(await verifyProfilePassword(first, 'first-pass'), true);
  assert.equal(await verifyProfilePassword(first, 'wrong'), false);
  const changed = { ...first, ...await createProfilePasswordRecord('changed-pass') };
  assert.equal(await verifyProfilePassword(changed, 'first-pass'), false);
  assert.equal(await verifyProfilePassword(changed, 'changed-pass'), true);
  const removed = { ...changed }; delete removed.profilePasswordHash; delete removed.profilePasswordSalt;
  assert.equal(hasProfilePassword(removed), false);
  assert.equal(await verifyProfilePassword(removed, 'anything'), true);
});
