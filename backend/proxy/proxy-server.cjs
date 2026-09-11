const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const downloadEncryption = require('../../electron/downloadEncryption.cjs');

const DEFAULT_PORT = Number(process.env.NEXORA_PROXY_PORT || 4873);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const HLS_CONTENT_TYPES = ['application/vnd.apple.mpegurl', 'application/x-mpegurl', 'audio/mpegurl', 'audio/x-mpegurl'];
const MEDIA_EXTENSIONS = new Set(['mp4', 'm4v', 'mkv', 'avi', 'mov', 'webm', 'ts', 'm2ts', 'mpegts', 'flv']);
const STREAM_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const BLOCKED_FORWARD_HEADERS = new Set(['host', 'connection', 'content-length', 'accept-encoding']);
const GENERIC_MEDIA_CONTENT_TYPES = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/force-download']);

function writeJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  });
  res.end(JSON.stringify(payload));
}

function isManifestResponse(targetUrl, headers, bodyPreview = '') {
  const contentType = String(headers['content-type'] || '').toLowerCase();
  const pathname = new URL(targetUrl).pathname.toLowerCase();

  return (
    pathname.endsWith('.m3u') ||
    pathname.endsWith('.m3u8') ||
    HLS_CONTENT_TYPES.some((type) => contentType.includes(type)) ||
    bodyPreview.trimStart().startsWith('#EXTM3U')
  );
}

function getPathExtension(targetUrl) {
  try {
    const pathname = new URL(targetUrl).pathname.toLowerCase();
    return pathname.match(/\.([a-z0-9]+)$/i)?.[1] || '';
  } catch {
    return '';
  }
}

function isKnownMediaPath(targetUrl) {
  return MEDIA_EXTENSIONS.has(getPathExtension(targetUrl));
}

function shouldSynthesizeRangeRequest(targetUrl) {
  if (/\/live\//i.test(String(targetUrl || ''))) return false;
  return new Set(['mp4', 'm4v', 'mov', 'webm']).has(getPathExtension(targetUrl));
}

function getMediaContentType(targetUrl) {
  switch (getPathExtension(targetUrl)) {
    case 'm3u':
    case 'm3u8':
      return 'application/vnd.apple.mpegurl';
    case 'mp4':
    case 'm4v':
      return 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    case 'webm':
      return 'video/webm';
    case 'ts':
    case 'm2ts':
    case 'mpegts':
      return 'video/mp2t';
    case 'flv':
      return 'video/x-flv';
    case 'mkv':
      return 'video/x-matroska';
    case 'avi':
      return 'video/x-msvideo';
    default:
      return '';
  }
}

function getMediaHeaderOverrides(targetUrl, upstreamHeaders = {}, bodyPreview = '') {
  const inferredType = getMediaContentType(targetUrl);
  const overrides = {};
  if (bodyPreview.trimStart().startsWith('#EXTM3U')) overrides['Content-Type'] = 'application/vnd.apple.mpegurl';
  if (!inferredType) return overrides;

  const contentType = String(upstreamHeaders['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (GENERIC_MEDIA_CONTENT_TYPES.has(contentType) || contentType.startsWith('text/plain')) {
    overrides['Content-Type'] = inferredType;
  }
  if (Number(upstreamHeaders['content-length'] || 0) === 0 && isKnownMediaPath(targetUrl)) {
    overrides['Content-Length'] = undefined;
  }
  return overrides;
}

function getUpstreamHeaders(req) {
  const headers = {
    'User-Agent': STREAM_USER_AGENT,
    Accept: req.headers.accept || '*/*',
    'Accept-Encoding': 'identity',
  };

  for (const headerName of ['range', 'if-range', 'if-none-match', 'if-modified-since', 'authorization', 'referer', 'origin']) {
    if (req.headers[headerName]) {
      headers[headerName] = req.headers[headerName];
    }
  }

  for (const [headerName, headerValue] of Object.entries(req.proxyHeaders || {})) {
    if (!headerValue || BLOCKED_FORWARD_HEADERS.has(headerName.toLowerCase())) continue;
    headers[headerName] = String(headerValue);
  }

  if (!headers.Referer && req.targetUrl) {
    try {
      const parsed = new URL(req.targetUrl);
      headers.Referer = `${parsed.protocol}//${parsed.host}/`;
    } catch {
      // Ignore malformed referer fallback; URL validation happens before proxying.
    }
  }

  if (!headers.range && req.method !== 'HEAD' && req.targetUrl && shouldSynthesizeRangeRequest(req.targetUrl)) {
    headers.Range = 'bytes=0-1048575';
  }

  return headers;
}

function getResponseHeaders(upstreamHeaders, overrides = {}) {
  const safeOverrides = Object.fromEntries(
    Object.entries(overrides).filter(([, value]) => value !== undefined),
  );
  const headers = {
    ...upstreamHeaders,
    ...safeOverrides,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  };

  if (overrides['Content-Length'] !== undefined || overrides['content-length'] !== undefined) {
    delete headers['content-length'];
  }

  for (const headerName of ['content-encoding', 'transfer-encoding']) {
    if (safeOverrides[headerName] === undefined) {
      delete headers[headerName];
    }
  }

  return headers;
}

function logProxyDelivery(req, upstreamRes, targetUrl, redirectCount, mode) {
  if (process.env.NEXORA_PROXY_DEBUG !== '1') return;
  try {
    console.info('Nexora proxy delivery.', {
      proxied: true,
      redirectFollowed: redirectCount > 0,
      status: upstreamRes.statusCode || 0,
      contentType: upstreamRes.headers['content-type'] || '',
      rangeRequest: Boolean(req.headers.range),
      contentRange: Boolean(upstreamRes.headers['content-range']),
      acceptRanges: upstreamRes.headers['accept-ranges'] || '',
      extension: getPathExtension(targetUrl) || 'unknown',
      mode,
    });
  } catch {
    // Diagnostics are optional and must not affect playback.
  }
}

function toAbsoluteMediaUrl(mediaUrl, baseUrl) {
  try {
    return new URL(mediaUrl, baseUrl).toString();
  } catch {
    return mediaUrl;
  }
}

function toProxyUrl(req, mediaUrl) {
  if (!mediaUrl || mediaUrl.startsWith('data:') || mediaUrl.startsWith('blob:')) {
    return mediaUrl;
  }

  const absoluteUrl = toAbsoluteMediaUrl(mediaUrl, req.targetUrl);
  const origin = `http://${req.headers.host || `127.0.0.1:${DEFAULT_PORT}`}`;

  if (absoluteUrl.startsWith(`${origin}/proxy?url=`)) {
    return absoluteUrl;
  }

  return `${origin}/proxy?url=${encodeURIComponent(absoluteUrl)}${req.proxyHeaderParam || ''}`;
}

function rewriteManifest(req, text) {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="${toProxyUrl(req, uri)}"`);
      }

      return toProxyUrl(req, trimmed);
    })
    .join('\n');
}

function proxyRequest(req, res, targetUrl, redirectCount = 0) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    writeJson(res, 400, { error: 'Invalid target URL.' });
    return;
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    writeJson(res, 400, { error: 'Only http and https streams are supported.' });
    return;
  }

  const client = parsed.protocol === 'https:' ? https : http;
  req.targetUrl = parsed.toString();

  const upstream = client.request(
    parsed,
    {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: getUpstreamHeaders(req),
      rejectUnauthorized: false,
    },
    (upstreamRes) => {
      if ([301, 302, 303, 307, 308].includes(upstreamRes.statusCode || 0) && upstreamRes.headers.location) {
        upstreamRes.resume();
        if (redirectCount >= 5) {
          writeJson(res, 508, { error: 'Too many stream redirects.' });
          return;
        }
        proxyRequest(req, res, new URL(upstreamRes.headers.location, parsed).toString(), redirectCount + 1);
        return;
      }

      if (req.method === 'HEAD') {
        res.writeHead(upstreamRes.statusCode || 200, getResponseHeaders(upstreamRes.headers, getMediaHeaderOverrides(parsed.toString(), upstreamRes.headers)));
        res.end();
        return;
      }

      const contentType = String(upstreamRes.headers['content-type'] || '').toLowerCase();
      const isRangeRequest = Boolean(req.headers.range);
      const knownMediaPath = isKnownMediaPath(parsed.toString());
      const manifestResponse = isManifestResponse(parsed.toString(), upstreamRes.headers);
      const shouldInspectBody =
        manifestResponse ||
        (!isRangeRequest && !knownMediaPath && (
          contentType.startsWith('text/') ||
          contentType.includes('json') ||
          contentType.includes('xml')
        ));

      if (!shouldInspectBody) {
        logProxyDelivery(req, upstreamRes, parsed.toString(), redirectCount, 'stream');
        res.writeHead(upstreamRes.statusCode || 200, getResponseHeaders(upstreamRes.headers, getMediaHeaderOverrides(parsed.toString(), upstreamRes.headers)));
        upstreamRes.pipe(res);
        return;
      }

      const chunks = [];
      upstreamRes.on('data', (chunk) => chunks.push(chunk));
      upstreamRes.on('end', () => {
        const body = Buffer.concat(chunks);
        const preview = body.subarray(0, 256).toString('utf8');

        if (!req.rewriteManifest || !isManifestResponse(parsed.toString(), upstreamRes.headers, preview)) {
          logProxyDelivery(req, upstreamRes, parsed.toString(), redirectCount, 'buffered');
          res.writeHead(upstreamRes.statusCode || 200, getResponseHeaders(upstreamRes.headers, getMediaHeaderOverrides(parsed.toString(), upstreamRes.headers, preview)));
          res.end(body);
          return;
        }

        const rewritten = rewriteManifest(req, body.toString('utf8'));
        logProxyDelivery(req, upstreamRes, parsed.toString(), redirectCount, 'manifest');
        res.writeHead(
          upstreamRes.statusCode || 200,
          getResponseHeaders(upstreamRes.headers, {
            'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
            'Content-Length': Buffer.byteLength(rewritten),
            'Cache-Control': 'no-store',
          }),
        );
        res.end(rewritten);
      });
    },
  );

  upstream.on('error', (error) => {
    if (res.headersSent) {
      res.destroy(error);
      return;
    }
    writeJson(res, 502, { error: error.message });
  });

  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy();
  });
  upstream.end();
}

function getLocalContentType(filePath, kind = '', contentType = '') {
  if (kind === 'manifest') return 'application/vnd.apple.mpegurl';
  if (kind === 'segment') return 'application/octet-stream';
  if (contentType && /^[\w.+-]+\/[\w.+-]+$/.test(contentType)) return contentType;
  switch (path.extname(filePath).toLowerCase()) {
    case '.m3u8':
      return 'application/vnd.apple.mpegurl';
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.mov':
      return 'video/quicktime';
    case '.webm':
      return 'video/webm';
    case '.ts':
    case '.m2ts':
    case '.mpegts':
      return 'video/mp2t';
    case '.flv':
      return 'video/x-flv';
    case '.mkv':
      return 'video/x-matroska';
    default:
      return 'application/octet-stream';
  }
}

// Resolves a download's on-disk path and rejects anything outside allowedRoot,
// since this handler is reachable by any local process on the proxy port.
function resolveSafeLocalPath(allowedRoot, requestedPath) {
  if (!allowedRoot || !requestedPath) return '';
  const resolvedRoot = path.resolve(allowedRoot);
  const resolvedPath = path.resolve(resolvedRoot, requestedPath);
  const isInsideRoot = resolvedPath === resolvedRoot || resolvedPath.startsWith(`${resolvedRoot}${path.sep}`);
  return isInsideRoot ? resolvedPath : '';
}

// Downloaded HLS manifests reference segments as bare filenames in the same
// folder (see downloadHlsToFolder in electron/main.cjs). The browser resolves
// relative URIs against the manifest's own URL path, which breaks for our
// opaque playback-grant scheme, so segment references are rewritten to
// token-scoped /local URLs here, the same way rewriteManifest() does for
// remote streams.
function rewriteLocalManifest(text, requestedDir, token) {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, filename) => (
          `URI="/local?token=${encodeURIComponent(token)}&entry=${encodeURIComponent(path.join(requestedDir, filename))}&kind=segment"`
        ));
      }
      return `/local?token=${encodeURIComponent(token)}&entry=${encodeURIComponent(path.join(requestedDir, trimmed))}&kind=segment`;
    })
    .join('\n');
}

async function serveLocalFile(req, res, allowedRoot, token, entry, kind, resolveLocalRequest) {
  if (!resolveLocalRequest) {
    writeJson(res, 403, { error: 'Offline playback is unavailable.' });
    return;
  }

  const grant = await resolveLocalRequest(token, entry);
  const filePath = grant?.filePath || '';
  const encryptionKey = grant?.encryptionKey;
  if (!filePath || !encryptionKey || !resolveSafeLocalPath(allowedRoot, path.relative(allowedRoot, filePath))) {
    writeJson(res, 403, { error: 'This download is unavailable for the current account.' });
    return;
  }

  const encHeader = await downloadEncryption.readHeader(filePath).catch(() => null);
  if (!encHeader) {
    writeJson(res, 409, { error: 'This download failed its integrity check.' });
    return;
  }

  if (kind === 'manifest') {
    try {
      const text = (await downloadEncryption.decryptWholeFile(filePath, encHeader, encryptionKey)).toString('utf8');
      const rewritten = rewriteLocalManifest(text, path.dirname(entry || grant.entry || ''), token);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Content-Length': Buffer.byteLength(rewritten),
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(req.method === 'HEAD' ? undefined : rewritten);
    } catch {
      writeJson(res, 409, { error: 'This download failed its integrity check.' });
    }
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      writeJson(res, 404, { error: 'Downloaded file was not found.' });
      return;
    }

    const contentSize = encHeader.originalSize;
    const contentType = getLocalContentType(filePath, kind, grant.contentType);
    const range = req.headers.range;

    function pipeRange(start, end) {
      return downloadEncryption.createDecryptedRangeStream(filePath, encHeader, encryptionKey, start, end).pipe(res);
    }

    if (!range) {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': contentSize,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      pipeRange(0, contentSize - 1);
      return;
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${contentSize}` });
      res.end();
      return;
    }

    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : contentSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= contentSize) {
      res.writeHead(416, { 'Content-Range': `bytes */${contentSize}` });
      res.end();
      return;
    }

    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${contentSize}`,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeRange(start, end);
  });
}

function createProxyServer(allowedLocalRoot = '', { resolveLocalRequest = null } = {}) {
  return http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const requestUrl = new URL(req.url, 'http://127.0.0.1');

    if (requestUrl.pathname === '/health') {
      writeJson(res, 200, { ok: true, service: 'nexora-proxy' });
      return;
    }

    if (requestUrl.pathname === '/local') {
      const token = requestUrl.searchParams.get('token');
      const entry = requestUrl.searchParams.get('entry') || '';
      const kind = requestUrl.searchParams.get('kind') || 'media';
      if (!token) {
        writeJson(res, 403, { error: 'Offline playback authorization is required.' });
        return;
      }
      serveLocalFile(req, res, allowedLocalRoot, token, entry, kind, resolveLocalRequest).catch((error) => {
        writeJson(res, 500, { error: error.message || 'Failed to serve local file.' });
      });
      return;
    }

    if (requestUrl.pathname !== '/proxy') {
      writeJson(res, 404, { error: 'Use /proxy?url=https://stream.example/live.m3u8' });
      return;
    }

    const targetUrl = requestUrl.searchParams.get('url');
    if (!targetUrl) {
      writeJson(res, 400, { error: 'Missing url query parameter.' });
      return;
    }

    req.rewriteManifest = requestUrl.searchParams.get('rewrite') !== '0';
    try {
      const encodedHeaders = requestUrl.searchParams.get('headers');
      req.proxyHeaderParam = encodedHeaders ? `&headers=${encodeURIComponent(encodedHeaders)}` : '';
      req.proxyHeaders = encodedHeaders
        ? JSON.parse(Buffer.from(encodedHeaders, 'base64url').toString('utf8'))
        : {};
    } catch {
      req.proxyHeaderParam = '';
      req.proxyHeaders = {};
    }
    proxyRequest(req, res, targetUrl);
  });
}

function startProxyServer({ port = DEFAULT_PORT, host = '127.0.0.1', quiet = false, allowedLocalRoot = '', resolveLocalRequest = null } = {}) {
  const server = createProxyServer(allowedLocalRoot, { resolveLocalRequest });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      if (!quiet) {
        console.log(`Nexora proxy listening on http://${host}:${port}`);
      }
      resolve(server);
    });
  });
}

if (require.main === module) {
  startProxyServer().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  createProxyServer,
  startProxyServer,
};
