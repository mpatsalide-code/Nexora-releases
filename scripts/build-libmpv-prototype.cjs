const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const electronVersion = require(path.join(root, 'node_modules/electron/package.json')).version;
const nodeGyp = path.join(root, 'node_modules/node-gyp/bin/node-gyp.js');
const electronHeaders = path.join(os.homedir(), '.electron-gyp', electronVersion);
const libmpvHeader = '/opt/homebrew/include/mpv/client.h';
const libmpvLibrary = '/opt/homebrew/lib/libmpv.2.dylib';

for (const requiredPath of [nodeGyp, electronHeaders, libmpvHeader, libmpvLibrary]) {
  if (!fs.existsSync(requiredPath)) {
    console.error(`Embedded libmpv prototype prerequisite missing: ${requiredPath}`);
    process.exit(1);
  }
}

const result = spawnSync(process.execPath, [
  nodeGyp,
  'rebuild',
  '--directory', path.join(root, 'prototypes/libmpv'),
  '--nodedir', electronHeaders,
  '--arch', process.arch,
], {
  cwd: root,
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
