/* global Buffer setTimeout */
const http = require('node:http');

function createFixtureServer({ size = 8 * 1024 * 1024, throttleBytes = 256 * 1024, throttleMs = 2, ignoreRange = false, unknownLength = false, disconnectAfter = 0 } = {}) {
  const media = Buffer.allocUnsafe(size);
  for (let offset = 0; offset < media.length; offset += 1) media[offset] = (offset * 31 + 17) & 0xff;
  const requests = [];
  const server = http.createServer((req, res) => {
    const range = /^bytes=(\d+)-$/i.exec(String(req.headers.range || ''));
    let start = 0;
    let end = media.length - 1;
    let status = 200;
    if (range && !ignoreRange) { start = Math.min(Number(range[1]), end); status = 206; }
    const length = end - start + 1;
    requests.push({ method: req.method, range: req.headers.range || '', status, start, end, total: media.length });
    res.statusCode = status;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'video/mp4');
    if (!unknownLength) res.setHeader('Content-Length', length);
    if (status === 206) res.setHeader('Content-Range', `bytes ${start}-${end}/${media.length}`);
    if (req.method === 'HEAD') return res.end();
    let cursor = start;
    const pump = () => {
      if (disconnectAfter && cursor - start >= disconnectAfter) return res.destroy();
      if (cursor > end) return res.end();
      const chunk = media.subarray(cursor, Math.min(cursor + throttleBytes, end + 1));
      cursor += chunk.length;
      res.write(chunk);
      setTimeout(pump, throttleMs);
    };
    pump();
  });
  return { server, media, requests, listen: () => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/media.mp4`))), close: () => new Promise((resolve) => server.close(resolve)) };
}

module.exports = { createFixtureServer };
