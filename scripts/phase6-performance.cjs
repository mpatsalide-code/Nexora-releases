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
      this.socket.addEventListener('error', () => reject(new Error('CDP socket failed.')), { once: true });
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

async function getClients() {
  const [targets, version] = await Promise.all([
    fetch(`${DEBUG_ORIGIN}/json/list`).then((response) => response.json()),
    fetch(`${DEBUG_ORIGIN}/json/version`).then((response) => response.json()),
  ]);
  const pageTarget = targets.find((target) => target.type === 'page' && target.url === APP_URL);
  if (!pageTarget) throw new Error('Nexora renderer target was not found.');
  const [page, browser] = await Promise.all([
    new CdpClient(pageTarget.webSocketDebuggerUrl).open(),
    new CdpClient(version.webSocketDebuggerUrl).open(),
  ]);
  return { page, browser, targetId: pageTarget.id };
}

async function evaluate(page, expression) {
  const result = await page.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Evaluation failed.');
  }
  return result.result?.value;
}

const SNAPSHOT_EXPRESSION = `(() => {
  const root = document.getElementById('root');
  const key = root && Object.keys(root).find((name) => name.startsWith('__reactContainer$'));
  const stack = key ? [root[key]] : [];
  const seen = new Set();
  let dashboard = null;
  let mountedSection = '';
  let normalized = null;
  const sectionNames = new Set([
    'ReferenceHomeSection', 'LiveTvSection', 'MoviesSection', 'SeriesSection',
    'SearchSection', 'FavoritesSection', 'DownloadsSection', 'SettingsSection',
    'MovieDetail', 'SeriesDetail', 'HlsPlayer',
  ]);
  while (stack.length) {
    const fiber = stack.pop();
    if (!fiber || seen.has(fiber)) continue;
    seen.add(fiber);
    const name = typeof fiber.type === 'function'
      ? (fiber.type.displayName || fiber.type.name || '')
      : '';
    if (sectionNames.has(name)) mountedSection = name;
    if (name === 'HomeDashboard') {
      const props = fiber.memoizedProps || {};
      const userData = props.userData || {};
      dashboard = {
        activeSection: props.activeSection,
        playlists: (userData.playlists || []).length,
        favorites: (userData.favorites || []).length,
        history: (userData.history || []).length,
        downloads: (userData.downloads || []).length,
      };
    }
    if (name === 'ReferenceHomeSection') {
      const props = fiber.memoizedProps || {};
      normalized = {
        live: (props.live || []).length,
        movies: (props.movies || []).length,
        series: (props.series || []).length,
      };
    }
    if (fiber.sibling) stack.push(fiber.sibling);
    if (fiber.child) stack.push(fiber.child);
  }
  const memory = performance.memory;
  return {
    timestamp: new Date().toISOString(),
    uptimeMs: Math.round(performance.now()),
    dashboard,
    mountedSection,
    normalized,
    heap: memory ? {
      used: memory.usedJSHeapSize,
      total: memory.totalJSHeapSize,
      limit: memory.jsHeapSizeLimit,
    } : null,
    domElements: document.getElementsByTagName('*').length,
    images: document.images.length,
    loadedImages: Array.from(document.images).filter((image) => image.complete && image.naturalWidth > 0).length,
    failedImages: Array.from(document.images).filter((image) => image.complete && image.naturalWidth === 0).length,
    videos: document.querySelectorAll('video').length,
    routeText: document.body.innerText.slice(0, 120),
  };
})()`;

async function snapshot(page, browser, collectGarbage = false) {
  await page.send('Performance.enable');
  if (collectGarbage) await page.send('HeapProfiler.collectGarbage');
  const [runtime, performanceMetrics, domCounters, targetInfo, processInfo] = await Promise.all([
    evaluate(page, SNAPSHOT_EXPRESSION),
    page.send('Performance.getMetrics'),
    page.send('Memory.getDOMCounters'),
    browser.send('Target.getTargets'),
    browser.send('SystemInfo.getProcessInfo'),
  ]);
  const metrics = Object.fromEntries(performanceMetrics.metrics.map(({ name, value }) => [name, value]));
  const targets = targetInfo.targetInfos || [];
  const processes = (processInfo.processInfo || []).map((process) => ({
    type: process.type,
    id: process.id,
    cpuTime: process.cpuTime,
  }));
  return {
    ...runtime,
    cdp: {
      JSHeapUsedSize: metrics.JSHeapUsedSize,
      JSHeapTotalSize: metrics.JSHeapTotalSize,
      Nodes: metrics.Nodes,
      Documents: metrics.Documents,
      Frames: metrics.Frames,
      JSEventListeners: metrics.JSEventListeners,
      LayoutCount: metrics.LayoutCount,
      RecalcStyleCount: metrics.RecalcStyleCount,
      ScriptDuration: metrics.ScriptDuration,
      TaskDuration: metrics.TaskDuration,
    },
    domCounters,
    workers: targets.filter((target) => /worker/i.test(target.type)).map((target) => ({
      type: target.type,
      title: target.title,
      url: target.url,
    })),
    processes,
    garbageCollected: collectGarbage,
  };
}

function routeExpression(label, routeSelector, usefulSelector) {
  return `(async () => {
    const label = ${JSON.stringify(label)};
    const routeSelector = ${JSON.stringify(routeSelector)};
    const usefulSelector = ${JSON.stringify(usefulSelector)};
    const button = document.querySelector('.dashboard-sidebar button[aria-label="' + label + '"]');
    if (!button) throw new Error('Sidebar button unavailable: ' + label);
    const start = performance.now();
    const longTasks = [];
    let observer;
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTasks.push({ start: entry.startTime - start, duration: entry.duration });
      });
      observer.observe({ entryTypes: ['longtask'] });
    }
    let firstMutation = null;
    let lastMutation = start;
    const mutationObserver = new MutationObserver(() => {
      const now = performance.now();
      if (firstMutation === null) firstMutation = now - start;
      lastMutation = now;
    });
    mutationObserver.observe(document.querySelector('.app-shell') || document.body, {
      subtree: true, childList: true, attributes: true, characterData: true,
    });
    button.click();
    let feedback = null;
    let routeVisible = null;
    let useful = null;
    let settled = null;
    const deadline = start + 8000;
    while (performance.now() < deadline) {
      const now = performance.now();
      if (feedback === null && button.matches('.active,[aria-current="page"]')) feedback = now - start;
      if (routeVisible === null && document.querySelector(routeSelector)) routeVisible = now - start;
      if (useful === null && document.querySelector(usefulSelector)) useful = now - start;
      if (routeVisible !== null && useful !== null && now - lastMutation >= 220) {
        settled = now - start;
        break;
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    mutationObserver.disconnect();
    observer?.disconnect();
    const memory = performance.memory;
    const react = [];
    const root = document.getElementById('root');
    const reactKey = root && Object.keys(root).find((name) => name.startsWith('__reactContainer$'));
    const stack = reactKey ? [root[reactKey]] : [];
    const seen = new Set();
    const measuredNames = new Set([
      'App', 'HomeDashboard', 'AppShell', 'DashboardSidebar', 'DashboardTopBar',
      'ReferenceHomeSection', 'LiveTvSection', 'MoviesSection', 'SeriesSection',
      'SearchSection', 'FavoritesSection', 'DownloadsSection', 'SettingsSection',
    ]);
    while (stack.length) {
      const fiber = stack.pop();
      if (!fiber || seen.has(fiber)) continue;
      seen.add(fiber);
      const name = typeof fiber.type === 'function'
        ? (fiber.type.displayName || fiber.type.name || '')
        : '';
      if (measuredNames.has(name)) react.push({
        name,
        actualDurationMs: fiber.actualDuration,
        selfBaseDurationMs: fiber.selfBaseDuration,
        treeBaseDurationMs: fiber.treeBaseDuration,
      });
      if (fiber.sibling) stack.push(fiber.sibling);
      if (fiber.child) stack.push(fiber.child);
    }
    return {
      label,
      feedbackMs: feedback,
      firstMutationMs: firstMutation,
      routeVisibleMs: routeVisible,
      usefulContentMs: useful,
      settledMs: settled,
      longTasks,
      longTaskTotalMs: longTasks.reduce((sum, task) => sum + task.duration, 0),
      react,
      heapUsed: memory?.usedJSHeapSize || null,
      domElements: document.getElementsByTagName('*').length,
    };
  })()`;
}

const ROUTES = [
  ['Live TV', '.live-tv-page', '.live-tv-channel-row,.live-tv-empty-state'],
  ['Movies', '.movies-page:not(.series-page)', '.movies-poster-card,.movies-state'],
  ['Series', '.series-page', '.series-poster-card,.series-state'],
  ['Search', '.search-page', '.search-discovery-state,.recent-searches,.search-results,.search-message-state'],
  ['Watchlist', '.watchlist-page', '.watchlist-card,.watchlist-empty'],
  ['Downloads', '.downloads-page', '.downloads-list,.downloads-empty,.downloads-premium-gate'],
  ['Settings', '.settings-reference-section', '.settings-reference-panel,.settings-reference-tabs'],
  ['Home', '.reference-home', '.reference-home-row,.reference-home-empty'],
];

async function runRoutes(page) {
  const results = [];
  for (const route of ROUTES) {
    results.push(await evaluate(page, routeExpression(...route)));
    await delay(300);
  }
  return results;
}

async function runLoops(page, browser, count) {
  const cycles = [];
  for (let index = 1; index <= count; index += 1) {
    const routes = await runRoutes(page);
    const memory = await snapshot(page, browser, true);
    cycles.push({ index, routes, memory });
  }
  return cycles;
}

async function trustedClick(page, selector) {
  const rect = await evaluate(page, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const bounds = element.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  })()`);
  if (!rect) throw new Error(`Click target unavailable: ${selector}`);
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1,
  });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1,
  });
}

async function measureFullscreen(page) {
  const selector = '.fullscreen-control';
  const pending = evaluate(page, `new Promise((resolve) => {
    const startedAt = performance.now();
    const finish = (status) => resolve({
      status,
      elapsedMs: performance.now() - startedAt,
      fullscreen: Boolean(document.fullscreenElement),
    });
    document.addEventListener('fullscreenchange', () => finish('changed'), { once: true });
    window.setTimeout(() => finish('timeout'), 3000);
  })`);
  await delay(40);
  await trustedClick(page, selector);
  return pending;
}

async function measureSeek(page, fraction) {
  const selector = '.timeline-scrubber';
  const target = Math.min(0.98, Math.max(0.02, fraction));
  const rect = await evaluate(page, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const bounds = element.getBoundingClientRect();
    return {
      x: bounds.left + bounds.width * ${target},
      y: bounds.top + bounds.height / 2,
      duration: Number(element.getAttribute('aria-valuemax')) || 0,
      before: Number(element.getAttribute('aria-valuenow')) || 0,
    };
  })()`);
  if (!rect) throw new Error('Timeline is unavailable.');
  const pending = evaluate(page, `new Promise((resolve) => {
    const element = document.querySelector(${JSON.stringify(selector)});
    const video = document.querySelector('video');
    const startedAt = performance.now();
    let uiFeedbackMs = null;
    let seekingMs = null;
    let seekedMs = null;
    let playingMs = null;
    let bufferingSeen = false;
    video?.addEventListener('seeking', () => { seekingMs ??= performance.now() - startedAt; }, { once: true });
    video?.addEventListener('seeked', () => { seekedMs ??= performance.now() - startedAt; }, { once: true });
    video?.addEventListener('playing', () => { playingMs ??= performance.now() - startedAt; }, { once: true });
    const poll = () => {
      const elapsed = performance.now() - startedAt;
      const played = parseFloat(element?.style.getPropertyValue('--played')) || 0;
      if (uiFeedbackMs === null && Math.abs(played - ${target * 100}) < 1) uiFeedbackMs = elapsed;
      const buffering = Boolean(document.querySelector('.seek-buffering-indicator'));
      bufferingSeen ||= buffering;
      const ready = video && video.readyState >= 3 && !video.seeking;
      if (uiFeedbackMs !== null && ready && ((seekedMs !== null) || (bufferingSeen && !buffering))) {
        resolve({
          status: 'complete', elapsedMs: elapsed, uiFeedbackMs, seekingMs, seekedMs, playingMs,
          bufferingSeen, before: ${rect.before}, target: ${rect.duration * target},
          after: Number(element?.getAttribute('aria-valuenow')) || 0,
          mediaTime: video.currentTime, readyState: video.readyState,
        });
        return;
      }
      if (elapsed > 25000) {
        resolve({
          status: 'timeout', elapsedMs: elapsed, uiFeedbackMs, seekingMs, seekedMs, playingMs,
          bufferingSeen, before: ${rect.before}, target: ${rect.duration * target},
          after: Number(element?.getAttribute('aria-valuenow')) || 0,
          mediaTime: video?.currentTime || 0, readyState: video?.readyState || 0,
        });
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  })`);
  await delay(40);
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1,
  });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1,
  });
  return pending;
}

async function measureScroll(page, routeLabel, scrollSelector) {
  await evaluate(page, `(() => {
    const button = Array.from(document.querySelectorAll('button')).find((candidate) => candidate.textContent.trim().startsWith(${JSON.stringify(routeLabel)}));
    if (!button) throw new Error('Route button is unavailable.');
    button.click();
  })()`);
  await delay(700);
  return evaluate(page, `new Promise((resolve) => {
    const element = document.querySelector(${JSON.stringify(scrollSelector)});
    if (!element) { resolve({ error: 'Scroll element is unavailable.' }); return; }
    const frameTimes = [];
    const longTasks = [];
    const rowCounts = [];
    const observer = typeof PerformanceObserver === 'function'
      ? new PerformanceObserver((list) => list.getEntries().forEach((entry) => longTasks.push(entry.duration)))
      : null;
    try { observer?.observe({ type: 'longtask', buffered: false }); } catch {}
    const startedAt = performance.now();
    let previous = startedAt;
    let direction = 1;
    const step = () => {
      const now = performance.now();
      frameTimes.push(now - previous);
      previous = now;
      rowCounts.push(document.querySelectorAll('.live-tv-channel-row').length);
      if (now - startedAt >= 2500) {
        observer?.disconnect();
        const sorted = [...frameTimes].sort((a, b) => a - b);
        resolve({
          frames: frameTimes.length,
          averageMs: frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length,
          p95Ms: sorted[Math.floor(sorted.length * 0.95)] || 0,
          maxMs: Math.max(...frameTimes),
          over20Ms: frameTimes.filter((value) => value > 20).length,
          over33Ms: frameTimes.filter((value) => value > 33).length,
          over50Ms: frameTimes.filter((value) => value > 50).length,
          longTasks,
          maximumRows: Math.max(...rowCounts),
          finalRows: rowCounts.at(-1),
        });
        return;
      }
      if (element.scrollTop >= element.scrollHeight - element.clientHeight - 4) direction = -1;
      if (element.scrollTop <= 0 && now - startedAt > 300) direction = 1;
      element.scrollTop += direction * Math.max(160, element.clientHeight * 0.42);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  })`);
}

async function measureSeriesDetail(page) {
  await evaluate(page, `(() => {
    const button = Array.from(document.querySelectorAll('button')).find((candidate) => candidate.textContent.trim().startsWith('Series'));
    if (!button) throw new Error('Series route is unavailable.');
    button.click();
  })()`);
  await delay(700);
  return evaluate(page, `new Promise((resolve) => {
    const card = document.querySelector('.series-poster-button');
    if (!card) { resolve({ error: 'Series card is unavailable.' }); return; }
    const startedAt = performance.now();
    let firstFeedbackMs = null;
    let detailVisibleMs = null;
    let episodesVisibleMs = null;
    let lastMutation = startedAt;
    const observer = new MutationObserver(() => {
      const now = performance.now();
      firstFeedbackMs ??= now - startedAt;
      lastMutation = now;
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    card.click();
    const poll = () => {
      const now = performance.now();
      if (detailVisibleMs === null && document.querySelector('.series-catalog-detail-layer')) detailVisibleMs = now - startedAt;
      const episodeCount = document.querySelectorAll('.catalog-detail-episode').length;
      if (episodesVisibleMs === null && episodeCount > 0) episodesVisibleMs = now - startedAt;
      if ((episodesVisibleMs !== null && now - lastMutation > 300) || now - startedAt > 10000) {
        observer.disconnect();
        resolve({
          firstFeedbackMs,
          detailVisibleMs,
          episodesVisibleMs,
          elapsedMs: now - startedAt,
          episodeCount,
          seasonCount: document.querySelectorAll('.catalog-season-tabs button').length,
          title: document.querySelector('.catalog-detail-copy h1')?.textContent || '',
          images: document.querySelectorAll('.series-catalog-detail-layer img').length,
        });
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  })`);
}

async function playFirstEpisode(page) {
  return evaluate(page, `new Promise((resolve) => {
    const episode = document.querySelector('.catalog-detail-episode');
    if (!episode) { resolve({ error: 'Episode is unavailable.' }); return; }
    const startedAt = performance.now();
    let firstFeedbackMs = null;
    let playerVisibleMs = null;
    let controlsVisibleMs = null;
    let lastMutation = startedAt;
    const observer = new MutationObserver(() => {
      const now = performance.now();
      firstFeedbackMs ??= now - startedAt;
      lastMutation = now;
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    episode.click();
    const poll = () => {
      const now = performance.now();
      if (playerVisibleMs === null && document.querySelector('.player-route-layer')) playerVisibleMs = now - startedAt;
      if (controlsVisibleMs === null && document.querySelector('.player-center-transport')) controlsVisibleMs = now - startedAt;
      if ((controlsVisibleMs !== null && now - lastMutation > 220) || now - startedAt > 10000) {
        observer.disconnect();
        const video = document.querySelector('video');
        resolve({
          firstFeedbackMs,
          playerVisibleMs,
          controlsVisibleMs,
          elapsedMs: now - startedAt,
          video: video ? { readyState: video.readyState, networkState: video.networkState, width: video.videoWidth, height: video.videoHeight } : null,
        });
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  })`);
}

async function exitPlayer(page) {
  return evaluate(page, `new Promise((resolve) => {
    const button = Array.from(document.querySelectorAll('.player-route-layer button')).find((candidate) => candidate.textContent.trim().startsWith('Home'));
    if (!button) { resolve({ error: 'Player Home button is unavailable.' }); return; }
    const startedAt = performance.now();
    let firstFeedbackMs = null;
    let playerRemovedMs = null;
    const observer = new MutationObserver(() => { firstFeedbackMs ??= performance.now() - startedAt; });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    button.click();
    const poll = () => {
      const elapsed = performance.now() - startedAt;
      if (playerRemovedMs === null && !document.querySelector('.player-route-layer')) playerRemovedMs = elapsed;
      if (playerRemovedMs !== null || elapsed > 8000) {
        observer.disconnect();
        resolve({ firstFeedbackMs, playerRemovedMs, elapsedMs: elapsed, videos: document.querySelectorAll('video').length });
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  })`);
}

async function measureLiveSearch(page, query) {
  return evaluate(page, `new Promise((resolve) => {
    const input = document.querySelector('.live-tv-page input');
    if (!input) { resolve({ error: 'Live search input is unavailable.' }); return; }
    const startedAt = performance.now();
    let inputFeedbackMs = null;
    let resultsMs = null;
    const originalCount = document.querySelectorAll('.live-tv-channel-row').length;
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    descriptor.set.call(input, ${JSON.stringify(query)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const poll = () => {
      const elapsed = performance.now() - startedAt;
      if (inputFeedbackMs === null && input.value === ${JSON.stringify(query)}) inputFeedbackMs = elapsed;
      const busy = document.body.innerText.includes('Searching…');
      const rows = document.querySelectorAll('.live-tv-channel-row').length;
      if (inputFeedbackMs !== null && !busy && rows > 0 && elapsed > 230) resultsMs ??= elapsed;
      if (resultsMs !== null || elapsed > 15000) {
        resolve({ inputFeedbackMs, resultsMs, elapsedMs: elapsed, originalCount, rows, busy });
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  })`);
}

async function runResponsiveQa(page, browser, targetId) {
  const { windowId } = await browser.send('Browser.getWindowForTarget', { targetId });
  const sizes = [[1536, 960], [1200, 820], [900, 760]];
  const results = [];
  for (const [width, height] of sizes) {
    await browser.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal', width, height } });
    await delay(350);
    const routes = await runRoutes(page);
    const layout = await evaluate(page, `(() => ({
      innerWidth,
      innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      visibleButtons: Array.from(document.querySelectorAll('button')).filter((button) => {
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.left < innerWidth && rect.top < innerHeight;
      }).length,
    }))()`);
    results.push({ requested: { width, height }, layout, routeFeedback: routes.map(({ label, feedbackMs, longTaskTotalMs }) => ({ label, feedbackMs, longTaskTotalMs })) });
  }
  return results;
}

async function currentLayoutQa(page) {
  const routes = await runRoutes(page);
  const layout = await evaluate(page, `(() => ({
    innerWidth,
    innerHeight,
    documentWidth: document.documentElement.scrollWidth,
    documentHeight: document.documentElement.scrollHeight,
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
  }))()`);
  return { layout, routeFeedback: routes.map(({ label, feedbackMs, longTaskTotalMs }) => ({ label, feedbackMs, longTaskTotalMs })) };
}

async function viewportLayoutQa(page, width, height) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  try {
    await delay(250);
    return await currentLayoutQa(page);
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
}

async function runFeatureQa(page) {
  return evaluate(page, `new Promise(async (resolve) => {
    const clickText = (selector, text) => {
      const button = Array.from(document.querySelectorAll(selector)).find((candidate) => candidate.textContent.trim().startsWith(text));
      button?.click();
      return Boolean(button);
    };
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    clickText('.sidebar-nav button', 'Settings');
    await wait(350);
    clickText('.settings-reference-tabs button', 'Sources');
    await wait(700);
    const sources = {
      visible: Boolean(document.querySelector('.settings-source-manager')),
      connectedCount: document.querySelectorAll('.playlist-manager-item').length,
      textAvailable: Boolean(document.querySelector('.settings-source-manager')?.textContent.trim()),
    };
    clickText('.settings-reference-tabs button', 'Account');
    await wait(120);
    const account = {
      visible: Boolean(document.querySelector('[aria-label="Account settings"]')),
      profileButtonVisible: Boolean(document.querySelector('.reference-profile')),
      profileImageVisible: Boolean(document.querySelector('.reference-profile img')),
    };
    document.querySelector('[aria-label="Account settings"] .settings-row-action')?.click();
    await wait(150);
    account.manageSubviewVisible = Boolean(document.querySelector('.settings-account-identity'));
    account.avatarVisible = Boolean(document.querySelector('.settings-account-avatar'));
    account.savedProfileImageVisible = Boolean(document.querySelector('.settings-account-avatar img'));
    document.querySelector('.settings-subview-back')?.click();
    await wait(100);
    clickText('.settings-reference-tabs button', 'General');
    await wait(100);
    const themeSelect = document.querySelector('select[aria-label="Appearance theme"]');
    const originalTheme = themeSelect?.value || '';
    const alternateTheme = Array.from(themeSelect?.options || []).map((option) => option.value).find((value) => value !== originalTheme) || '';
    if (themeSelect && alternateTheme) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      descriptor.set.call(themeSelect, alternateTheme);
      themeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await wait(180);
    const appliedAlternate = document.documentElement.dataset.nexoraTheme;
    if (themeSelect && originalTheme) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      descriptor.set.call(themeSelect, originalTheme);
      themeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await wait(180);
    const restoredTheme = document.documentElement.dataset.nexoraTheme;
    clickText('.sidebar-premium-card button', 'Premium');
    await wait(350);
    const premium = {
      modalVisible: Boolean(document.querySelector('.premium-upgrade-modal')),
      plans: document.querySelectorAll('.premium-upgrade-plans button').length,
    };
    document.querySelector('button[aria-label="Close premium plans"]')?.click();
    await wait(120);
    clickText('.sidebar-nav button', 'Live TV');
    await wait(650);
    const epg = {
      previewVisible: Boolean(document.querySelector('.live-tv-preview-panel')),
      selectedChannelVisible: Boolean(document.querySelector('.live-tv-preview-copy h2')),
      programmeState: document.querySelector('.live-tv-programme-title')?.textContent?.trim() || document.querySelector('.live-tv-preview-copy')?.textContent?.slice(0, 160) || '',
    };
    resolve({
      authenticated: !document.querySelector('.auth-page-reference') && Boolean(document.querySelector('.dashboard-app')),
      sources,
      account,
      theme: { originalTheme, alternateTheme, appliedAlternate, restoredTheme },
      premium,
      epg,
    });
  })`);
}

async function main() {
  const command = process.argv[2] || 'snapshot';
  const { page, browser, targetId } = await getClients();
  try {
    let result;
    if (command === 'snapshot') result = await snapshot(page, browser, false);
    else if (command === 'gc-snapshot') result = await snapshot(page, browser, true);
    else if (command === 'routes') result = await runRoutes(page);
    else if (command === 'loops') result = await runLoops(page, browser, Math.max(1, Number(process.argv[3]) || 1));
    else if (command === 'fullscreen') result = await measureFullscreen(page);
    else if (command === 'seek') result = await measureSeek(page, Number(process.argv[3]) || 0.75);
    else if (command === 'scroll-live') result = await measureScroll(page, 'Live TV', '.live-tv-channel-list');
    else if (command === 'series-detail') result = await measureSeriesDetail(page);
    else if (command === 'play-first-episode') result = await playFirstEpisode(page);
    else if (command === 'exit-player') result = await exitPlayer(page);
    else if (command === 'live-search') result = await measureLiveSearch(page, process.argv[3] || 'bbc');
    else if (command === 'responsive') result = await runResponsiveQa(page, browser, targetId);
    else if (command === 'layout-routes') result = await currentLayoutQa(page);
    else if (command === 'viewport-routes') result = await viewportLayoutQa(page, Number(process.argv[3]), Number(process.argv[4]));
    else if (command === 'features-qa') result = await runFeatureQa(page);
    else throw new Error(`Unknown command: ${command}`);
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
