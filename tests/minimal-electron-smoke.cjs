/* global fetch setTimeout process console */
const { spawn } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const net = require('node:net');

async function port() { const s = net.createServer(); await new Promise((r, j) => { s.once('error', j); s.listen(0, '127.0.0.1', r); }); const p = s.address().port; await new Promise((r) => s.close(r)); return p; }
async function main() {
  const p = await port(); const data = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-minimal-'));
  const exe = path.join(process.cwd(), 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const args = ['--no-sandbox', '--user-data-dir', data, ...(process.env.MINIMAL_NO_CDP === '1' ? [] : ['--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${p}`]), path.join(process.cwd(), 'tests/fixtures/minimal-electron-app')];
  console.error(JSON.stringify({ exe, args, p, data }));
  const child = spawn(exe, args, { cwd: process.cwd(), env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, ELECTRON_ENABLE_LOGGING: '1', ELECTRON_ENABLE_STACK_DUMPING: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (x) => process.stderr.write(`[minimal stdout] ${x}`)); child.stderr.on('data', (x) => process.stderr.write(`[minimal stderr] ${x}`)); child.on('error', (e) => console.error('spawn-error', e)); child.on('exit', (c, s) => console.error('exit', c, s));
  try {
    const started = Date.now(); let version;
    while (Date.now() - started < 10000) { try { const r = await fetch(`http://127.0.0.1:${p}/json/version`); if (r.ok) { version = await r.json(); break; } } catch { /* retry */ } await new Promise((r) => setTimeout(r, 100)); }
    if (!version && process.env.MINIMAL_NO_CDP === '1') { await new Promise((r) => setTimeout(r, 30000)); console.log(JSON.stringify({ cdp: false, childAlive: child.exitCode === null })); return; }
    if (!version) throw new Error('minimal CDP did not start'); console.log(JSON.stringify({ cdp: true, browser: version.Browser }));
  } finally { if (child.exitCode === null) child.kill('SIGTERM'); await fs.rm(data, { recursive: true, force: true }); }
}
main().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
