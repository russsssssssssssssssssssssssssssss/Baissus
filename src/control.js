const http = require('node:http');
const crypto = require('node:crypto');

const OVERRIDES = 'control_overrides';
const MAX_BODY = 8192;

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

function coerce(def, raw) {
  if (def.type === 'bool') return raw === true || raw === 'true' || raw === '1' || raw === 1;
  if (def.type === 'int') {
    const number = Math.floor(Number(raw));
    if (!Number.isFinite(number)) throw new Error(`${def.label}: número inválido.`);
    return Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, number));
  }
  const text = String(raw ?? '').trim().slice(0, def.maxLength || 300);
  if (def.pattern && text && !def.pattern.test(text)) throw new Error(`${def.label}: formato inválido.`);
  return text;
}

function createControl({ name, store, client, key, settings = [], actions = {}, status = () => ({}), log = console, now = Date.now }) {
  const startedAt = now();
  const byKey = new Map(settings.map((def) => [def.key, def]));
  let server = null;

  const saved = () => store.getJson(OVERRIDES, {}) || {};

  function applySaved() {
    const values = saved();
    for (const def of settings) {
      if (def.persist === false || !(def.key in values)) continue;
      try {
        def.set(coerce(def, values[def.key]));
      } catch (error) {
        log.warn?.(`Controle: ignorei ${def.key} salvo:`, error?.message || error);
      }
    }
  }

  function state() {
    return {
      name,
      tag: client?.user?.tag || null,
      ready: Boolean(client?.isReady?.()),
      pingMs: Number.isFinite(client?.ws?.ping) ? Math.round(client.ws.ping) : null,
      uptimeSec: Math.floor((now() - startedAt) / 1000),
      info: status(),
      settings: settings.map((def) => ({ key: def.key, label: def.label, type: def.type, min: def.min ?? null, max: def.max ?? null, value: def.get(), hint: def.hint || '' })),
      actions: Object.entries(actions).map(([id, action]) => ({ id, label: action.label })),
    };
  }

  function saveValues(input) {
    const next = saved();
    const done = [];
    for (const [id, raw] of Object.entries(input || {})) {
      const def = byKey.get(id);
      if (!def) throw new Error(`Configuração desconhecida: ${id}.`);
      const value = coerce(def, raw);
      def.set(value);
      if (def.persist !== false) next[id] = value;
      done.push(id);
    }
    store.setJson(OVERRIDES, next);
    return done;
  }

  async function run(id) {
    const action = actions[id];
    if (!action) throw new Error(`Ação desconhecida: ${id}.`);
    return String(await action.run());
  }

  const authorized = (request) => {
    const header = String(request.headers?.authorization || '');
    return header.startsWith('Bearer ') && crypto.timingSafeEqual(digest(header.slice(7)), digest(key));
  };

  const reply = (response, code, body) => {
    response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  };

  const readBody = (request) => new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Corpo grande demais.'));
        request.destroy();
        return;
      }
      parts.push(chunk);
    });
    request.on('end', () => {
      try {
        resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {});
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    request.on('error', reject);
  });

  async function handle(request, response) {
    const path = String(request.url || '').split('?')[0];
    if (!path.startsWith('/control/')) return reply(response, 404, { error: 'não encontrado' });
    if (!key || !authorized(request)) return reply(response, 401, { error: 'não autorizado' });
    try {
      if (request.method === 'GET' && path === '/control/state') return reply(response, 200, state());
      if (request.method === 'POST' && path === '/control/settings') {
        const body = await readBody(request);
        const done = saveValues(body.values);
        return reply(response, 200, { ok: true, saved: done, state: state() });
      }
      const match = path.match(/^\/control\/actions\/([a-z0-9-]+)$/);
      if (request.method === 'POST' && match) return reply(response, 200, { ok: true, message: await run(match[1]) });
      return reply(response, 404, { error: 'não encontrado' });
    } catch (error) {
      return reply(response, 400, { error: String(error?.message || error).slice(0, 300) });
    }
  }

  function start(port) {
    applySaved();
    if (!key || key.length < 16) {
      log.warn?.('Controle remoto desligado: defina CONTROL_KEY (mínimo 16 caracteres) nas Variables do Railway.');
      return null;
    }
    server = http.createServer((request, response) => { handle(request, response).catch(() => response.end()); });
    server.listen(port, () => log.info?.(`Controle remoto do ${name} na porta ${port}.`));
    return server;
  }

  const stop = () => server?.close();

  return { start, stop, handle, state, saveValues, run, applySaved };
}

module.exports = { createControl };
