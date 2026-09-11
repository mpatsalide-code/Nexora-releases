const fs = require('node:fs');
const path = require('node:path');
const { listPackage, extractFile } = require('@electron/asar');

const root = path.join(__dirname, '..');
const appPath = process.argv[2] || path.join(root, 'release', 'mac-arm64', 'Nexora.app');
const asarPath = path.join(appPath, 'Contents', 'Resources', 'app.asar');
if (!fs.existsSync(asarPath)) throw new Error(`Packaged ASAR not found: ${asarPath}`);

const entries = new Set(listPackage(asarPath).map((entry) => entry.replace(/^\//, '')));
const required = ['electron/main.cjs', 'electron/catalog-store.cjs', 'electron/xtream-catalog-ingest.cjs', 'electron/preload.cjs'];
const missing = required.filter((entry) => !entries.has(entry));
if (missing.length) throw new Error(`Missing packaged Electron runtime files: ${missing.join(', ')}`);

// Walk local CommonJS requires reachable from main.cjs and ensure each source file
// is present in the ASAR. This catches future runtime modules omitted by builder.
const visited = new Set();
function walk(relative) {
  if (visited.has(relative)) return;
  visited.add(relative);
  if (!entries.has(relative)) throw new Error(`Missing reachable runtime file: ${relative}`);
  const source = extractFile(asarPath, relative).toString('utf8');
  // Each recursive visit owns its matcher; sharing lastIndex skips siblings.
  for (const match of source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
    const candidate = path.normalize(path.join(path.dirname(relative), match[1]));
    const candidates = path.extname(candidate) ? [candidate] : [candidate, `${candidate}.js`, `${candidate}.json`, `${candidate}.cjs`, `${candidate}/index.js`];
    const resolved = candidates.find((entry) => entries.has(entry));
    if (!resolved) throw new Error(`Unresolved packaged dependency: ${relative} -> ${match[1]}`);
    walk(resolved);
  }
}
walk('electron/main.cjs');
walk('electron/preload.cjs');
const missingReachable = [...visited].filter((entry) => !entries.has(entry));
if (missingReachable.length) throw new Error(`Missing reachable Electron files in ASAR: ${missingReachable.join(', ')}`);
console.log(`Packaged runtime verified: ${visited.size} reachable local Electron files present.`);
