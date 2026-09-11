import assert from 'node:assert/strict';
import test from 'node:test';
import { getDownloadStreamUrl } from './downloadSourceModel.js';

test('series downloads resolve provider URL from nested source item metadata', () => {
  assert.equal(getDownloadStreamUrl({ type: 'series', sourceItem: { playbackUrl: 'https://provider/episode.ts' } }), 'https://provider/episode.ts');
  assert.equal(getDownloadStreamUrl({ metadata: { streamUrl: 'https://provider/fallback.mkv' } }), 'https://provider/fallback.mkv');
});
