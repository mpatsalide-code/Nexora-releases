/* global WebSocket, fetch, process */

const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const DEBUG_ORIGIN = 'http://127.0.0.1:9222';
const APP_URL = 'http://localhost:3000/';

class CdpClient {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
    return this;
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId;
      this.nextId += 1;
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket.close();
  }
}

async function connect() {
  const [targets, version] = await Promise.all([
    fetch(`${DEBUG_ORIGIN}/json/list`).then((response) => response.json()),
    fetch(`${DEBUG_ORIGIN}/json/version`).then((response) => response.json()),
  ]);
  const target = targets.find((entry) => entry.type === 'page' && entry.url === APP_URL);
  if (!target) throw new Error('Nexora renderer target was not found.');
  return {
    page: await new CdpClient(target.webSocketDebuggerUrl).open(),
    browser: await new CdpClient(version.webSocketDebuggerUrl).open(),
  };
}

async function evaluate(page, expression) {
  const response = await page.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
  }
  return response.result?.value;
}

function rssKb(pid) {
  try {
    return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) || 0;
  } catch {
    return 0;
  }
}

async function memorySnapshot(page, browser) {
  const preGcHeap = await evaluate(page, 'performance.memory?.usedJSHeapSize || 0');
  await page.send('HeapProfiler.collectGarbage');
  await page.send('Performance.enable');
  const [runtime, metricsResponse, processResponse, targetsResponse] = await Promise.all([
    evaluate(page, `(() => ({
      heap: performance.memory?.usedJSHeapSize || 0,
      route: document.querySelector('.sidebar-nav button[aria-current="page"]')?.getAttribute('aria-label') || '',
    }))()`),
    page.send('Performance.getMetrics'),
    browser.send('SystemInfo.getProcessInfo'),
    browser.send('Target.getTargets'),
  ]);
  const metrics = Object.fromEntries(metricsResponse.metrics.map(({ name, value }) => [name, value]));
  const processes = processResponse.processInfo || [];
  const main = processes.find((process) => process.type === 'browser');
  const renderers = processes.filter((process) => process.type === 'renderer');
  const renderer = renderers.sort((left, right) => right.cpuTime - left.cpuTime)[0];
  return {
    preGcHeap,
    heap: runtime.heap,
    cdpHeap: metrics.JSHeapUsedSize,
    rendererRssKb: renderer ? rssKb(renderer.id) : 0,
    mainRssKb: main ? rssKb(main.id) : 0,
    workerCount: (targetsResponse.targetInfos || []).filter((target) => /worker/i.test(target.type)).length,
    route: runtime.route,
  };
}

async function openSources(page) {
  await evaluate(page, `(() => {
    document.querySelector('.dashboard-sidebar button[aria-label="Settings"]')?.click();
  })()`);
  await evaluate(page, `new Promise((resolve, reject) => {
    const startedAt = performance.now();
    const findTab = () => {
      const tab = Array.from(document.querySelectorAll('.settings-reference-tabs button'))
        .find((button) => button.textContent.trim() === 'Sources');
      if (tab) {
        window.setTimeout(() => {
          const currentTab = Array.from(document.querySelectorAll('.settings-reference-tabs button'))
            .find((button) => button.textContent.trim() === 'Sources');
          currentTab?.click();
          const findRefresh = () => {
          const refresh = Array.from(document.querySelectorAll('button'))
            .find((button) => button.textContent.trim() === 'Refresh' && !button.disabled);
          if (refresh) { resolve(true); return; }
          if (performance.now() - startedAt > 15000) { reject(new Error('Sources refresh control unavailable.')); return; }
          window.setTimeout(findRefresh, 100);
          };
          findRefresh();
        }, 600);
        return;
      }
      if (performance.now() - startedAt > 15000) { reject(new Error('Sources tab unavailable.')); return; }
      window.setTimeout(findTab, 100);
    };
    findTab();
  })`);
}

async function refreshOnce(page) {
  return evaluate(page, `new Promise((resolve, reject) => {
    const button = Array.from(document.querySelectorAll('button'))
      .find((candidate) => candidate.textContent.trim() === 'Refresh' && !candidate.disabled);
    if (!button) { reject(new Error('Refresh button unavailable.')); return; }
    const startedAt = performance.now();
    const base = performance.memory?.usedJSHeapSize || 0;
    const startingGeneration = window.__nexoraCatalogGeneration || 0;
    let peak = base;
    let sawBusy = false;
    let enabledAt = 0;
    button.click();
    const timer = window.setInterval(() => {
      peak = Math.max(peak, performance.memory?.usedJSHeapSize || 0);
      const current = Array.from(document.querySelectorAll('button'))
        .find((candidate) => /Refresh/.test(candidate.textContent.trim()));
      sawBusy ||= Boolean(current?.disabled);
      const generationReady = (window.__nexoraCatalogGeneration || 0) > startingGeneration;
      // The refresh is settled only after both persistence and the grouping
      // worker's atomic generation publish. Settings can remount during that
      // handoff, so disappearance after a confirmed busy state also counts as
      // persistence completion.
      if (generationReady && sawBusy && (!current || !current.disabled) && !enabledAt) enabledAt = performance.now();
      if (enabledAt && performance.now() - enabledAt >= 5000) {
        window.clearInterval(timer);
        window.clearTimeout(timeout);
        resolve({
          base,
          peak: Math.max(peak, performance.memory?.usedJSHeapSize || 0),
          preGc: performance.memory?.usedJSHeapSize || 0,
          generation: window.__nexoraCatalogGeneration || 0,
          elapsedMs: performance.now() - startedAt,
        });
      }
    }, 500);
    const timeout = window.setTimeout(() => {
      window.clearInterval(timer);
      reject(new Error('Refresh did not settle within 180 seconds.'));
    }, 180000);
  })`);
}

async function runRefreshSoak(page, browser, count) {
  const results = [];
  for (let index = 1; index <= count; index += 1) {
    await openSources(page);
    const refresh = await refreshOnce(page);
    const settled = await memorySnapshot(page, browser);
    results.push({ refresh: index, ...refresh, ...settled });
  }
  return results;
}

async function clickRoute(page, label) {
  await evaluate(page, `(() => {
    const button = document.querySelector('.dashboard-sidebar button[aria-label=${JSON.stringify(label)}]');
    if (!button) throw new Error('Route unavailable: ${label}');
    button.click();
  })()`);
  await delay(350);
}

async function runNavigationSoak(page, browser, count) {
  const cycles = [];
  for (let index = 1; index <= count; index += 1) {
    await clickRoute(page, 'Home');
    await clickRoute(page, 'Live TV');
    await clickRoute(page, 'Movies');
    const movieDetail = await evaluate(page, `new Promise((resolve) => {
      const card = document.querySelector('.movies-poster-button');
      if (!card) { resolve(false); return; }
      card.click();
      const startedAt = performance.now();
      const poll = () => {
        const back = document.querySelector('button[aria-label="Back to movies"]');
        if (back) { back.click(); resolve(true); return; }
        if (performance.now() - startedAt > 10000) { resolve(false); return; }
        requestAnimationFrame(poll);
      };
      poll();
    })`);
    await delay(250);
    await clickRoute(page, 'Series');
    const seriesPlayer = await evaluate(page, `new Promise((resolve) => {
      const card = document.querySelector('.series-poster-button');
      if (!card) { resolve({ detail: false, player: false }); return; }
      card.click();
      const startedAt = performance.now();
      const pollEpisode = () => {
        const episode = document.querySelector('.catalog-detail-episode');
        if (episode) {
          episode.click();
          const playerStartedAt = performance.now();
          const pollPlayer = () => {
            if (document.querySelector('.player-route-layer')) {
              window.setTimeout(() => {
                document.querySelector('button[aria-label="Back to library"]')?.click();
                resolve({ detail: true, player: true });
              }, 700);
              return;
            }
            if (performance.now() - playerStartedAt > 12000) {
              document.querySelector('button[aria-label="Back to series"]')?.click();
              resolve({ detail: true, player: false });
              return;
            }
            requestAnimationFrame(pollPlayer);
          };
          pollPlayer();
          return;
        }
        if (performance.now() - startedAt > 10000) {
          document.querySelector('button[aria-label="Back to series"]')?.click();
          resolve({ detail: true, player: false });
          return;
        }
        requestAnimationFrame(pollEpisode);
      };
      pollEpisode();
    })`);
    await delay(900);
    for (const route of ['Search', 'Watchlist', 'Downloads', 'Settings', 'Home']) {
      await clickRoute(page, route);
    }
    cycles.push({
      cycle: index,
      movieDetail,
      seriesDetail: seriesPlayer.detail,
      player: seriesPlayer.player,
      ...(await memorySnapshot(page, browser)),
    });
  }
  return cycles;
}

async function main() {
  const command = process.argv[2];
  const count = Math.max(1, Number(process.argv[3]) || 1);
  const { page, browser } = await connect();
  try {
    const result = command === 'refresh-soak'
      ? await runRefreshSoak(page, browser, count)
      : command === 'navigation-soak'
        ? await runNavigationSoak(page, browser, count)
        : await memorySnapshot(page, browser);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    page.close();
    browser.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
