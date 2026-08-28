import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createParentalPinRecord,
  isParentalRestrictedContent,
} from './userDataService.js';

const settings = {
  parentalControls: {
    pinHash: 'configured',
    pinSalt: 'salt',
    requirePinBeforePlayback: true,
    lockAdultCategories: true,
  },
};

test('offline content follows the same explicit parental restriction rules', () => {
  assert.equal(isParentalRestrictedContent({
    title: 'Explicit Movie',
    rating: '18',
    metadata: { offline: true },
  }, settings), true);
  assert.equal(isParentalRestrictedContent({
    title: 'Family Movie',
    rating: 'G',
    metadata: { offline: true },
  }, settings), false);
});

test('unknown provider metadata fails predictably without overblocking', () => {
  assert.equal(isParentalRestrictedContent({
    title: 'An Ordinary Movie',
    metadata: { offline: true },
  }, settings), false);
  assert.equal(isParentalRestrictedContent({
    title: 'Adult Collection',
    category: 'Adult',
  }, settings), true);
});

test('PIN records remain hash-based and do not contain the plaintext PIN', async () => {
  const record = await createParentalPinRecord('1234');
  assert.equal(record.pinHash.includes('1234'), false);
  assert.notEqual(record.pinSalt, '1234');
});
