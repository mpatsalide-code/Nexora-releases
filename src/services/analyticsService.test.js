import assert from 'node:assert/strict';
import test from 'node:test';
import { ANALYTICS_EVENTS, sanitizeAnalyticsProperties } from './analyticsService.js';
test('analytics event allowlist and safe properties are bounded', () => {
  assert.equal(ANALYTICS_EVENTS.has('playback_started'), true);
  assert.equal(ANALYTICS_EVENTS.has('arbitrary_click'), false);
  assert.deepEqual(sanitizeAnalyticsProperties({ content_type: 'movie', stream_url: 'secret', query: 'private', result_count_bucket: 3 }), { content_type: 'movie', result_count_bucket: '3' });
});
