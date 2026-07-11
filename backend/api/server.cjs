const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { URL } = require('node:url');
const { getSupabaseAdmin } = require('../auth/supabaseAdmin.cjs');

const PORT = Number(process.env.NEXORA_API_PORT || 4880);

const memoryStore = {
  favorites: [],
  history: [],
  playlists: [],
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function getUserId(req) {
  const auth = req.headers.authorization || '';
  return auth.replace(/^Bearer\s+/i, '') || 'local-demo-user';
}

async function listRecords(table, userId) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return memoryStore[table].filter((item) => item.user_id === userId || userId === 'local-demo-user');
  }

  const { data, error } = await supabase.from(table).select('*').eq('user_id', userId).order('updated_at', { ascending: false });
  if (error) throw error;
  return data;
}

async function upsertRecord(table, userId, body) {
  const payload = {
    id: body.id || randomUUID(),
    user_id: userId,
    ...body,
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const index = memoryStore[table].findIndex((item) => item.id === payload.id);
    if (index >= 0) {
      memoryStore[table][index] = payload;
    } else {
      memoryStore[table].push(payload);
    }
    return payload;
  }

  const { data, error } = await supabase.from(table).upsert(payload).select().single();
  if (error) throw error;
  return data;
}

function createApiServer() {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {});
        return;
      }

      const url = new URL(req.url, 'http://127.0.0.1');
      const [, scope, resource] = url.pathname.split('/');

      if (url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true, service: 'nexora-api' });
        return;
      }

      const allowed = new Set(['favorites', 'history', 'playlists']);
      if (scope !== 'api' || !allowed.has(resource)) {
        sendJson(res, 404, { error: 'Unknown Nexora API endpoint.' });
        return;
      }

      const userId = getUserId(req);

      if (req.method === 'GET') {
        sendJson(res, 200, { data: await listRecords(resource, userId) });
        return;
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const body = await readBody(req);
        sendJson(res, 200, { data: await upsertRecord(resource, userId, body) });
        return;
      }

      sendJson(res, 405, { error: 'Method not allowed.' });
    } catch (error) {
      sendJson(res, 500, { error: error.message });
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
