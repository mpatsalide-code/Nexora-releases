const { existsSync, readdirSync, statSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const releaseDirectory = path.join(root, 'release');
const architecture = process.argv[2] || 'x64';
const requireSignature = process.argv.includes('--signed');
const packageJson = require(path.join(root, 'package.json'));
const expectedPrefix = `${packageJson.build.productName}-${packageJson.version}-windows-${architecture}`;

if (!existsSync(releaseDirectory)) {
  throw new Error(`Windows release directory does not exist: ${releaseDirectory}`);
}

const artifacts = readdirSync(releaseDirectory)
  .filter((name) => name.startsWith(expectedPrefix) && name.endsWith('.exe'))
  .map((name) => ({ name, size: statSync(path.join(releaseDirectory, name)).size }));

const installer = artifacts.find(({ name }) => name.includes('-nsis.'));
const portable = artifacts.find(({ name }) => name.includes('-portable.'));

if (!installer || !portable) {
  throw new Error(`Expected NSIS and portable Windows artifacts for ${architecture}; found: ${artifacts.map(({ name }) => name).join(', ') || 'none'}`);
}

for (const artifact of [installer, portable]) {
  if (artifact.size < 20 * 1024 * 1024) {
    throw new Error(`${artifact.name} is unexpectedly small (${artifact.size} bytes).`);
  }
}

if (requireSignature) {
  if (process.platform !== 'win32') {
    throw new Error('Authenticode verification must run on Windows.');
  }

  const { execFileSync } = require('node:child_process');
  for (const artifact of [installer, portable]) {
    const artifactPath = path.join(releaseDirectory, artifact.name);
    const command = [
      `$signature = Get-AuthenticodeSignature -LiteralPath '${artifactPath.replaceAll("'", "''")}'`,
      "if ($signature.Status -ne 'Valid') { throw \"Invalid Authenticode signature: $($signature.Status) $($signature.StatusMessage)\" }",
      'Write-Output $signature.SignerCertificate.Subject',
    ].join('; ');
    const signer = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      encoding: 'utf8',
    }).trim();
    console.log(`- Valid signature: ${artifact.name} (${signer})`);
  }
}

console.log('Verified Windows release artifacts:');
for (const artifact of [installer, portable]) {
  console.log(`- ${artifact.name} (${(artifact.size / 1024 / 1024).toFixed(1)} MB)`);
}
