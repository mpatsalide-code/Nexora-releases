const assert = require('node:assert/strict');
const test = require('node:test');

const ChromecastClient = require('./chromecast-client.cjs');

test('preserves the HLS manifest MIME type sent by the renderer', () => {
  const media = ChromecastClient.toCastMedia({
    url: 'http://192.168.1.10:4873/proxy?url=encoded',
    contentType: 'application/vnd.apple.mpegurl',
  });

  assert.equal(media.contentType, 'application/vnd.apple.mpegurl');
});

test('includes title artwork without changing the stream type', () => {
  const media = ChromecastClient.toCastMedia({
    url: 'http://192.168.1.10:4873/video.mp4',
    contentType: 'video/mp4',
    cover: { title: 'Episode 4', url: 'https://example.com/poster.jpg' },
  });

  assert.equal(media.contentType, 'video/mp4');
  assert.equal(media.metadata.title, 'Episode 4');
  assert.deepEqual(media.metadata.images, [{ url: 'https://example.com/poster.jpg' }]);
});
