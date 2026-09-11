/* global WebSocket, console, fetch, process, setTimeout */

const { execFileSync } = require('node:child_process');

const port = Number(process.env.NEXORA_CDP_PORT) || 9345;
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function connect() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((entry) => entry.type === 'page' && !entry.url.startsWith('devtools://'));
  if (!target) throw new Error('Packaged renderer target not found.');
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
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Evaluation failed.');
  return result.result?.value;
}

async function clickText(send, text, waitMs = 900) {
  const result = await evaluate(send, `(() => {
    const wanted = ${JSON.stringify(text)}.trim().toLowerCase();
    const elements = [...document.querySelectorAll('button,[role=button],a')];
    const element = elements.find((candidate) => {
      const label = (candidate.innerText || candidate.getAttribute('aria-label') || '').trim().toLowerCase();
      return label === wanted || label.startsWith(wanted);
    });
    if (!element) return false;
    element.click();
    return true;
  })()`);
  if (!result) throw new Error(`Missing control: ${text}`);
  await delay(waitMs);
}

async function memory(send) {
  await evaluate(send, 'if (globalThis.gc) globalThis.gc()');
  await delay(250);
  const heap = await evaluate(send, `({
    heap: performance.memory?.usedJSHeapSize || 0,
    heapLimit: performance.memory?.jsHeapSizeLimit || 0,
  })`);
  const dom = await send('Memory.getDOMCounters');
  let rss = 0;
  try {
    const pid = execFileSync('pgrep', ['-f', '/Applications/Nexora.app/Contents/MacOS/Nexora'], { encoding: 'utf8' })
      .trim().split(/\s+/)[0];
    rss = Number(execFileSync('ps', ['-o', 'rss=', '-p', pid], { encoding: 'utf8' }).trim()) || 0;
  } catch {
    // The renderer remains the source of truth when process inspection is unavailable.
  }
  return { ...heap, rssKb: rss, dom };
}

async function runNavigationCycle(send, cycle) {
  await clickText(send, 'Home');
  await clickText(send, 'Live TV');
  await clickText(send, 'Movies');
  await clickText(send, 'View details');
  await clickText(send, 'Play', 1800);
  await delay(1200);
  await clickText(send, 'Back to library', 2500);
  await clickText(send, 'Series');
  await clickText(send, 'View episodes');
  await clickText(send, 'Play', 1800);
  await delay(1200);
  await clickText(send, 'Back to library', 2500);
  await clickText(send, 'Search');
  await clickText(send, 'Watchlist');
  await clickText(send, 'Settings');
  await clickText(send, 'Sources');
  await clickText(send, 'Home');
  return { cycle, ...(await memory(send)) };
}

async function runRefresh(send, index) {
  await clickText(send, 'Settings');
  await clickText(send, 'Sources');
  const before = await memory(send);
  await clickText(send, 'Refresh', 500);
  const samples = [];
  const started = Date.now();
  while (Date.now() - started < 180000) {
    samples.push(await evaluate(send, 'performance.memory?.usedJSHeapSize || 0'));
    const state = await evaluate(send, `(() => {
      const button = [...document.querySelectorAll('button')].find((candidate) => candidate.innerText.trim() === 'Refresh');
      return button ? { disabled: button.disabled, text: button.innerText.trim() } : null;
    })()`);
    if (state && !state.disabled && Date.now() - started > 2500) break;
    await delay(750);
  }
  const after = await memory(send);
  await clickText(send, 'Home');
  return {
    refresh: index,
    before,
    peakHeap: Math.max(...samples, before.heap, after.heap),
    postGc: after,
    elapsedMs: Date.now() - started,
  };
}

async function main() {
  const { socket, send } = await connect();
  try {
    const cycles = [];
    for (let index = 1; index <= 5; index += 1) {
      cycles.push(await runNavigationCycle(send, index));
      console.log(JSON.stringify(cycles.at(-1)));
    }
    const refreshes = [];
    for (let index = 1; index <= 2; index += 1) {
      refreshes.push(await runRefresh(send, index));
      console.log(JSON.stringify(refreshes.at(-1)));
    }
    console.log(JSON.stringify({ cycles, refreshes }));
  } finally {
    socket.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
