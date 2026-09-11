// Phase 12.2 feasibility probe. This does not create a window or media path.
const { app, sharedTexture } = require('electron');

app.whenReady().then(() => {
  const result = {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    architecture: process.arch,
    sharedTextureModule: Boolean(sharedTexture),
    canImportExternalTexture: typeof sharedTexture?.importSharedTexture === 'function'
      || typeof sharedTexture?.subtle?.importSharedTexture === 'function',
    canSendSharedTexture: typeof sharedTexture?.sendSharedTexture === 'function',
  };
  process.stdout.write(`${JSON.stringify(result)}\n`);
  app.quit();
});
