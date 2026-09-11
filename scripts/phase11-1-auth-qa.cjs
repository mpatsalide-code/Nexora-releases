/* global Buffer, WebSocket, console, fetch, process, setTimeout */

const fs = require('node:fs/promises');
const path = require('node:path');

const port = Number(process.env.NEXORA_CDP_PORT) || 9343;

async function connect() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((entry) => (
    entry.type === 'page' && !entry.url.startsWith('devtools://')
  ));
  if (!target) throw new Error('Authenticated packaged renderer target was not found.');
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

async function waitForSettled(send, milliseconds = 1000) {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
  await evaluate(send, 'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
}

async function snapshot(send) {
  return evaluate(send, `Promise.all([
    window.nexora?.getAppInfo?.(),
    window.nexora?.cacheGet?.(),
  ]).then(([app, cache]) => ({
    url: location.href,
    app: app ? {
      name: app.name,
      version: app.version,
      platform: app.platform,
      packaged: app.isPackaged,
    } : null,
    viewport: {
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    },
    bodyStart: document.body?.innerText?.slice(0, 500) || '',
    bodyEnd: document.body?.innerText?.slice(-500) || '',
    activeButtons: [...document.querySelectorAll('button,[role=button]')]
      .map((button) => (button.innerText || button.getAttribute('aria-label') || '').trim())
      .filter(Boolean)
      .slice(0, 40),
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

async function clickText(send, text) {
  const result = await evaluate(send, `(() => {
    const wanted = ${JSON.stringify(text)}.trim().toLowerCase();
    const candidates = [...document.querySelectorAll('button,[role=button],a')];
    const match = candidates.find((element) => {
      const label = (element.innerText || element.getAttribute('aria-label') || element.getAttribute('title') || '').trim().toLowerCase();
      return label === wanted || label.startsWith(wanted);
    });
    if (!match) return { clicked: false, wanted };
    match.click();
    return { clicked: true, label: (match.innerText || match.getAttribute('aria-label') || '').trim().slice(0, 160) };
  })()`);
  if (!result?.clicked) throw new Error(`Could not find packaged control: ${text}`);
  await waitForSettled(send);
  return result;
}

async function clickAria(send, aria) {
  const result = await evaluate(send, `(() => {
    const wanted = ${JSON.stringify(aria)};
    const match = document.querySelector(\`[aria-label="\${CSS.escape(wanted)}"]\`);
    if (!match) return { clicked: false, wanted };
    match.click();
    return { clicked: true, label: match.getAttribute('aria-label') };
  })()`);
  if (!result?.clicked) throw new Error(`Could not find packaged aria control: ${aria}`);
  await waitForSettled(send, 350);
  return result;
}

async function typeSearch(send, value) {
  return evaluate(send, `(() => {
    const input = [...document.querySelectorAll('input')].find((candidate) => /search/i.test(candidate.placeholder || candidate.getAttribute('aria-label') || ''));
    if (!input) return { typed: false };
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    descriptor?.set?.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus();
    return { typed: true };
  })()`);
}

async function selectSeason(send, season) {
  const result = await evaluate(send, `(() => {
    const select = document.querySelector('select[aria-label="Select season"]');
    if (!select) return { selected: false };
    const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    descriptor?.set?.call(select, ${JSON.stringify(String(season))});
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return { selected: true, value: select.value };
  })()`);
  await waitForSettled(send, 700);
  return result;
}

async function seasonRail(send) {
  return evaluate(send, `(() => {
    const rail = document.querySelector('.reference-player-episodes');
    return {
      season: document.querySelector('select[aria-label="Select season"]')?.value || null,
      count: rail?.querySelectorAll(':scope > button').length || 0,
      clientHeight: rail?.clientHeight || 0,
      scrollHeight: rail?.scrollHeight || 0,
      labels: [...(rail?.querySelectorAll(':scope > button') || [])].map((button) => button.innerText),
    };
  })()`);
}

async function scrollSeasonRail(send, position = 'bottom') {
  return evaluate(send, `(() => {
    const rail = document.querySelector('.reference-player-episodes');
    if (!rail) return { scrolled: false };
    rail.scrollTop = ${JSON.stringify(position)} === 'bottom' ? rail.scrollHeight : 0;
    return { scrolled: true, scrollTop: rail.scrollTop, scrollHeight: rail.scrollHeight, clientHeight: rail.clientHeight };
  })()`);
}

async function measureRoute(send, text, marker) {
  return evaluate(send, `new Promise((resolve) => {
    const started = performance.now();
    let firstMutation = null;
    let settled = false;
    const observer = new MutationObserver(() => {
      if (firstMutation === null) firstMutation = performance.now() - started;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const wanted = ${JSON.stringify(text)}.trim().toLowerCase();
    const candidates = [...document.querySelectorAll('button,[role=button],a')];
    const element = candidates.find((candidate) => (
      (candidate.innerText || candidate.getAttribute('aria-label') || '').trim().toLowerCase() === wanted
    ));
    if (!element) {
      observer.disconnect();
      resolve({ clicked: false, wanted });
      return;
    }
    element.click();
    const poll = () => {
      const body = document.body?.innerText || '';
      if (!settled && body.includes(${JSON.stringify(marker)})) {
        settled = true;
        observer.disconnect();
        resolve({
          clicked: true,
          firstMutationMs: firstMutation ?? performance.now() - started,
          markerMs: performance.now() - started,
          marker: ${JSON.stringify(marker)},
        });
        return;
      }
      if (performance.now() - started > 30000) {
        observer.disconnect();
        resolve({
          clicked: true,
          firstMutationMs: firstMutation,
          markerMs: null,
          marker: ${JSON.stringify(marker)},
        });
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  })`);
}

async function maskSensitiveDom(send) {
  await evaluate(send, `(() => {
    const replacements = [
      [/mpatsalide/gi, 'Account'],
      [/\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b/gi, 'account@example.com'],
      [/\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)+\\.(?:com|net|org|online|tv|io|co|me)\\b/gi, 'provider.example'],
    ];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      let text = node.nodeValue || '';
      for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
      node.nodeValue = text;
    }
    for (const input of document.querySelectorAll('input')) {
      if (input.type !== 'password') input.value = '';
    }
    return true;
  })()`);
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
  await waitForSettled(send, 250);
  await maskSensitiveDom(send);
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

async function memory(send) {
  await evaluate(send, 'if (globalThis.gc) globalThis.gc()');
  await new Promise((resolve) => setTimeout(resolve, 250));
  const snapshot = await evaluate(send, `({
    heap: performance.memory?.usedJSHeapSize || 0,
    heapLimit: performance.memory?.jsHeapSizeLimit || 0,
  })`);
  const dom = await send('Memory.getDOMCounters');
  return { ...snapshot, dom };
}

async function main() {
  const command = process.argv[2] || 'snapshot';
  const { socket, send } = await connect();
  try {
    if (command === 'click') {
      console.log(JSON.stringify(await clickText(send, process.argv.slice(3).join(' '))));
    } else if (command === 'aria') {
      console.log(JSON.stringify(await clickAria(send, process.argv.slice(3).join(' '))));
    } else if (command === 'search') {
      console.log(JSON.stringify(await typeSearch(send, process.argv.slice(3).join(' '))));
      await waitForSettled(send, 1500);
      console.log(JSON.stringify(await snapshot(send)));
    } else if (command === 'select-season') {
      console.log(JSON.stringify(await selectSeason(send, process.argv[3])));
    } else if (command === 'season-rail') {
      console.log(JSON.stringify(await seasonRail(send)));
    } else if (command === 'scroll-season') {
      console.log(JSON.stringify(await scrollSeasonRail(send, process.argv[3] || 'bottom')));
    } else if (command === 'measure-route') {
      const text = process.argv[3];
      const marker = process.argv.slice(4).join(' ');
      if (!text || !marker) throw new Error('Usage: measure-route <control-text> <marker-text>');
      console.log(JSON.stringify(await measureRoute(send, text, marker)));
    } else if (command === 'screenshot') {
      const outputPath = process.argv[3];
      const width = Number(process.argv[4]);
      const height = Number(process.argv[5]);
      if (!outputPath || !Number.isInteger(width) || !Number.isInteger(height)) {
        throw new Error('Usage: screenshot <output-path> <width> <height>');
      }
      console.log(await capture(send, outputPath, width, height));
    } else if (command === 'memory') {
      console.log(JSON.stringify(await memory(send)));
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
