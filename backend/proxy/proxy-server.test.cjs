const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createProxyServer } = require('./proxy-server.cjs');
const { encryptBufferToFile } = require('../../electron/downloadEncryption.cjs');

function request(port, requestPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: '127.0.0.1',
      port,
      path: requestPath,
      headers,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        statusCode: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks),
      }));
    });
    request.on('error', reject);
    request.end();
  });
}

test('local playback requires an opaque grant and decrypts only encrypted content', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-proxy-'));
  const filePath = path.join(root, 'content.nexora');
  const key = crypto.randomBytes(32);
  const plaintext = Buffer.from('protected offline media');
  await encryptBufferToFile(plaintext, filePath, key);

  const server = createProxyServer(root, {
    resolveLocalRequest: async (token, entry) => (
      token === 'grant-a' && entry === 'content.nexora'
        ? { filePath, encryptionKey: key, contentType: 'video/mp4' }
        : null
    ),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const noGrant = await request(port, '/local?path=content.nexora');
    assert.equal(noGrant.statusCode, 403);

    const wrongGrant = await request(port, '/local?token=wrong&entry=content.nexora');
    assert.equal(wrongGrant.statusCode, 403);

    const authorized = await request(port, '/local?token=grant-a&entry=content.nexora&kind=media');
    assert.equal(authorized.statusCode, 200);
    assert.deepEqual(authorized.body, plaintext);
    assert.equal(authorized.headers['content-type'], 'video/mp4');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('text/plain HLS manifests are identified by signature and served with HLS MIME', async () => {
  const upstream = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('#EXTM3U\n#EXTINF:4,\nsegment.ts\n');
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const proxy = createProxyServer(process.cwd());
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const upstreamUrl = `http://127.0.0.1:${upstream.address().port}/stream`;
  try {
    const response = await request(proxy.address().port, `/proxy?url=${encodeURIComponent(upstreamUrl)}`);
    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type'], /^application\/vnd\.apple\.mpegurl/);
    assert.match(response.body.toString('utf8'), /#EXTM3U/);
  } finally {
    await new Promise((resolve) => proxy.close(resolve));
    await new Promise((resolve) => upstream.close(resolve));
  }
});
