import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const cssPath = new URL('../styles/index.css', import.meta.url);
const playerPath = new URL('../player/HlsPlayer.jsx', import.meta.url);
const loginPath = new URL('../pages/LoginPage.jsx', import.meta.url);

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
  assert.match(playerSource, /if \(event\.key\.toLowerCase\(\) === 'f'\)[\s\S]*?void toggleFullscreen\(\)/);
});
