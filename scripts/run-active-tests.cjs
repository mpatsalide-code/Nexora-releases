const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const testRoots = ['src', 'electron', 'backend', 'supabase'];
const excludedPath = /(?:^|\/)(?:libmpv|playbackController\.test\.js$)/i;

function walk(directory) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(entryPath);
    return entryPath;
  });
}

const tests = testRoots
  .flatMap((directory) => walk(path.join(root, directory)))
  .filter((filePath) => /\.(?:test|spec)\.(?:cjs|js|jsx)$/.test(filePath))
  .map((filePath) => path.relative(root, filePath))
  .filter((filePath) => !excludedPath.test(filePath.replaceAll(path.sep, '/')))
  .sort();

if (!tests.length) {
  console.error('No active Nexora tests were found.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...tests], {
  cwd: root,
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
