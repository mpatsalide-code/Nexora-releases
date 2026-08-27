const assert = require('node:assert/strict');
const test = require('node:test');
const { redactDiagnosticValue, redactText, redactUrl } = require('./diagnostic-redaction.cjs');

test('redacts Xtream path credentials while preserving stream identity', () => {
  const result = redactUrl('https://provider.example/live/demo-user/demo-pass/12345.ts');
  assert.doesNotMatch(result, /demo-user|demo-pass/);
  assert.match(result, /live\/.*redacted.*\/.*redacted.*\/12345\.ts/);
});

test('redacts URL userinfo and sensitive query parameters', () => {
  const result = redactUrl('https://alice:secret@example.com/player?username=alice&password=secret&id=44');
  assert.doesNotMatch(result, /alice|secret/);
  assert.match(result, /id=44/);
});

test('redacts an encoded provider URL nested inside a local proxy URL', () => {
  const providerUrl = 'https://provider.example/movie/user-one/pass-one/98.mp4';
  const proxyUrl = `http://127.0.0.1:4873/proxy?url=${encodeURIComponent(providerUrl)}`;
  const result = redactUrl(proxyUrl);
  assert.doesNotMatch(decodeURIComponent(result), /user-one|pass-one/);
  assert.match(decodeURIComponent(result), /98\.mp4/);
});

test('redacts URLs and query credentials from process stderr text', () => {
  const result = redactText('Failed https://provider.example/series/u1/p1/77.mkv?token=abc at input');
  assert.doesNotMatch(result, /\/u1\/p1\/|token=abc/);
  assert.match(result, /77\.mkv/);
});

test('redacts an Xtream credential even when stderr splits the URL mid-path', () => {
  const result = redactText('[input] opening /live/partial-user');
  assert.doesNotMatch(result, /partial-user/);
});

test('recursively redacts headers, nested errors, and diagnostic URLs', () => {
  const result = redactDiagnosticValue({
    sourceUrl: 'https://provider.example/live/u2/p2/66.ts',
    headers: { Authorization: 'Bearer secret', Referer: 'https://safe.example/' },
    nested: { password: 'secret', message: 'Request failed for /movie/u3/p3/55.mp4' },
  });
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /u2|p2|u3|p3|Bearer secret|"secret"/);
  assert.match(serialized, /safe\.example/);
});
