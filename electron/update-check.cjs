const STABLE_SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;

function parseStableVersion(value) {
  const match = String(value || '').trim().match(STABLE_SEMVER);
  if (!match) return null;
  return match.slice(1).map(Number);
}

function compareSemanticVersions(left, right) {
  const a = parseStableVersion(left);
  const b = parseStableVersion(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function isApprovedGithubUrl(value, { owner, repo } = {}) {
  if (!owner || !repo) return false;
  try {
    const parsed = new URL(String(value || ''));
    const expectedPrefix = `/${owner}/${repo}/`;
    return parsed.protocol === 'https:'
      && parsed.hostname === 'github.com'
      && parsed.pathname.startsWith(expectedPrefix);
  } catch {
    return false;
  }
}

function sanitizeReleaseNotes(value, maxLength = 280) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[`*_>#~[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function selectPlatformAsset(release, { platform, architecture, owner, repo } = {}) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const candidates = assets
    .filter((asset) => {
      const name = String(asset?.name || '');
      const url = String(asset?.browser_download_url || '');
      if (!name || !isApprovedGithubUrl(url, { owner, repo })) return false;
      if (platform === 'darwin' && architecture === 'arm64') {
        return /mac(?:os)?[-_. ]?arm64/i.test(name) && /\.(?:dmg|zip)$/i.test(name);
      }
      if (platform === 'win32' && architecture === 'x64') {
        return /windows[-_. ]?x64/i.test(name) && /\.exe$/i.test(name);
      }
      return false;
    })
    .sort((left, right) => {
      const leftName = String(left.name || '').toLowerCase();
      const rightName = String(right.name || '').toLowerCase();
      const extensionRank = (name) => name.endsWith('.dmg') ? 0 : name.endsWith('.zip') ? 1 : 2;
      return extensionRank(leftName) - extensionRank(rightName) || leftName.localeCompare(rightName);
    });

  const asset = candidates[0];
  if (!asset) return null;
  return {
    name: String(asset.name),
    size: Number.isFinite(Number(asset.size)) ? Number(asset.size) : null,
    url: String(asset.browser_download_url),
  };
}

function selectLatestGithubRelease(
  releases,
  {
    currentVersion,
    platform,
    architecture,
    owner,
    repo,
  } = {},
) {
  const current = parseStableVersion(currentVersion);
  if (!current) {
    return {
      status: 'error',
      message: 'Unable to determine the current Nexora version.',
      currentVersion: String(currentVersion || ''),
    };
  }

  const newer = (Array.isArray(releases) ? releases : [])
    .filter((release) => !release?.draft && !release?.prerelease)
    .map((release) => ({ release, version: parseStableVersion(release?.tag_name) }))
    .filter(({ version }) => version && compareSemanticVersions(version.join('.'), current.join('.')) > 0)
    .sort((left, right) => compareSemanticVersions(right.version.join('.'), left.version.join('.')));

  if (newer.length === 0) {
    return {
      status: 'current',
      currentVersion: current.join('.'),
      version: current.join('.'),
      message: `Nexora ${current.join('.')} is the latest version.`,
    };
  }

  const { release, version } = newer[0];
  const releaseUrl = isApprovedGithubUrl(release.html_url, { owner, repo }) ? String(release.html_url) : '';
  if (!releaseUrl) {
    return {
      status: 'error',
      currentVersion: current.join('.'),
      message: 'The latest Nexora release could not be verified.',
    };
  }

  const asset = selectPlatformAsset(release, { platform, architecture, owner, repo });
  return {
    status: 'available',
    currentVersion: current.join('.'),
    version: version.join('.'),
    releaseName: sanitizeReleaseNotes(release.name || `Nexora ${version.join('.')}`, 120),
    releaseNotes: sanitizeReleaseNotes(release.body),
    releaseUrl,
    downloadUrl: asset?.url || releaseUrl,
    assetName: asset?.name || '',
    assetSize: asset?.size ?? null,
    publishedAt: String(release.published_at || ''),
    message: asset
      ? `Nexora ${version.join('.')} is available.`
      : `Nexora ${version.join('.')} is available, but no compatible download asset was found.`,
  };
}

module.exports = {
  compareSemanticVersions,
  isApprovedGithubUrl,
  parseStableVersion,
  sanitizeReleaseNotes,
  selectLatestGithubRelease,
  selectPlatformAsset,
};
