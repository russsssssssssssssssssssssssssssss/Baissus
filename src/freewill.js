const { safeText, dayKey, splitMessage } = require('./util');

const KEY = 'freewill_v1';
const DEFAULTS = { enabled: false, channelIds: [], intervalMinutes: 180, maxPerDay: 6, lastAt: 0, day: '', sentToday: 0 };
const TOPICS = [
  'faça uma pergunta divertida sobre música para a comunidade',
  'compartilhe uma curiosidade curta sobre jazz',
  'puxe um assunto leve para animar o chat',
  'lance um desafio rápido de adivinhar uma música pelo emoji',
  'pergunte o que o pessoal está ouvindo agora',
  'dê boas vibes e convide alguém a contar como foi o dia',
];

function createFreeWill({ client, config, store, ai, character, now = Date.now, rng = Math.random, log = console }) {
  let timer = null;
  const read = () => ({ ...DEFAULTS, ...(store.getJson(KEY, {}) || {}) });
  const write = (data) => store.setJson(KEY, data);

  const status = () => read();

  function update(patch) {
    const next = { ...read(), ...patch };
    next.intervalMinutes = Math.min(Math.max(Math.floor(next.intervalMinutes), 30), 1440);
    next.maxPerDay = Math.min(Math.max(Math.floor(next.maxPerDay), 1), 24);
    next.channelIds = [...new Set(next.channelIds)].slice(0, 10);
    write(next);
    return next;
  }

  async function tick() {
    const data = read();
    if (!data.enabled || !data.channelIds.length || !ai.enabled()) return 'off';
    const time = now();
    if (time - data.lastAt < data.intervalMinutes * 60_000) return 'wait';
    const today = dayKey(time);
    const sent = data.day === today ? data.sentToday : 0;
    if (sent >= data.maxPerDay) return 'limit';
    const channelId = data.channelIds[Math.floor(rng() * data.channelIds.length)];
    const channel = client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null);
    if (!channel?.send || channel.guildId !== config.guildId) return 'channel';
    const last = await channel.messages?.fetch?.({ limit: 1 }).then((rows) => rows.first?.()).catch(() => null);
    if (last?.author?.id === client.user?.id) return 'quiet';
    const topic = TOPICS[Math.floor(rng() * TOPICS.length)];
    const text = await ai.chat([
      { role: 'system', content: `${character.systemPrompt()}\nVocê vai puxar assunto por conta própria no chat, sem ninguém ter falado com você. Escreva uma única mensagem curta e natural, em português, sem se apresentar, sem @ ninguém e sem repetir clichês.` },
      { role: 'user', content: `Agora: ${topic}.` },
    ], { maxTokens: 200, temperature: 1 });
    if (!text) return 'ai';
    for (const part of splitMessage(safeText(text), 1500).slice(0, 1)) await channel.send({ content: part, allowedMentions: { parse: [] } });
    write({ ...read(), lastAt: time, day: today, sentToday: sent + 1 });
    return 'sent';
  }

  function start() {
    timer = setInterval(() => tick().catch((error) => log.warn?.('Fala espontânea:', error?.message || error)), 60_000);
    timer.unref?.();
  }

  const stop = () => clearInterval(timer);

  return { status, update, tick, start, stop };
}

module.exports = { createFreeWill, DEFAULTS };
