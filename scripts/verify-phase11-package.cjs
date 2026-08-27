/* global __dirname, console, process */

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { extractFile } = require('@electron/asar');

const target = process.argv[2] || 'mac';
const appPath = path.resolve(process.argv[3] || process.argv[2] || '');
if (!appPath) throw new Error('Usage: node scripts/verify-phase11-package.cjs <mac|win> <package-path>');

if (target === 'win') {
  const resourcesPath = path.join(appPath, 'resources');
  const asarPath = path.join(resourcesPath, 'app.asar');
  const unpackedPath = path.join(resourcesPath, 'app.asar.unpacked');
  const ffmpegPath = path.join(unpackedPath, 'node_modules', 'ffmpeg-static', 'ffmpeg');
  if (!fs.existsSync(asarPath)) throw new Error('Missing Windows app.asar.');
  if (!fs.existsSync(path.join(appPath, 'Nexora.exe'))) throw new Error('Missing Nexora.exe.');
  if (!fs.existsSync(ffmpegPath)) throw new Error('Missing Windows FFmpeg executable.');
  const format = execFileSync('file', [ffmpegPath], { encoding: 'utf8' });
  if (!/PE32|MS-DOS/i.test(format)) {
    throw new Error(`Windows package contains a non-Windows FFmpeg binary: ${format.trim()}`);
  }
  console.log(JSON.stringify({ ok: true, target, appPath, ffmpegFormat: format.trim() }));
  process.exit(0);
}

const resourcesPath = path.join(appPath, 'Contents', 'Resources');
const asarPath = path.join(resourcesPath, 'app.asar');
const unpackedPath = path.join(resourcesPath, 'app.asar.unpacked');
const asarCli = path.join(__dirname, '..', 'node_modules', '.bin', 'asar');

const requiredFiles = [
  'electron/main.cjs',
  'electron/preload.cjs',
  'electron/transcode-manager.cjs',
  'backend/proxy/proxy-server.cjs',
  'dist/index.html',
  'package.json',
];
const forbiddenPatterns = [
  /^database\//,
  /^backend\/api\//,
  /^electron\/.*\.test\.cjs$/,
  /^electron\/native-airplay-helper\.swift$/,
  /^dist\/libmpv-overlay\.html$/,
  /^dist\/assets\/libmpvOverlay-/,
  /^dist\/assets\/index-[^/]+\.(?:js|css)$/,
  /^node_modules\/.*\.map$/,
];

if (!fs.existsSync(asarPath)) throw new Error('Missing app.asar.');
if (!fs.existsSync(path.join(resourcesPath, 'icon.icns'))) throw new Error('Missing macOS icon.');
const ffmpegPath = path.join(unpackedPath, 'node_modules', 'ffmpeg-static', 'ffmpeg');
const airplayPath = path.join(resourcesPath, 'native-airplay', 'nexora-airplay-helper');
for (const executable of [ffmpegPath, airplayPath]) {
  if (!fs.existsSync(executable) || (fs.statSync(executable).mode & 0o111) === 0) {
    throw new Error(`Missing executable or execute bit: ${path.basename(executable)}`);
  }
}

const entries = execFileSync(asarCli, ['list', asarPath], { encoding: 'utf8' })
  .split(/\r?\n/)
  .map((entry) => entry.replace(/^\/+/, ''))
  .filter(Boolean);
const entrySet = new Set(entries);
for (const required of requiredFiles) {
  if (!entrySet.has(required)) throw new Error(`Missing required package file: ${required}`);
}
const forbidden = entries.filter((entry) => forbiddenPatterns.some((pattern) => pattern.test(entry)));
const legacyRendererEntries = entries.filter((entry) => /^dist\/assets\/index-[^/]+\.(?:js|css)$/.test(entry));
if (legacyRendererEntries.length > 0) {
  throw new Error(`Legacy renderer chunks found: ${legacyRendererEntries.join(', ')}`);
}
if (forbidden.length > 0) {
  throw new Error(`Forbidden development/package entries found: ${forbidden.slice(0, 12).join(', ')}`);
}
const indexHtml = extractFile(asarPath, 'dist/index.html').toString('utf8');
if (!/(?:\.\/)?assets\/app-[^"' ]+\.js/.test(indexHtml)
  || !/(?:\.\/)?assets\/app-[^"' ]+\.css/.test(indexHtml)) {
  throw new Error('Packaged dist/index.html does not reference the current app-* renderer chunks.');
}
if (/(?:\.\/)?assets\/index-[^"' ]+\.(?:js|css)/.test(indexHtml)) {
  throw new Error('Packaged dist/index.html references a legacy index-* renderer chunk.');
}
if (!indexHtml.includes('./assets/logos/nexora-symbol-transparent.png')) {
  throw new Error('Packaged dist/index.html does not use the Phase 8-approved temporary favicon asset.');
}
if (indexHtml.includes('./assets/logos/nexora-app-icon.png')) {
  throw new Error('Packaged dist/index.html uses the unapproved duplicate favicon reference.');
}

console.log(JSON.stringify({
  ok: true,
  appPath,
  asarBytes: fs.statSync(asarPath).size,
  requiredFiles: requiredFiles.length,
  forbiddenEntries: 0,
  ffmpeg: path.relative(appPath, ffmpegPath),
  nativeAirplay: path.relative(appPath, airplayPath),
}));
