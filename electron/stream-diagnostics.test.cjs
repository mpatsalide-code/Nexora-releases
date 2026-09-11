const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyMediaSignature, classifyHttp } = require('./stream-diagnostics.cjs');

test('classifies bounded media signatures without trusting content type', () => {
  assert.equal(classifyMediaSignature(Buffer.from('#EXTM3U\n#EXTINF:-1,Demo\nhttps://x')), 'VALID_HLS');
  assert.equal(classifyMediaSignature(Buffer.concat([Buffer.from([0x47]), Buffer.alloc(187)]), 'application/octet-stream'), 'VALID_MPEG_TS');
  assert.equal(classifyMediaSignature(Buffer.from('\0\0\0\x18ftypmp42'), 'application/octet-stream'), 'VALID_VIDEO');
  assert.equal(classifyMediaSignature(Buffer.from('<!doctype html><html>blocked</html>'), 'video/mp2t'), 'HTML_RESPONSE');
});

test('classifies provider HTTP failures explicitly', () => {
  assert.equal(classifyHttp(401, '', ''), 'HTTP_401');
  assert.equal(classifyHttp(458, '', ''), 'HTTP_458');
  assert.equal(classifyHttp(502, '', ''), 'HTTP_5XX');
  assert.equal(classifyHttp(200, 'application/json', '{"error":"denied"}'), 'JSON_PROVIDER_ERROR');
});
