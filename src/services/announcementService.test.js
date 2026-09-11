import test from 'node:test';
import assert from 'node:assert/strict';
import { isAnnouncementActive } from './announcementService.js';
const now = Date.parse('2026-09-02T12:00:00Z');
test("What's New only accepts published active announcements", () => {
  assert.equal(isAnnouncementActive({ status: 'published', starts_at: '2026-09-01T00:00:00Z', ends_at: null }, now), true);
  assert.equal(isAnnouncementActive({ status: 'draft', starts_at: '2026-09-01T00:00:00Z' }, now), false);
  assert.equal(isAnnouncementActive({ status: 'published', starts_at: '2026-09-03T00:00:00Z' }, now), false);
  assert.equal(isAnnouncementActive({ status: 'published', starts_at: '2026-08-01T00:00:00Z', ends_at: '2026-09-01T00:00:00Z' }, now), false);
});
