/* global Buffer, WebSocket, console, fetch, process */

const fs = require('node:fs/promises');
const path = require('node:path');

const port = Number(process.env.NEXORA_CDP_PORT) || 9335;

async function connect() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((entry) => (
    entry.type === 'page' && !entry.url.startsWith('devtools://')
  ));
  if (!target) throw new Error('Packaged Nexora renderer target was not found.');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId;
    nextId += 1;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  return { socket, send };
}

async function evaluate(send, expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Packaged renderer evaluation failed.');
  }
  return result.result?.value;
}

async function snapshot(send) {
  return evaluate(send, `Promise.all([
    window.nexora?.getAppInfo?.(),
    window.nexora?.getUpdateState?.(),
    window.nexora?.cacheGet?.(),
  ]).then(([app, update, cache]) => ({
    url: location.href,
    title: document.title,
    app: app ? {
      name: app.name,
      version: app.version,
      platform: app.platform,
      packaged: app.isPackaged,
    } : null,
    update,
    viewport: {
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    },
    bodyStart: document.body?.innerText?.slice(0, 420) || '',
    inputs: [...document.querySelectorAll('input')].map((input) => ({
      type: input.type,
      placeholder: input.placeholder,
      hasValue: Boolean(input.value),
    })),
    storageKeys: Object.keys(localStorage),
    counts: cache ? {
      sources: Array.isArray(cache.playlists) ? cache.playlists.length : 0,
      rawRecords: Array.isArray(cache.playlists)
        ? cache.playlists.reduce((sum, playlist) => sum + (Array.isArray(playlist.items) ? playlist.items.length : 0), 0)
        : 0,
      favorites: Array.isArray(cache.favorites) ? cache.favorites.length : 0,
      history: Array.isArray(cache.history) ? cache.history.length : 0,
      downloads: Array.isArray(cache.downloads) ? cache.downloads.length : 0,
    } : null,
  }))`);
}

async function capture(send, outputPath, width, height) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: width,
    screenHeight: height,
  });
  await evaluate(send, 'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const result = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  });
  const absolutePath = path.resolve(outputPath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, Buffer.from(result.data, 'base64'));
  return absolutePath;
}

async function main() {
  const command = process.argv[2] || 'snapshot';
  const { socket, send } = await connect();
  try {
    if (command === 'screenshot') {
      const outputPath = process.argv[3];
      const width = Number(process.argv[4]);
      const height = Number(process.argv[5]);
      if (!outputPath || !Number.isInteger(width) || !Number.isInteger(height)) {
        throw new Error('Usage: screenshot <output-path> <width> <height>');
      }
      console.log(await capture(send, outputPath, width, height));
    } else if (command === 'update-offline') {
      await send('Network.enable');
      await send('Network.emulateNetworkConditions', {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      });
      console.log(JSON.stringify(await evaluate(send, 'window.nexora.checkForUpdates()')));
      await send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
    } else {
      console.log(JSON.stringify(await snapshot(send)));
    }
  } finally {
    socket.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
