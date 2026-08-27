const { execFileSync } = require('node:child_process');
const { chmodSync, mkdirSync } = require('node:fs');
const path = require('node:path');

if (process.platform !== 'darwin') {
  console.log('Skipping native AirPlay helper build on non-macOS platform.');
  process.exit(0);
}

const projectRoot = path.join(__dirname, '..');
const sourcePath = path.join(projectRoot, 'electron', 'native-airplay-helper.swift');
const outputDirectory = path.join(projectRoot, 'build-resources', 'native-airplay');
const outputPath = path.join(outputDirectory, 'nexora-airplay-helper');

mkdirSync(outputDirectory, { recursive: true });
execFileSync('xcrun', [
  'swiftc',
  sourcePath,
  '-O',
  '-framework', 'AppKit',
  '-framework', 'AVFoundation',
  '-framework', 'AVKit',
  '-o', outputPath,
], { stdio: 'inherit' });
chmodSync(outputPath, 0o755);
console.log(`Built native AirPlay helper: ${outputPath}`);
