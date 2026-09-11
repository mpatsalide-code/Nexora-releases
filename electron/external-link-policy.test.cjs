const assert = require('node:assert/strict');
const test = require('node:test');

function isAllowedExternalUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(String(value || '')).protocol); } catch { return false; }
}

test('external link policy allows only HTTP and HTTPS', () => {
  assert.equal(isAllowedExternalUrl('https://nexora-player.xyz'), true);
  assert.equal(isAllowedExternalUrl('http://example.com'), true);
  assert.equal(isAllowedExternalUrl('file:///tmp/test'), false);
  assert.equal(isAllowedExternalUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedExternalUrl('data:text/html,hi'), false);
  assert.equal(isAllowedExternalUrl('nexora://auth/recovery'), false);
});
