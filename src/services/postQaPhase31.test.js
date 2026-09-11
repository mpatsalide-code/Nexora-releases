import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const cssPath = new URL('../styles/index.css', import.meta.url);
const playerPath = new URL('../player/HlsPlayer.jsx', import.meta.url);
const loginPath = new URL('../pages/LoginPage.jsx', import.meta.url);
const dashboardPath = new URL('../pages/HomeDashboard.jsx', import.meta.url);
const premiumPath = new URL('../components/PremiumUpgradeModal.jsx', import.meta.url);
const sidebarPath = new URL('../components/DashboardSidebar.jsx', import.meta.url);
const appPath = new URL('../App.jsx', import.meta.url);

test('sidebar wordmark keeps the supplied asset inside its aspect-ratio wrapper', async () => {
  const css = await readFile(cssPath, 'utf8');
  const finalSidebarRule = css.slice(css.lastIndexOf('.sidebar-brand .sidebar-wordmark {'));
  assert.match(finalSidebarRule, /width:\s*148px/);
  assert.match(finalSidebarRule, /overflow:\s*visible/);
  assert.match(finalSidebarRule, /\.sidebar-brand \.sidebar-wordmark \.nexora-wordmark-layer\s*{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*object-fit:\s*contain/s);
  assert.doesNotMatch(finalSidebarRule, /width:\s*130\.4%/);
});

test('Series feedback reserves only the visible Up Next rail width', async () => {
  const css = await readFile(cssPath, 'utf8');
  assert.match(css, /\.hls-player\.content-series:not\(:fullscreen\) \.player-feedback-layer\s*{\s*right:\s*288px/);
  assert.match(css, /@media \(max-width:\s*1200px\)[\s\S]*?content-series:not\(:fullscreen\)[^}]*right:\s*276px/);
  assert.match(css, /@media \(max-width:\s*1050px\)[\s\S]*?content-series:not\(:fullscreen\)[^}]*right:\s*0/);
});

test('Login uses the static brand panel without carousel controls or timers', async () => {
  const source = await readFile(loginPath, 'utf8');
  assert.match(source, /LoginBrandPanel/);
  assert.doesNotMatch(source, /LoginShowcase|nextLoginShowcaseIndex|previousLoginShowcaseIndex|setInterval/);
  assert.doesNotMatch(source, /auth-divider-reference/);
});

test('all Player fullscreen entry points use the guarded lifecycle handler', async () => {
  const playerSource = await readFile(playerPath, 'utf8');
  assert.match(playerSource, /fullscreenTransitionRef\.current/);
  assert.match(playerSource, /NEXORA_FULLSCREEN_REQUEST/);
  assert.match(playerSource, /NEXORA_FULLSCREEN_CHANGED/);
  assert.match(playerSource, /getPlayerKeybindAction/);
  assert.match(playerSource, /action\.command === 'toggleFullscreen'[\s\S]*?(toggleFullscreen\(\)|toggleFullscreenRef\.current\(\))/);
});

test('Player initializes AirPlay state before Stats captures its presentation dependency', async () => {
  const playerSource = await readFile(playerPath, 'utf8');
  const airplayDeclaration = playerSource.indexOf('const airplayActive = Boolean(airplayStatus?.active);');
  const statsEffect = playerSource.indexOf('const sample = () => setPlaybackStats');
  assert.ok(airplayDeclaration >= 0, 'AirPlay state declaration must exist');
  assert.ok(statsEffect >= 0, 'Stats sampling effect must exist');
  assert.ok(airplayDeclaration < statsEffect, 'Stats must not reference airplayActive before initialization');
});

test('PiP navigation reveals the selected dashboard route without destroying playback state', async () => {
  const appSource = await readFile(appPath, 'utf8');
  const exitHandler = appSource.indexOf('const requestPlayerExit = useCallback');
  const routeReveal = appSource.indexOf("setActiveView('home');", exitHandler);
  const pipBranch = appSource.indexOf('document.pictureInPictureElement', exitHandler);
  assert.ok(exitHandler >= 0 && routeReveal >= 0 && pipBranch >= 0);
  assert.ok(routeReveal < pipBranch, 'route must change before PiP detection/cleanup');
  assert.match(appSource, /className=\{`player-route-layer\$\{activeView === 'player' \? '' : ' is-pip-background'\}/);
});

test('Premium-only Search and Watchlist entry points stay visible but route through the shared gate', async () => {
  const dashboardSource = await readFile(dashboardPath, 'utf8');
  const sidebarSource = await readFile(sidebarPath, 'utf8');
  const premiumSource = await readFile(premiumPath, 'utf8');
  assert.match(dashboardSource, /isPremiumOnlySection/);
  assert.match(dashboardSource, /openPremiumUpgrade\(getPremiumFeatureContext\(section\)\)/);
  assert.match(sidebarSource, /sidebar-premium-lock/);
  assert.match(sidebarSource, /onPremiumFeature/);
  assert.match(premiumSource, /Choose the plan that works for you\./);
  assert.match(premiumSource, /Universal Search/);
});
