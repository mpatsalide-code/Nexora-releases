const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { readdirSync, readFileSync, statSync, writeFileSync } = require('node:fs');
const path = require('node:path');

if (process.platform !== 'darwin') {
  console.error('macOS release verification must run on macOS.');
  process.exit(1);
}

const projectRoot = path.join(__dirname, '..');
const releaseDirectory = path.join(projectRoot, 'release');
const appCandidates = [
  path.join(releaseDirectory, 'mac-arm64', 'Nexora.app'),
  path.join(releaseDirectory, 'mac', 'Nexora.app'),
  path.join(releaseDirectory, 'mac-universal', 'Nexora.app'),
];
const appPath = appCandidates.find((candidate) => {
  try {
    return statSync(candidate).isDirectory();
  } catch {
    return false;
  }
});

if (!appPath) {
  console.error('No packaged Nexora.app was found under release/.');
  process.exit(1);
}

execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], { stdio: 'inherit' });
execFileSync('spctl', ['--assess', '--verbose=2', '--type', 'exec', appPath], { stdio: 'inherit' });

const artifacts = readdirSync(releaseDirectory)
  .filter((name) => /\.(?:dmg|zip)$/i.test(name))
  .sort();

if (!artifacts.length) {
  console.error('No DMG or ZIP release artifacts were found.');
  process.exit(1);
}

const checksumLines = artifacts.map((name) => {
  const digest = createHash('sha256')
    .update(readFileSync(path.join(releaseDirectory, name)))
    .digest('hex');
  return `${digest}  ${name}`;
});

const checksumPath = path.join(releaseDirectory, 'SHA256SUMS.txt');
writeFileSync(checksumPath, `${checksumLines.join('\n')}\n`);
console.log(`Verified signed release and wrote ${checksumPath}`);
