/* global fetch WebSocket setTimeout process console */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { createFixtureServer } = require('./fixtures/media-fixture-server.cjs');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitFor(url, timeout = 15000) {
  const started = Date.now();
  let delay = 100;
  while (Date.now() - started < timeout) {
    try { const response = await fetch(url); if (response.ok) return response.json(); }
    catch { /* retry while Electron starts */ }
    await new Promise((resolve) => setTimeout(resolve, delay));
    delay = Math.min(250, delay + 25);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForRendererTarget(debugPort, timeout = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl && !String(target.url || '').startsWith('devtools://'));
      if (page) return page;
    } catch { /* BrowserWindow may not exist yet. */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Timed out waiting for Nexora renderer target');
}

async function waitForPreload(page, timeout = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const contract = await cdpEvaluate(page.webSocketDebuggerUrl, "({ nexora: typeof window.nexora, downloadMedia: typeof window.nexora?.downloadMedia })");
      if (contract?.nexora === 'object' && contract.downloadMedia === 'function') return contract;
    } catch { /* renderer/preload is still initializing */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Timed out waiting for window.nexora.downloadMedia');
}

async function removeUserDataWithRetry(directory, attempts = 20) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { await fs.rm(directory, { recursive: true, force: true }); return; }
    catch (error) {
      if (!['ENOTEMPTY', 'EBUSY', 'EPERM'].includes(error?.code) || attempt === attempts - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
}

async function cdpEvaluate(wsUrl, expression) {
  const socket = new WebSocket(wsUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve); socket.addEventListener('error', reject); });
  let id = 0; const pending = new Map(); socket.addEventListener('message', (event) => { const message = JSON.parse(event.data); if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); } });
  const send = (method, params = {}) => new Promise((resolve) => { const requestId = ++id; pending.set(requestId, resolve); socket.send(JSON.stringify({ id: requestId, method, params })); });
  await send('Runtime.enable'); const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); socket.close(); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Renderer evaluation failed'); return result.result?.result?.value;
}

async function waitForProgress(page, timeout = 30000) {
  const expression = `new Promise((resolve) => { const samples = window.__nexoraDownloadSamples || []; const timer = setInterval(() => { const intermediate = samples.filter((value) => Number(value.bytesDownloaded) > 0 && Number(value.bytesDownloaded) < Number(value.totalBytes || Infinity)); const value = intermediate[intermediate.length - 1]; if (intermediate.length >= 3) { clearInterval(timer); window.__nexoraDownloadStop?.(); resolve({ samples: intermediate.slice(-5), latest: value }); } }, 100); setTimeout(() => { clearInterval(timer); window.__nexoraDownloadStop?.(); const intermediate = samples.filter((value) => Number(value.bytesDownloaded) > 0 && Number(value.bytesDownloaded) < Number(value.totalBytes || Infinity)); resolve({ samples: intermediate.slice(-5), latest: intermediate[intermediate.length - 1] || samples[samples.length - 1] || null }); }, ${timeout}); })`;
  return cdpEvaluate(page.webSocketDebuggerUrl, expression);
}

function buildElectronArgs({ appTarget, userData, debugPort }) {
  const target = path.resolve(appTarget);
  const isolatedUserData = path.resolve(userData);
  const args = [target, '--no-sandbox', `--user-data-dir=${isolatedUserData}`, '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${debugPort}`];
  assert.equal(args[0], target, 'Electron app target must be the first argument');
  assert.ok(args[0] && !args[0].startsWith('--'), 'Electron app target is missing');
  assert.ok(!args.slice(1).some((arg) => arg === isolatedUserData), 'userData must not become an application argument');
  return args;
}

async function main() {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-download-e2e-'));
  const debugPort = await freePort();
  const executable = process.env.ELECTRON_BIN || path.join(process.cwd(), 'node_modules/.bin/electron');
  const appTarget = path.resolve(process.cwd());
  const args = buildElectronArgs({ appTarget, userData, debugPort });
  const fixture = createFixtureServer({ size: 64 * 1024 * 1024, throttleBytes: 64 * 1024, throttleMs: 25 }); const fixtureUrl = await fixture.listen();
  console.error(JSON.stringify({ ELECTRON_EXECUTABLE: executable, APP_TARGET: appTarget, USER_DATA: userData, CDP_PORT: debugPort, ARGS: args, flags: { NODE_ENV: 'development', NEXORA_E2E: '1', NEXORA_DOWNLOAD_FIXTURE: '1' } }));
  const electron = spawn(executable, args, { cwd: process.cwd(), env: { ...process.env, NODE_ENV: 'development', VITE_NEXORA_DEV_PREMIUM: 'true', NEXORA_E2E: '1', NEXORA_E2E_DEBUG_PORT: String(debugPort), NEXORA_DEV_USER_DATA_DIR: userData, NEXORA_DOWNLOAD_FIXTURE: '1', NEXORA_DOWNLOAD_FIXTURE_URL: fixtureUrl }, stdio: ['ignore', 'pipe', 'pipe'] });
  console.error(JSON.stringify({ pid: electron.pid, spawned: !electron.spawnfile }));
  electron.on('error', (error) => console.error(JSON.stringify({ spawnError: error.message })));
  electron.on('exit', (code, signal) => console.error(JSON.stringify({ exit: { code, signal } })));
  electron.stdout.on('data', (chunk) => process.stderr.write(`[electron] ${chunk}`));
  electron.stderr.on('data', (chunk) => process.stderr.write(`[electron:error] ${chunk}`));
  try {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (electron.exitCode !== null) throw new Error(`Electron exited before CDP readiness: ${electron.exitCode}`);
    const version = await waitFor(`http://127.0.0.1:${debugPort}/json/version`); assert.ok(version.webSocketDebuggerUrl, 'CDP version endpoint did not expose a browser websocket');
    const page = await waitForRendererTarget(debugPort);
    await waitForPreload(page);
    await cdpEvaluate(page.webSocketDebuggerUrl, `window.__nexoraDownloadSamples = []; window.__nexoraDownloadStop = window.nexora.onDownloadProgress?.((payload) => { if (payload?.mediaId === 'test-fixture-movie' || payload?.downloadRecord?.id === 'test-fixture-movie-e2e') window.__nexoraDownloadSamples.push(payload); }); true`);
    const started = await cdpEvaluate(page.webSocketDebuggerUrl, `window.__nexoraDownloadPromise = window.nexora.downloadMedia({mediaId:'test-fixture-movie', downloadId:'test-fixture-movie-e2e', ownerId:'e2e-owner', url:'${fixtureUrl}', title:'Fixture Movie', type:'movie'}); true`);
    assert.equal(started, true, JSON.stringify(started));
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.ok(fixture.requests.length >= 1, 'fixture did not receive a real HTTP request');
    const intermediate = await waitForProgress(page);
    const completed = await cdpEvaluate(page.webSocketDebuggerUrl, 'window.__nexoraDownloadPromise');
    assert.ok(intermediate.samples.length >= 3 && intermediate.samples.every((sample) => Number(sample.bytesDownloaded) > 0 && Number(sample.bytesDownloaded) < Number(sample.totalBytes) && Number(sample.percent) > 0 && Number(sample.percent) < 100), JSON.stringify({ intermediate, completed, requests: fixture.requests }));
    assert.equal(completed?.ok, true, JSON.stringify(completed));
    const progress = await cdpEvaluate(page.webSocketDebuggerUrl, `new Promise((resolve) => { const timer = setInterval(() => { const text = document.body.innerText || ''; if (/Downloading|ready offline|Download failed/.test(text)) { clearInterval(timer); resolve(text.slice(0, 1000)); } }, 250); setTimeout(() => { clearInterval(timer); resolve(document.body.innerText || ''); }, 8000); })`);
    assert.equal(typeof progress, 'string'); console.log(JSON.stringify({ started, completed, intermediate: { bytesDownloaded: intermediate.latest.bytesDownloaded, totalBytes: intermediate.latest.totalBytes, percent: intermediate.latest.percent }, requests: fixture.requests.map(({ method, range, status, start, total }) => ({ method, range, status, start, total })) }));
  } finally {
    if (electron.exitCode === null) {
      electron.kill('SIGTERM');
      await new Promise((resolve) => electron.once('exit', resolve));
    }
    await fixture.close();
    await removeUserDataWithRetry(userData);
  }
}

if (require.main === module) main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });

module.exports = { buildElectronArgs };
