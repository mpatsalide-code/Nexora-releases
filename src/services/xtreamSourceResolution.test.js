import test from 'node:test';
import assert from 'node:assert/strict';
import { extractXtreamCredentialsFromUrl } from './xtreamService.js';

test('Xtream URL extraction normalizes provider identity across URL variants', () => {
  const variants = [
    ' http://host/get.php?username=user&password=pass&type=m3u_plus&output=ts ',
    'http://host/get.php?password=pass&foo=bar&username=user&type=m3u_plus',
    'https://host:8080/get.php?username=user&password=pass&type=m3u_plus',
    'HTTP://HOST/get.php?USERNAME=user&PASSWORD=pass&type=m3u_plus',
    'http://host/get.php?username=user%2B1&password=p%40ss&type=m3u_plus',
  ];

  const results = variants.map(extractXtreamCredentialsFromUrl);
  assert.equal(results[0].serverUrl, 'http://host');
  assert.equal(results[1].serverUrl, 'http://host');
  assert.equal(results[2].serverUrl, 'https://host:8080');
  assert.equal(results[3].serverUrl, 'http://host');
  assert.equal(results[4].username, 'user+1');
  assert.equal(results[4].password, 'p@ss');
  assert.deepEqual(
    results.slice(0, 4).map((entry) => entry && entry.serverUrl),
    ['http://host', 'http://host', 'https://host:8080', 'http://host'],
  );
});

test('Xtream URL extraction never exposes a credential-bearing source URL', () => {
  const result = extractXtreamCredentialsFromUrl('http://host/get.php?username=user&password=pass&type=m3u_plus');
  assert.equal(result.serverUrl, 'http://host');
  assert.equal(Object.prototype.hasOwnProperty.call(result, 'sourceUrl'), false);
});
