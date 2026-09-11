const assert = require('node:assert/strict');
const test = require('node:test');
const {
  compareSemanticVersions,
  isApprovedGithubUrl,
  parseStableVersion,
  selectLatestGithubRelease,
  selectPlatformAsset,
} = require('./update-check.cjs');

const repository = {
  owner: 'mpatsalide-code',
  repo: 'Nexora-releases',
};

function release(overrides = {}) {
  return {
    tag_name: 'v0.1.10',
    name: 'Nexora v0.1.10',
    body: 'A safe update.',
    html_url: 'https://github.com/mpatsalide-code/Nexora-releases/releases/tag/v0.1.10',
    published_at: '2026-08-27T09:00:00Z',
    draft: false,
    prerelease: false,
    assets: [{
      name: 'Nexora-0.1.10-mac-arm64.dmg',
      size: 123,
      browser_download_url: 'https://github.com/mpatsalide-code/Nexora-releases/releases/download/v0.1.10/Nexora-0.1.10-mac-arm64.dmg',
    }],
    ...overrides,
  };
}

test('semantic versions compare numerically', () => {
  assert.equal(compareSemanticVersions('0.1.10', '0.1.9'), 1);
  assert.equal(compareSemanticVersions('0.2.0', '0.1.99'), 1);
  assert.equal(compareSemanticVersions('1.0.0', '0.9.9'), 1);
  assert.equal(compareSemanticVersions('0.1.9', '0.1.9'), 0);
  assert.deepEqual(parseStableVersion('v0.1.10'), [0, 1, 10]);
  assert.equal(parseStableVersion('release'), null);
});

test('0.1.19 update matrix handles upgrades, downgrades, and malformed versions', () => {
  for (const newer of ['0.1.20', '0.2.0', '1.0.0']) {
    assert.equal(compareSemanticVersions('0.1.19', newer), -1);
  }
  assert.equal(compareSemanticVersions('0.1.19', '0.1.19'), 0);
  assert.equal(compareSemanticVersions('0.1.19', '0.1.18'), 1);
  assert.equal(compareSemanticVersions('0.1.19', 'latest'), null);
});

test('same or older releases produce an up-to-date result', () => {
  const result = selectLatestGithubRelease(
    [release({ tag_name: 'v0.1.9' })],
    { currentVersion: '0.1.9', platform: 'darwin', architecture: 'arm64', ...repository },
  );
  assert.equal(result.status, 'current');
  assert.equal(result.version, '0.1.9');
});

test('newer stable release selects the compatible macOS asset', () => {
  const result = selectLatestGithubRelease(
    [release()],
    { currentVersion: '0.1.9', platform: 'darwin', architecture: 'arm64', ...repository },
  );
  assert.equal(result.status, 'available');
  assert.equal(result.version, '0.1.10');
  assert.equal(result.assetName, 'Nexora-0.1.10-mac-arm64.dmg');
  assert.match(result.downloadUrl, /releases\/download\/v0\.1\.10/);
});

test('draft, prerelease and malformed tags are ignored', () => {
  const result = selectLatestGithubRelease(
    [
      release({ tag_name: 'v99.0.0', draft: true }),
      release({ tag_name: 'v98.0.0', prerelease: true }),
      release({ tag_name: 'latest' }),
      release({ tag_name: 'v0.1.8' }),
    ],
    { currentVersion: '0.1.9', platform: 'darwin', architecture: 'arm64', ...repository },
  );
  assert.equal(result.status, 'current');
});

test('missing platform asset falls back to the verified release page', () => {
  const result = selectLatestGithubRelease(
    [release({ assets: [] })],
    { currentVersion: '0.1.9', platform: 'darwin', architecture: 'arm64', ...repository },
  );
  assert.equal(result.status, 'available');
  assert.equal(result.assetName, '');
  assert.equal(result.downloadUrl, result.releaseUrl);
});

test('platform asset selection never accepts an arbitrary URL', () => {
  const malicious = release({
    assets: [{
      name: 'Nexora-0.1.10-mac-arm64.dmg',
      size: 123,
      browser_download_url: 'https://evil.example/download.dmg',
    }],
  });
  assert.equal(selectPlatformAsset(malicious, { platform: 'darwin', architecture: 'arm64', ...repository }), null);
  assert.equal(isApprovedGithubUrl('http://github.com/mpatsalide-code/Nexora-releases/releases/tag/v0.1.10', repository), false);
  assert.equal(isApprovedGithubUrl('https://github.com/other/repo/releases/tag/v0.1.10', repository), false);
  assert.equal(isApprovedGithubUrl('https://github.com/mpatsalide-code/Nexora-releases/releases/tag/v0.1.10', repository), true);
});
