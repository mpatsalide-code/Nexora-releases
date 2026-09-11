/* global Buffer */
const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
const { createFixtureServer } = require('./media-fixture-server.cjs');

function request(url, headers = {}) {
  return new Promise((resolve, reject) => http.get(url, { headers }, (res) => { const chunks = []; res.on('data', (chunk) => chunks.push(chunk)); res.on('end', () => resolve({ res, body: Buffer.concat(chunks) })); }).on('error', reject));
}

test('fixture serves throttled media and byte ranges', async () => {
  const fixture = createFixtureServer({ size: 1024 * 1024, throttleBytes: 32 * 1024 });
  const url = await fixture.listen();
  try {
    const first = await request(url);
    assert.equal(first.res.statusCode, 200);
    assert.equal(Number(first.res.headers['content-length']), fixture.media.length);
    const resumed = await request(url, { Range: 'bytes=65536-' });
    assert.equal(resumed.res.statusCode, 206);
    assert.equal(resumed.res.headers['content-range'], `bytes 65536-${fixture.media.length - 1}/${fixture.media.length}`);
    assert.deepEqual(resumed.body, fixture.media.subarray(65536));
    assert.equal(fixture.requests.filter((entry) => entry.status === 206).length, 1);
  } finally { await fixture.close(); }
});

test('fixture models unknown length and range-ignoring servers', async () => {
  const unknown = createFixtureServer({ size: 128 * 1024, unknownLength: true });
  const ignored = createFixtureServer({ size: 128 * 1024, ignoreRange: true });
  const unknownUrl = await unknown.listen(); const ignoredUrl = await ignored.listen();
  try {
    const unknownResponse = await request(unknownUrl);
    assert.equal(unknownResponse.res.headers['content-length'], undefined);
    const ignoredResponse = await request(ignoredUrl, { Range: 'bytes=10-' });
    assert.equal(ignoredResponse.res.statusCode, 200);
    assert.equal(ignored.requests.at(-1).range, 'bytes=10-');
  } finally { await unknown.close(); await ignored.close(); }
});
