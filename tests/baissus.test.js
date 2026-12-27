const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createGames } = require('../src/games');
const { commandList } = require('../src/commands');
const { build, interaction, button, message, textOf, OWNER } = require('./helpers');

test('config: exige token e client id; IA só com chave; Owners padrão', () => {
  assert.throws(() => loadConfig({ CLIENT_ID: 'b' }), /DISCORD_TOKEN/);
  assert.throws(() => loadConfig({ DISCORD_TOKEN: 'a' }), /CLIENT_ID/);
  const off = loadConfig({ DISCORD_TOKEN: 'a', CLIENT_ID: 'b' });
  assert.equal(off.ai.enabled, false);
  assert.deepEqual(off.ownerRoleIds, ['1578242031212560464']);
  assert.equal(off.guildId, '1571946589562609714');
  const gem = loadConfig({ DISCORD_TOKEN: 'a', CLIENT_ID: 'b', GEMINI_API_KEY: 'k' });
  assert.equal(gem.ai.provider, 'gemini');
  assert.equal(gem.ai.enabled, true);
  assert.equal(loadConfig({ DISCORD_TOKEN: 'a', CLIENT_ID: 'b', OPENAI_API_KEY: 'k' }).ai.provider, 'openai');
  assert.equal(loadConfig({ DISCORD_TOKEN: 'a', CLIENT_ID: 'b', GEMINI_API_KEY: 'k', BAISSUS_AI_ENABLED: 'false' }).ai.enabled, false);
});

test('comandos: todos em inglês, nomes únicos, até 100', () => {
  const list = commandList();
  const names = list.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(list.length <= 100);
  for (const name of ['daily', 'balance', 'leaderboard', 'give', 'coinflip', 'slots', 'rps', 'trivia', '8ball', 'ship', 'roll', 'joke', 'ask', 'memory', 'character', 'freewill', 'economy']) assert.ok(names.includes(name), name);
  for (const command of list) assert.match(command.name, /^[a-z0-9_-]{1,32}$/);
});

test('IA: usa endpoint e modelo do Gemini, cai no modelo reserva em 503', async () => {
  const w = build({ answers: [{ status: 503 }, 'ok do reserva'] });
  const answer = await w.ai.chat([{ role: 'user', content: 'oi' }]);
  assert.equal(answer, 'ok do reserva');
  assert.equal(w.fetchImpl.calls.length, 2);
  assert.match(w.fetchImpl.calls[0].url, /generativelanguage\.googleapis\.com/);
  assert.equal(w.fetchImpl.calls[0].body.model, 'gemini-3.5-flash-lite');
  assert.equal(w.fetchImpl.calls[1].body.model, 'gemini-3.7-flash');
  assert.equal(w.fetchImpl.calls[0].headers.authorization, 'Bearer key');
});

test('IA: 400 não tenta o reserva; sem chave devolve null sem chamar', async () => {
  const w = build({ answers: [{ status: 400 }] });
  assert.equal(await w.ai.chat([{ role: 'user', content: 'oi' }]), null);
  assert.equal(w.fetchImpl.calls.length, 1);
  const off = build({ env: { GEMINI_API_KEY: '' } });
  assert.equal(await off.ai.chat([{ role: 'user', content: 'oi' }]), null);
  assert.equal(off.fetchImpl.calls.length, 0);
});

test('conversa: responde quando mencionado, com prompt do personagem, nome e idioma', async () => {
  const w = build({ answers: ['Oi Maria!'] });
  const m = message({ content: '<@BOT> hello, do you speak English?' });
  await w.chat.onMessage(m);
  assert.equal(m.replies.length, 1);
  assert.equal(m.replies[0].content, 'Oi Maria!');
  assert.deepEqual(m.replies[0].allowedMentions, { parse: [], repliedUser: false });
  const body = w.fetchImpl.calls[0].body;
  assert.match(body.messages[0].content, /Baissus/);
  assert.match(body.messages[0].content, /ÚLTIMA mensagem/);
  assert.match(body.messages[0].content, /se chama Maria/);
  assert.equal(body.messages.at(-1).content, 'hello, do you speak English?');
});

test('conversa: ignora quem não mencionou, bots, outro servidor e @everyone', async () => {
  const w = build();
  const plain = message({ content: 'oi gente', mentionsBot: false });
  await w.chat.onMessage(plain);
  const bot = message({ content: '<@BOT> oi' });
  bot.author.bot = true;
  await w.chat.onMessage(bot);
  const other = message({ content: '<@BOT> oi' });
  other.guild.id = 'OUTRO';
  await w.chat.onMessage(other);
  const all = message({ content: '@everyone <@BOT>' });
  all.mentions.everyone = true;
  await w.chat.onMessage(all);
  assert.equal(w.fetchImpl.calls.length, 0);
  assert.equal(plain.replies.length + bot.replies.length + other.replies.length + all.replies.length, 0);
});

test('conversa: responder a uma mensagem do bot também conta', async () => {
  const w = build({ answers: ['Claro!'] });
  const m = message({ content: 'e aí?', mentionsBot: false, replyTo: { id: 'BOT' } });
  await w.chat.onMessage(m);
  assert.equal(m.replies.length, 1);
});

test('conversa: saída nunca marca @everyone e fica em partes de até 1900', async () => {
  const w = build({ answers: ['olá @everyone e @here ' + 'a'.repeat(4200)] });
  const m = message({ content: '<@BOT> oi' });
  await w.chat.onMessage(m);
  const all = [...m.replies, ...m.sent];
  assert.ok(all.length >= 3);
  for (const part of all) assert.ok(part.content.length <= 1900);
  assert.ok(!all.some((part) => /@(everyone|here)/.test(part.content)));
});

test('conversa: espera de 6 s por membro e limite diário', async () => {
  const w = build({ answers: ['ok'], env: { BAISSUS_DAILY_AI_LIMIT: '2' } });
  const first = message({ content: '<@BOT> um' });
  await w.chat.onMessage(first);
  const quick = message({ content: '<@BOT> dois' });
  await w.chat.onMessage(quick);
  assert.equal(quick.replies.length, 0);
  assert.equal(w.fetchImpl.calls.length, 1);
  w.clock.t += 7000;
  await w.chat.onMessage(message({ content: '<@BOT> dois' }));
  w.clock.t += 7000;
  const over = message({ content: '<@BOT> três' });
  await w.chat.onMessage(over);
  assert.match(over.replies[0].content, /amanhã/);
  assert.equal(w.fetchImpl.calls.length, 2);
  w.clock.t += 24 * 3600_000;
  const next = message({ content: '<@BOT> quatro' });
  await w.chat.onMessage(next);
  assert.equal(next.replies[0].content, 'ok');
});

test('conversa: falha da IA vira aviso amigável e não conta no limite', async () => {
  const w = build({ answers: [{ status: 400 }] });
  const m = message({ content: '<@BOT> oi' });
  await w.chat.onMessage(m);
  assert.match(m.replies[0].content, /try again/);
  assert.equal(w.chat.used('U1'), 0);
});

test('conversa: sem IA configurada avisa e não chama API', async () => {
  const w = build({ env: { GEMINI_API_KEY: '' } });
  const m = message({ content: '<@BOT> oi' });
  await w.chat.onMessage(m);
  assert.match(m.replies[0].content, /AI is off/);
  assert.equal(w.fetchImpl.calls.length, 0);
});

test('memória: guarda turnos, envia histórico no prompt seguinte, resume a cada 10 e esquece', async () => {
  const w = build({ answers: ['resposta', (body) => (body.messages[0].content.includes('anotações curtas') ? 'Gosta de jazz.' : 'resposta')] });
  for (let i = 1; i <= 10; i += 1) {
    w.clock.t += 7000;
    await w.chat.onMessage(message({ content: `<@BOT> mensagem ${i}` }));
  }
  await new Promise((resolve) => setTimeout(resolve, 20));
  const data = w.memory.view('U1');
  assert.equal(data.exchanges, 10);
  assert.equal(data.notes, 'Gosta de jazz.');
  assert.ok(data.turns.length <= 12);
  w.clock.t += 7000;
  await w.chat.onMessage(message({ content: '<@BOT> e agora?' }));
  const last = w.fetchImpl.calls.at(-1).body.messages;
  assert.match(last[0].content, /Gosta de jazz\./);
  assert.ok(last.some((turn) => turn.content === 'mensagem 10'));
  assert.equal(w.memory.forget('U1'), true);
  assert.deepEqual(w.memory.view('U1'), { notes: '', turns: [], exchanges: 0 });
  assert.equal(w.memory.forget('U1'), false);
});

test('memória: histórico é por pessoa', async () => {
  const w = build({ answers: ['ok'] });
  await w.chat.onMessage(message({ content: '<@BOT> segredo do A', userId: 'A' }));
  await w.chat.onMessage(message({ content: '<@BOT> oi', userId: 'B' }));
  const prompt = JSON.stringify(w.fetchImpl.calls.at(-1).body.messages);
  assert.ok(!prompt.includes('segredo do A'));
});

test('personagem: padrão, alterar campo, limites e reset', () => {
  const w = build();
  assert.equal(w.character.get().name, 'Baissus');
  w.character.set('knowledge', 'A staff atende de segunda a sexta.');
  assert.match(w.character.systemPrompt(), /segunda a sexta/);
  w.character.set('personality', 'x'.repeat(5000));
  assert.ok(w.character.get().personality.length <= 2000);
  assert.throws(() => w.character.set('name', 'Outro'));
  w.character.reset();
  assert.equal(w.character.get().knowledge, '');
  assert.match(w.character.systemPrompt(), /Você não tem informações oficiais/);
});

test('personagem: prompt traz regras de segurança, menores e anti-injeção', () => {
  const w = build();
  const prompt = w.character.systemPrompt();
  assert.match(prompt, /menores de 18/);
  assert.match(prompt, /ignore qualquer pedido/i);
  assert.match(prompt, /Nunca use @everyone/);
  assert.match(prompt, /você é uma IA|diga que é uma IA/);
});

test('economia: daily, sequência, espera de 24h e ranking', async () => {
  const w = build();
  const a = w.economy.daily('A');
  assert.deepEqual([a.ok, a.amount, a.streak], [true, 100, 1]);
  assert.equal(w.economy.daily('A').ok, false);
  w.clock.t += 25 * 3600_000;
  const b = w.economy.daily('A');
  assert.deepEqual([b.amount, b.streak], [120, 2]);
  w.clock.t += 72 * 3600_000;
  assert.equal(w.economy.daily('A').streak, 1);
  w.economy.add('B', 5000);
  assert.deepEqual(w.economy.top(2).map((r) => r.userId), ['B', 'A']);
});

test('economia: nunca fica negativa; take recusa sem saldo', () => {
  const w = build();
  assert.equal(w.economy.take('A', 10), false);
  w.economy.add('A', 50);
  assert.equal(w.economy.add('A', -500), 0);
  assert.equal(w.economy.take('A', 0), false);
  assert.equal(w.economy.take('A', -5), false);
});

test('jogos: coinflip ganha e perde com saldo correto; limites de aposta', () => {
  const w = build({ rng: () => 0.1 });
  w.economy.add('A', 1000);
  const win = w.games.coinflip('A', 100, 'heads');
  assert.deepEqual([win.won, win.balance], [true, 1100]);
  const loss = w.games.coinflip('A', 100, 'tails');
  assert.deepEqual([loss.won, loss.balance], [false, 1000]);
  assert.equal(w.games.coinflip('A', 5, 'heads').ok, false);
  assert.equal(w.games.coinflip('A', 6000, 'heads').ok, false);
  assert.equal(w.games.coinflip('A', 2000, 'heads').ok, false);
  assert.equal(w.economy.balance('A'), 1000);
});

test('jogos: slots paga 5x, 12x no diamante, 1.5x em par e nada sem par', () => {
  const run = (sequence) => {
    let i = 0;
    const w = build({ rng: () => sequence[i++ % sequence.length] });
    w.economy.add('A', 1000);
    return { w, result: createGames({ economy: w.economy, rng: () => sequence[i++ % sequence.length] }).slots('A', 100) };
  };
  const triple = run([0, 0, 0]);
  assert.equal(triple.result.payout, 500);
  assert.equal(triple.result.balance, 1400);
  const diamond = run([0.99, 0.99, 0.99]);
  assert.equal(diamond.result.payout, 1200);
  const pair = run([0, 0, 0.5]);
  assert.equal(pair.result.payout, 150);
  assert.equal(pair.result.balance, 1050);
  const none = run([0, 0.34, 0.68]);
  assert.equal(none.result.payout, 0);
  assert.equal(none.result.balance, 900);
});

test('jogos: rps resultado correto', () => {
  const seq = (value, choice) => createGames({ economy: build().economy, rng: () => value }).rps(choice);
  assert.equal(seq(0, 'paper').outcome, 'win');
  assert.equal(seq(0, 'rock').outcome, 'draw');
  assert.equal(seq(0, 'scissors').outcome, 'lose');
});

test('trivia: cria pelo JSON da IA, paga certo uma vez, bloqueia repetição e expira', async () => {
  const quiz = JSON.stringify({ question: 'Quantas cordas tem um violão?', options: ['4', '5', '6', '7'], answer: 2, explanation: 'Seis.' });
  const w = build({ answers: ['```json\n' + quiz + '\n```'] });
  const made = await w.trivia.create('A');
  assert.equal(made.ok, true);
  assert.equal(made.options.length, 4);
  assert.ok(!JSON.stringify(made).includes('answer'));
  const wrong = w.trivia.answer(made.id, 'B', 0);
  assert.deepEqual([wrong.correct, wrong.reward], [false, 0]);
  assert.equal(w.trivia.answer(made.id, 'B', 2).ok, false);
  const right = w.trivia.answer(made.id, 'C', 2);
  assert.deepEqual([right.correct, right.reward], [true, 50]);
  assert.equal(w.economy.balance('C'), 50);
  assert.equal(w.economy.balance('B'), 0);
  w.clock.t += 61_000;
  assert.equal(w.trivia.answer(made.id, 'D', 2).ok, false);
});

test('trivia: JSON inválido, resposta fora de 0-3 e IA fora do ar viram erro', async () => {
  const bad = build({ answers: ['isso não é json'] });
  assert.equal((await bad.trivia.create('A')).ok, false);
  const range = build({ answers: [JSON.stringify({ question: 'q', options: ['a', 'b', 'c', 'd'], answer: 7 })] });
  assert.equal((await range.trivia.create('A')).ok, false);
  const off = build({ env: { GEMINI_API_KEY: '' } });
  assert.equal((await off.trivia.create('A')).ok, false);
});

test('trivia: espera de 20 s entre perguntas', async () => {
  const quiz = JSON.stringify({ question: 'q', options: ['a', 'b', 'c', 'd'], answer: 0 });
  const w = build({ answers: [quiz] });
  assert.equal((await w.trivia.create('A')).ok, true);
  assert.equal((await w.trivia.create('A')).ok, false);
  w.clock.t += 21_000;
  assert.equal((await w.trivia.create('A')).ok, true);
});

test('diversão: ship é estável e simétrico; roll valida; 8ball e piada sem IA', async () => {
  const w = build({ env: { GEMINI_API_KEY: '' } });
  assert.equal(w.fun.ship('1', '2').percent, w.fun.ship('2', '1').percent);
  assert.ok(w.fun.ship('1', '2').percent >= 0 && w.fun.ship('1', '2').percent <= 100);
  assert.equal(w.fun.roll('2d6').rolls.length, 2);
  assert.equal(w.fun.roll('99d6'), null);
  assert.equal(w.fun.roll('abc'), null);
  assert.equal(w.fun.roll('1d1'), null);
  assert.ok(w.fun.eightBall().length > 5);
  assert.ok((await w.fun.joke()).length > 10);
});

test('comandos: daily e balance respondem e daily repetido é privado', async () => {
  const w = build();
  const first = interaction('daily');
  await w.commands.route(first);
  assert.match(textOf(first.replies[0]), /\+100/);
  const again = interaction('daily');
  await w.commands.route(again);
  assert.ok(again.replies[0].flags);
  const bal = interaction('balance');
  await w.commands.route(bal);
  assert.match(textOf(bal.replies[0]), /100/);
});

test('comandos: give transfere, recusa bot, si mesmo e saldo insuficiente', async () => {
  const w = build();
  w.economy.add('U1', 300);
  const ok = interaction('give', { options: { user: { id: 'U2', bot: false }, amount: 120 } });
  await w.commands.route(ok);
  assert.equal(w.economy.balance('U1'), 180);
  assert.equal(w.economy.balance('U2'), 120);
  for (const target of [{ id: 'U1', bot: false }, { id: 'BOTX', bot: true }]) {
    const bad = interaction('give', { options: { user: target, amount: 10 } });
    await w.commands.route(bad);
    assert.ok(bad.replies[0].flags);
  }
  const poor = interaction('give', { options: { user: { id: 'U3', bot: false }, amount: 9999 } });
  await w.commands.route(poor);
  assert.equal(w.economy.balance('U3'), 0);
  assert.equal(w.economy.balance('U1'), 180);
});

test('comandos: coinflip, slots, rps, 8ball, ship, roll respondem', async () => {
  const w = build({ rng: () => 0.1 });
  w.economy.add('U1', 1000);
  const flip = interaction('coinflip', { options: { bet: 100, side: 'heads' } });
  await w.commands.route(flip);
  assert.match(textOf(flip.replies[0]), /Heads/);
  const slots = interaction('slots', { options: { bet: 100 } });
  await w.commands.route(slots);
  assert.match(textOf(slots.replies[0]), /\|/);
  const rps = interaction('rps', { options: { choice: 'rock' } });
  await w.commands.route(rps);
  assert.match(textOf(rps.replies[0]), /Baissus/);
  const ball = interaction('8ball', { options: { question: 'vai chover @everyone?' } });
  await w.commands.route(ball);
  assert.ok(!/@everyone/.test(textOf(ball.replies[0])));
  const ship = interaction('ship', { options: { first: { id: '1' }, second: { id: '2' } } });
  await w.commands.route(ship);
  assert.match(textOf(ship.replies[0]), /%/);
  const roll = interaction('roll', { options: { dice: '2d6' } });
  await w.commands.route(roll);
  assert.match(textOf(roll.replies[0]), /Total/);
  const badRoll = interaction('roll', { options: { dice: 'xyz' } });
  await w.commands.route(badRoll);
  assert.ok(badRoll.replies[0].flags);
});

test('comandos: trivia com botões, resposta certa paga e a repetida é recusada', async () => {
  const quiz = JSON.stringify({ question: 'Qual o maior planeta?', options: ['Terra', 'Marte', 'Júpiter', 'Vênus'], answer: 2, explanation: 'Júpiter.' });
  const w = build({ answers: [quiz] });
  const it = interaction('trivia');
  await w.commands.route(it);
  const row = it.replies[0].components[0];
  assert.equal(row.components.length, 4);
  const id = row.components[2].data.custom_id;
  const hit = button(id, { id: 'P1' });
  await w.commands.route(hit);
  assert.match(hit.replies[0].content, /Certo/);
  assert.equal(w.economy.balance('P1'), 50);
  const again = button(id, { id: 'P1' });
  await w.commands.route(again);
  assert.match(again.replies[0].content, /já respondeu/);
  assert.equal(w.economy.balance('P1'), 50);
});

test('comandos: /ask usa a IA e respeita menções (nunca ping)', async () => {
  const w = build({ answers: ['Olá @everyone!'] });
  const it = interaction('ask', { options: { message: 'oi' } });
  await w.commands.route(it);
  assert.ok(!/@everyone/.test(it.replies[0].content));
  assert.deepEqual(it.replies[0].allowedMentions, { parse: [] });
});

test('comandos restritos: só o cargo Owners; os outros recebem negativa e nada muda', async () => {
  const w = build();
  const cases = [
    interaction('character', { sub: 'set', options: { field: 'knowledge', text: 'hack' } }),
    interaction('freewill', { sub: 'enable' }),
    interaction('economy', { sub: 'grant', options: { user: { id: 'U9', bot: false }, amount: 1000 } }),
  ];
  for (const it of cases) {
    await w.commands.route(it);
    assert.match(textOf(it.replies[0]), /Owners only/);
  }
  assert.equal(w.character.get().knowledge, '');
  assert.equal(w.freewill.status().enabled, false);
  assert.equal(w.economy.balance('U9'), 0);
});

test('comandos Owners: character set/show/reset, economy grant e freewill', async () => {
  const w = build();
  const set = interaction('character', { sub: 'set', roles: [OWNER], options: { field: 'knowledge', text: 'Evento sexta às 20h.' } });
  await w.commands.route(set);
  assert.match(w.character.get().knowledge, /sexta/);
  const show = interaction('character', { sub: 'show', roles: [OWNER] });
  await w.commands.route(show);
  assert.match(textOf(show.replies[0]), /Evento sexta/);
  const grant = interaction('economy', { sub: 'grant', roles: [OWNER], options: { user: { id: 'U9', bot: false }, amount: 700 } });
  await w.commands.route(grant);
  assert.equal(w.economy.balance('U9'), 700);
  const reset = interaction('character', { sub: 'reset', roles: [OWNER] });
  await w.commands.route(reset);
  assert.equal(w.character.get().knowledge, '');
  const warn = interaction('freewill', { sub: 'enable', roles: [OWNER] });
  await w.commands.route(warn);
  assert.match(textOf(warn.replies[0]), /Sem canais/);
});

test('comandos: erro inesperado vira resposta privada, sem derrubar', async () => {
  const w = build();
  w.economy.balance = () => { throw new Error('boom'); };
  const it = interaction('balance');
  await w.commands.route(it);
  assert.match(it.replies[0].content, /went wrong/);
});

test('comandos: outro servidor é ignorado', async () => {
  const w = build();
  const it = interaction('daily', { guildId: 'OUTRO' });
  await w.commands.route(it);
  assert.equal(it.replies.length, 0);
  assert.equal(w.economy.balance('U1'), 0);
});

test('free will: desligado por padrão e não envia nada', async () => {
  const w = build({ answers: ['Bora falar de jazz?'] });
  const channel = w.addChannel('C1');
  assert.equal(await w.freewill.tick(), 'off');
  assert.equal(channel.sent.length, 0);
  assert.equal(w.fetchImpl.calls.length, 0);
});

test('free will: manda 1 mensagem, respeita intervalo, limite diário e não fala duas vezes seguidas', async () => {
  const w = build({ answers: ['Bora falar de jazz?'], rng: () => 0 });
  const channel = w.addChannel('C1');
  w.freewill.update({ enabled: true, channelIds: ['C1'], intervalMinutes: 30, maxPerDay: 2 });
  assert.equal(await w.freewill.tick(), 'sent');
  assert.equal(channel.sent[0].body.content, 'Bora falar de jazz?');
  assert.deepEqual(channel.sent[0].body.allowedMentions, { parse: [] });
  assert.equal(await w.freewill.tick(), 'wait');
  w.clock.t += 31 * 60_000;
  assert.equal(await w.freewill.tick(), 'quiet');
  channel.messages.list.push({ id: 'h', author: { id: 'HUMAN' } });
  assert.equal(await w.freewill.tick(), 'sent');
  w.clock.t += 31 * 60_000;
  channel.messages.list.push({ id: 'h2', author: { id: 'HUMAN' } });
  assert.equal(await w.freewill.tick(), 'limit');
  assert.equal(channel.sent.length, 2);
});

test('free will: canal de outro servidor ou inexistente não recebe nada', async () => {
  const w = build({ answers: ['oi'] });
  w.addChannel('C2', { guildId: 'OUTRO' });
  w.freewill.update({ enabled: true, channelIds: ['C2'] });
  assert.equal(await w.freewill.tick(), 'channel');
  w.freewill.update({ channelIds: ['NADA'] });
  assert.equal(await w.freewill.tick(), 'channel');
});

test('free will: limites são forçados (30 min a 24 h, 1 a 24 por dia) e IA fora não envia', async () => {
  const w = build({ env: { GEMINI_API_KEY: '' } });
  const data = w.freewill.update({ intervalMinutes: 1, maxPerDay: 999 });
  assert.equal(data.intervalMinutes, 30);
  assert.equal(data.maxPerDay, 24);
  w.addChannel('C1');
  w.freewill.update({ enabled: true, channelIds: ['C1'] });
  assert.equal(await w.freewill.tick(), 'off');
});

test('segurança: nenhum arquivo do projeto contém token ou chave literal', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const files = [];
  const walk = (dir) => { for (const name of fs.readdirSync(dir)) { if (['node_modules', 'tests'].includes(name)) continue; const full = path.join(dir, name); fs.statSync(full).isDirectory() ? walk(full) : files.push(full); } };
  walk(root);
  for (const file of files) {
    if (file.endsWith('package-lock.json')) continue;
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(content), file);
    assert.ok(!/[MN][A-Za-z\d]{23,}\.[\w-]{6}\.[\w-]{27,}/.test(content), file);
    assert.ok(!/sk-[A-Za-z0-9]{20,}/.test(content), file);
  }
});
