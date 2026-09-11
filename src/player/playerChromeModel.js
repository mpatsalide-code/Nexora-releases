export const PLAYER_CONTROLS_HIDE_DELAY_MS = 10000;

export function shouldAutoHidePlayerChrome({
  playing = false,
  error = false,
  panelOpen = false,
  noticeOpen = false,
  promptOpen = false,
} = {}) {
  return Boolean(playing && !error && !panelOpen && !noticeOpen && !promptOpen);
}

export function shouldHidePlayerChrome({
  deadline = 0,
  now = Date.now(),
  ...state
} = {}) {
  return shouldAutoHidePlayerChrome(state) && Number(deadline) > 0 && Number(deadline) <= Number(now);
}
