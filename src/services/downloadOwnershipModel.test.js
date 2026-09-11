import test from 'node:test';
import assert from 'node:assert/strict';
import { belongsToDownloadScope, getDownloadIdentityKey } from './downloadOwnershipModel.js';

const base = { accountId: 'acct', profileId: 'secondary', sourceId: 'source-b', id: 'd1' };

test('isolates records by account and profile', () => {
  assert.equal(belongsToDownloadScope(base, { accountId: 'acct', profileId: 'secondary' }), true);
  assert.equal(belongsToDownloadScope(base, { accountId: 'acct', profileId: 'main' }), false);
  assert.equal(belongsToDownloadScope(base, { accountId: 'other', profileId: 'secondary' }), false);
});

test('keeps same media/download ids distinct across sources and owners', () => {
  assert.notEqual(getDownloadIdentityKey(base), getDownloadIdentityKey({ ...base, sourceId: 'source-a' }));
  assert.notEqual(getDownloadIdentityKey(base), getDownloadIdentityKey({ ...base, profileId: 'main' }));
});
