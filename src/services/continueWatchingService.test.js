import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldResumeContinueWatching } from './continueWatchingService.js';

test('Continue Watching resumes an exact Series episode instead of opening the first episode', () => {
  assert.equal(shouldResumeContinueWatching({
    type: 'series',
    mediaType: 'episode',
    seriesId: 'breaking-bad',
    seasonNumber: 2,
    episodeNumber: 7,
  }), true);
  assert.equal(shouldResumeContinueWatching({ type: 'series', title: 'Breaking Bad' }), false);
  assert.equal(shouldResumeContinueWatching({ type: 'movie' }), false);
});
