/* Development-only helper for the libmpv prototype investigation. */
const overlayTarget = process.argv[2] === '--overlay';
const expression = process.argv.slice(overlayTarget ? 3 : 2).join(' ');
const debuggingPort = Number(process.env.NEXORA_CDP_PORT) || 9222;
if (!expression) throw new Error('Pass a JavaScript expression to evaluate.');

async function main() {
  const targets = await fetch(`http://127.0.0.1:${debuggingPort}/json/list`).then((response) => response.json());
  const expectedUrl = overlayTarget ? 'http://localhost:3000/libmpv-overlay.html' : 'http://localhost:3000/';
  const target = targets.find((entry) => entry.type === 'page' && entry.url === expectedUrl);
  if (!target) throw new Error('Nexora renderer target was not found.');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP evaluation timed out.')), 60000);
    socket.addEventListener('open', () => socket.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression, awaitPromise: true, returnByValue: true },
    })));
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== 1) return;
      clearTimeout(timer);
      if (message.result?.exceptionDetails) reject(new Error(message.result.exceptionDetails.text || 'Evaluation failed.'));
      else resolve(message.result?.result?.value);
    });
    socket.addEventListener('error', () => reject(new Error('CDP socket failed.')));
  });
  socket.close();
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
