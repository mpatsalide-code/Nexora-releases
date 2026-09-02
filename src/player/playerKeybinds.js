export const PLAYER_KEYBINDS_VERSION = 1;

export const PLAYER_KEYBIND_ACTIONS = Object.freeze([
  { id: 'playPause', command: 'togglePlayback', group: 'Playback', label: 'Play / Pause', defaultKey: 'Space' },
  { id: 'playPauseAlternate', command: 'togglePlayback', group: 'Playback', label: 'Alternate Play / Pause', defaultKey: 'KeyK' },
  { id: 'seekForward', command: 'seekForward', group: 'Playback', label: 'Seek Forward', defaultKey: 'ArrowRight' },
  { id: 'seekBackward', command: 'seekBackward', group: 'Playback', label: 'Seek Backward', defaultKey: 'ArrowLeft' },
  { id: 'seekForwardAlternate', command: 'seekForward', group: 'Playback', label: 'Alternate Seek Forward', defaultKey: 'KeyL' },
  { id: 'seekBackwardAlternate', command: 'seekBackward', group: 'Playback', label: 'Alternate Seek Backward', defaultKey: 'KeyJ' },
  { id: 'volumeUp', command: 'volumeUp', group: 'Audio', label: 'Volume Up', defaultKey: 'ArrowUp' },
  { id: 'volumeDown', command: 'volumeDown', group: 'Audio', label: 'Volume Down', defaultKey: 'ArrowDown' },
  { id: 'toggleMute', command: 'toggleMute', group: 'Audio', label: 'Mute / Unmute', defaultKey: 'KeyM' },
  { id: 'toggleFullscreen', command: 'toggleFullscreen', group: 'Display', label: 'Toggle Fullscreen', defaultKey: 'KeyF' },
  { id: 'togglePip', command: 'togglePip', group: 'Display', label: 'Picture in Picture', defaultKey: 'KeyP' },
  { id: 'nextChannel', command: 'nextChannel', group: 'Live TV', label: 'Next Channel', defaultKey: 'PageDown' },
  { id: 'previousChannel', command: 'previousChannel', group: 'Live TV', label: 'Previous Channel', defaultKey: 'PageUp' },
  { id: 'lastChannel', command: 'lastChannel', group: 'Live TV', label: 'Last Channel', defaultKey: 'Backquote' },
]);

export const DEFAULT_PLAYER_KEYBINDS = Object.freeze(
  Object.fromEntries(PLAYER_KEYBIND_ACTIONS.map((action) => [action.id, action.defaultKey])),
);

const KEY_ALIASES = Object.freeze({
  ' ': 'Space',
  Spacebar: 'Space',
  Esc: 'Escape',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
});

const PUNCTUATION_LABELS = Object.freeze({
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
});

function normalizeRawKey(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (KEY_ALIASES[raw]) return KEY_ALIASES[raw];
  if (/^[a-z]$/i.test(raw)) return `Key${raw.toUpperCase()}`;
  if (/^\d$/.test(raw)) return `Digit${raw}`;
  if (raw === 'Space') return 'Space';
  if (raw === 'Enter' || raw === 'Backspace' || raw === 'Escape') return raw;
  if (/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|PageUp|PageDown|Key[A-Z]|Digit[0-9]|Numpad[A-Za-z0-9]+|F(?:[1-9]|1[0-2])|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/.test(raw)) {
    return raw;
  }
  return '';
}

export function normalizePlayerKey(value) {
  return normalizeRawKey(value);
}

export function isValidPlayerKey(value) {
  return Boolean(normalizeRawKey(value));
}

export function normalizePlayerKeybinds(value) {
  const source = value?.bindings && typeof value.bindings === 'object'
    ? value.bindings
    : (value && typeof value === 'object' ? value : {});
  const bindings = { ...source, ...DEFAULT_PLAYER_KEYBINDS };
  for (const action of PLAYER_KEYBIND_ACTIONS) {
    const normalized = normalizeRawKey(source[action.id]);
    if (normalized) bindings[action.id] = normalized;
  }
  return {
    version: PLAYER_KEYBINDS_VERSION,
    bindings,
  };
}

export function getPlayerKeybindAction(value, keybinds) {
  const code = normalizeRawKey(value?.code || value?.key || value);
  if (!code) return null;
  const normalized = normalizePlayerKeybinds(keybinds);
  const action = PLAYER_KEYBIND_ACTIONS.find((candidate) => normalized.bindings[candidate.id] === code);
  return action || null;
}

export function getPlayerKeybindConflict(actionId, value, keybinds) {
  const code = normalizeRawKey(value);
  if (!code) return null;
  const action = PLAYER_KEYBIND_ACTIONS.find((candidate) => candidate.id === actionId);
  if (!action) return null;
  const normalized = normalizePlayerKeybinds(keybinds);
  return PLAYER_KEYBIND_ACTIONS.find((candidate) => (
    candidate.id !== actionId
    && candidate.command !== action.command
    && normalized.bindings[candidate.id] === code
  )) || null;
}

export function keyEventToPlayerKey(event) {
  if (!event || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return '';
  return normalizeRawKey(event.code || event.key);
}

export function isPlayerShortcutEditableTarget(target) {
  if (!target) return false;
  const tagName = String(target.tagName || '').toLowerCase();
  return Boolean(
    target.isContentEditable
    || ['input', 'textarea', 'select', 'button', 'a', 'option'].includes(tagName)
    || target.closest?.(
      'input, textarea, select, button, a, option, '
      + '[contenteditable="true"], [role="slider"], [role="menuitem"], '
      + '[role="option"], .player-panel-backdrop, .episode-picker-popover',
    ),
  );
}

export function formatPlayerKey(value) {
  const code = normalizeRawKey(value);
  if (!code) return 'Unassigned';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (PUNCTUATION_LABELS[code]) return PUNCTUATION_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  return code;
}

export function createPlayerKeybindSettings(bindings = DEFAULT_PLAYER_KEYBINDS) {
  return normalizePlayerKeybinds({
    version: PLAYER_KEYBINDS_VERSION,
    bindings,
  });
}
