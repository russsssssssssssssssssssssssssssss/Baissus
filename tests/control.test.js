const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createControl } = require('../src/control');
const { openStore } = require('../src/store');

const KEY = 'chave-de-teste-123456';

function build(extra = {}) {
  const store = openStore(':memory:');
  const config = { cooldown: 15, role: '', flag: false };
  const calls = [];
  const control = createControl({
    name: 'Teste',
    store,
    client: { user: { tag: 'Bot#0001' }, isReady: () => true, ws: { ping: 42 } },
    key: KEY,
    log: { warn() {}, info() {} },
    status: () => ({ ok: true }),
    settings: [
      { key: 'cooldown', label: 'Espera', type: 'int', min: 0, max: 100, get: () => config.cooldown, set: (value) => { config.cooldown = value; } },
      { key: 'role', label: 'Cargo', type: 'text', pattern: /^\d{5,25}$/, get: () => config.role, set: (value) => { config.role = value; } },
      { key: 'flag', label: 'Ligado', type: 'bool', get: () => config.flag, set: (value) => { config.flag = value; } },
      { key: 'live', label: 'Sem persistir', type: 'bool', persist: false, get: () => false, set: (value) => { calls.push(['live', value]); } },
    ],
    actions: { 'say-hi': { label: 'Oi', run: async () => { calls.push(['hi']); return 'feito'; } } },
    ...extra,
  });
  return { store, config, calls, control };
}

async function ask(control, { method = 'GET', path, key = KEY, body } = {}) {
  const server = http.createServer((request, response) => { control.handle(request, response); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    return { status: response.status, json: await response.json() };
  } finally {
    server.close();
  }
}

test('recusa sem chave ou com chave errada', async () => {
  const { control } = build();
  assert.equal((await ask(control, { path: '/control/state', key: '' })).status, 401);
  assert.equal((await ask(control, { path: '/control/state', key: 'errada' })).status, 401);
  assert.equal((await ask(control, { path: '/outra' })).status, 404);
});

test('sem CONTROL_KEY nada responde e o servidor não sobe', async () => {
  const { control } = build({ key: '' });
  assert.equal((await ask(control, { path: '/control/state', key: 'qualquer' })).status, 401);
  assert.equal(control.start(0), null);
});

test('estado traz configurações, ações e informações', async () => {
  const { control } = build();
  const { status, json } = await ask(control, { path: '/control/state' });
  assert.equal(status, 200);
  assert.equal(json.tag, 'Bot#0001');
  assert.equal(json.pingMs, 42);
  assert.deepEqual(json.info, { ok: true });
  assert.deepEqual(json.actions, [{ id: 'say-hi', label: 'Oi' }]);
  assert.equal(json.settings.find((item) => item.key === 'cooldown').value, 15);
});

test('salva configurações com limites e persiste', async () => {
  const { control, config, store } = build();
  const saved = await ask(control, { method: 'POST', path: '/control/settings', body: { values: { cooldown: 5000, flag: 'true', role: '123456789' } } });
  assert.equal(saved.status, 200);
  assert.equal(config.cooldown, 100);
  assert.equal(config.flag, true);
  assert.equal(config.role, '123456789');
  assert.deepEqual(store.getJson('control_overrides', {}), { cooldown: 100, flag: true, role: '123456789' });
});

test('rejeita valor inválido e chave desconhecida sem alterar nada', async () => {
  const { control, config } = build();
  assert.equal((await ask(control, { method: 'POST', path: '/control/settings', body: { values: { role: 'abc' } } })).status, 400);
  assert.equal((await ask(control, { method: 'POST', path: '/control/settings', body: { values: { naoexiste: 1 } } })).status, 400);
  assert.equal((await ask(control, { method: 'POST', path: '/control/settings', body: '{quebrado' })).status, 400);
  assert.equal(config.role, '');
});

test('configuração marcada sem persistir é aplicada mas não gravada', async () => {
  const { control, calls, store } = build();
  await ask(control, { method: 'POST', path: '/control/settings', body: { values: { live: true } } });
  assert.deepEqual(calls, [['live', true]]);
  assert.deepEqual(store.getJson('control_overrides', {}), {});
});

test('aplica no início o que foi salvo', () => {
  const first = build();
  first.control.saveValues({ cooldown: 7 });
  const second = build();
  second.store.setJson('control_overrides', { cooldown: 9, role: 'x' });
  second.control.applySaved();
  assert.equal(second.config.cooldown, 9);
  assert.equal(second.config.role, '');
});

test('executa ação e recusa ação desconhecida', async () => {
  const { control, calls } = build();
  const done = await ask(control, { method: 'POST', path: '/control/actions/say-hi' });
  assert.deepEqual(done.json, { ok: true, message: 'feito' });
  assert.deepEqual(calls, [['hi']]);
  assert.equal((await ask(control, { method: 'POST', path: '/control/actions/nada' })).status, 400);
});

test('corpo grande demais é recusado', async () => {
  const { control } = build();
  const big = JSON.stringify({ values: { role: 'a'.repeat(20000) } });
  let failed = false;
  try {
    const result = await ask(control, { method: 'POST', path: '/control/settings', body: big });
    failed = result.status >= 400;
  } catch {
    failed = true;
  }
  assert.equal(failed, true);
});
