const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const app = path.join(__dirname, '..', 'release', 'mac-arm64', 'Nexora.app');
const mpv = path.join(app, 'Contents', 'Resources', 'mpv', 'macos', 'mpv');
const stat = fs.statSync(mpv, { throwIfNoEntry: false });
if (!stat || stat.size < 1024) throw new Error(`Packaged MPV missing or empty: ${mpv}`);
if ((stat.mode & 0o111) === 0) throw new Error(`Packaged MPV is not executable: ${mpv}`);
const file = execFileSync('file', [mpv], { encoding: 'utf8' });
if (!/Mach-O 64-bit executable arm64/.test(file)) throw new Error(`Packaged MPV architecture mismatch: ${file.trim()}`);
console.log(`Packaged MPV verified: ${path.relative(path.join(__dirname, '..'), mpv)} (${stat.size} bytes)`);
