const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { URL } = require('node:url');
const { getSupabaseAdmin } = require('../auth/supabaseAdmin.cjs');

const PORT = Number(process.env.NEXORA_API_PORT || 4880);
const MAX_BODY_BYTES = 1024 * 1024;
const LOCAL_DEMO_USER_ID = 'local-demo-user';
const RESOURCE_TABLES = Object.freeze({
  favorites: 'favorites',
  history: 'watch_history',
});
const RESOURCE_FIELDS = Object.freeze({
  favorites: new Set(['id', 'media_id', 'media_type', 'title', 'poster_url', 'metadata']),
  history: new Set([
    'id',
    'media_id',
    'title',
    'progress_seconds',
    'duration_seconds',
    'completed',
    'metadata',
    'watched_at',
  ]),
});
const ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'null',
]);

const memoryStore = {
  favorites: [],
  history: [],
};

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function getCorsHeaders(req) {
  const origin = req.headers.origin;
  const headers = {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Vary': 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function assertAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    throw new HttpError(403, 'Origin is not allowed.');
  }
}

function sendJson(req, res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...getCorsHeaders(req),
  });
  res.end(statusCode === 204 ? undefined : JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body is too large.');
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

async function getUserId(req) {
  const authorization = String(req.headers.authorization || '');
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    const allowLocalDemo = process.env.NODE_ENV !== 'production'
      && process.env.NEXORA_ALLOW_LOCAL_API_DEMO === 'true';
    if (allowLocalDemo) return LOCAL_DEMO_USER_ID;
    throw new HttpError(503, 'Cloud authentication is unavailable.');
  }

  if (!match?.[1]) {
    throw new HttpError(401, 'A valid Supabase access token is required.');
  }

  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data.user?.id) {
    throw new HttpError(401, 'The access token is invalid or expired.');
  }
  return data.user.id;
}

async function listRecords(resource, userId) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return memoryStore[resource].filter((item) => item.user_id === userId);
  }

  const { data, error } = await supabase
    .from(RESOURCE_TABLES[resource])
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data;
}

async function upsertRecord(resource, userId, body) {
  const writableBody = Object.fromEntries(
    Object.entries(body).filter(([key]) => RESOURCE_FIELDS[resource].has(key)),
  );
  const requestedId = writableBody.id;
  delete writableBody.id;
  const payload = {
    ...writableBody,
    id: requestedId || randomUUID(),
    user_id: userId,
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const index = memoryStore[resource].findIndex((item) => (
      item.user_id === userId
      && (item.id === payload.id || (payload.media_id && item.media_id === payload.media_id))
    ));
    if (index >= 0) {
      memoryStore[resource][index] = { ...memoryStore[resource][index], ...payload, id: memoryStore[resource][index].id };
    } else {
      memoryStore[resource].push(payload);
    }
    return index >= 0 ? memoryStore[resource][index] : payload;
  }

  const existingQuery = supabase
    .from(RESOURCE_TABLES[resource])
    .select('id')
    .eq('user_id', userId)
    .eq('media_id', payload.media_id);

  const { data: existing, error: lookupError } = await existingQuery.maybeSingle();
  if (lookupError) throw lookupError;

  const query = existing
    ? supabase
      .from(RESOURCE_TABLES[resource])
      .update({ ...writableBody, updated_at: payload.updated_at })
      .eq('id', existing.id)
      .eq('user_id', userId)
    : supabase.from(RESOURCE_TABLES[resource]).insert(payload);
  const { data, error } = await query.select().single();
  if (error) throw error;
  return data;
}

function createApiServer() {
  return http.createServer(async (req, res) => {
    try {
      assertAllowedOrigin(req);

      if (req.method === 'OPTIONS') {
        sendJson(req, res, 204, {});
        return;
      }

      const url = new URL(req.url, 'http://127.0.0.1');
      const [, scope, resource] = url.pathname.split('/');

      if (url.pathname === '/api/health') {
        sendJson(req, res, 200, { ok: true, service: 'nexora-api' });
        return;
      }

      if (scope !== 'api' || !Object.hasOwn(RESOURCE_TABLES, resource)) {
        sendJson(req, res, 404, { error: 'Unknown Nexora API endpoint.' });
        return;
      }

      const userId = await getUserId(req);

      if (req.method === 'GET') {
        sendJson(req, res, 200, { data: await listRecords(resource, userId) });
        return;
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const body = await readBody(req);
        sendJson(req, res, 200, { data: await upsertRecord(resource, userId, body) });
        return;
      }

      sendJson(req, res, 405, { error: 'Method not allowed.' });
    } catch (error) {
      const statusCode = error instanceof HttpError ? error.statusCode : 500;
      if (statusCode === 500) console.error('Nexora API request failed:', error);
      sendJson(req, res, statusCode, {
        error: statusCode === 500 ? 'The request could not be completed.' : error.message,
      });
    }
  });
}

function startApiServer(port = PORT) {
  const server = createApiServer();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      console.log(`Nexora API listening on http://127.0.0.1:${port}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startApiServer().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  createApiServer,
  startApiServer,
};
