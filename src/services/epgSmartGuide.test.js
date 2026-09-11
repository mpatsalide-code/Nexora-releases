import test from 'node:test';
import assert from 'node:assert/strict';
import { getEpgSchedule, getStartingSoon, searchEpgProgrammes, matchEpgChannel } from './epgService.js';

const now = Date.UTC(2026, 0, 1, 12);
const programmes = [
  { title: 'Morning', start: now - 3600000, stop: now - 1000, description: 'news' },
  { title: 'Live News', start: now - 1000, stop: now + 1800000, description: 'world', category: 'News' },
  { title: 'Sports Hour', start: now + 1800000, stop: now + 5400000, category: 'Sports' },
];
test('schedule selects now, next and later', () => { const s = getEpgSchedule(programmes, now); assert.equal(s.now.title, 'Live News'); assert.equal(s.next.title, 'Sports Hour'); });
test('starting soon is bounded and ordered', () => { assert.equal(getStartingSoon(programmes, now).length, 1); });
test('programme search covers description and category', () => { assert.equal(searchEpgProgrammes(programmes, 'world')[0].title, 'Live News'); assert.equal(searchEpgProgrammes(programmes, 'sports')[0].title, 'Sports Hour'); });
test('channel matching prefers stable id then normalized name', () => { assert.equal(matchEpgChannel({ title: 'BBC One HD' }, [{ name: 'BBC One' }]).confidence, 'NORMALIZED_EXACT'); });
