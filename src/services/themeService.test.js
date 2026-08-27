import assert from 'node:assert/strict';
import test from 'node:test';
import { NEXORA_THEME_OPTIONS, normalizeNexoraTheme } from './themeService.js';

test('theme labels are concise while persisted theme ids remain stable', () => {
  assert.deepEqual(
    NEXORA_THEME_OPTIONS.map((theme) => [theme.id, theme.displayName]),
    [
      ['classic', 'Classic'],
      ['ocean', 'Ocean'],
      ['forest', 'Forest'],
      ['midnight', 'Midnight'],
    ],
  );
  assert.equal(normalizeNexoraTheme('classic'), 'classic');
  assert.equal(normalizeNexoraTheme('ocean'), 'ocean');
  assert.equal(normalizeNexoraTheme('forest'), 'forest');
  assert.equal(normalizeNexoraTheme('midnight'), 'midnight');
});
