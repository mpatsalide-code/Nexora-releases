const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');

test('fixture injection is explicitly guarded and production code keeps provider path', () => {
  const source = fs.readFileSync(require.resolve('./main.cjs'), 'utf8');
  assert.match(source, /!app\.isPackaged/);
  assert.match(source, /NEXORA_DOWNLOAD_FIXTURE/);
  assert.match(source, /test-fixture-\(movie\|series-s01e01\)/);
});
