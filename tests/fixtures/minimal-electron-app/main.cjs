/* global console */
const { app, BrowserWindow } = require('electron');
console.error('E2E_MINIMAL_MAIN_LOADED');
app.whenReady().then(async () => {
  console.error('E2E_MINIMAL_READY');
  const window = new BrowserWindow({ show: false });
  await window.loadURL('data:text/html,<title>minimal</title><main>ready</main>');
  console.error('E2E_MINIMAL_WINDOW_CREATED');
});
