const { clip, safeText, dayKey, splitMessage } = require('./util');

const BUSY = 'Tô com a cabeça cheia agora, tenta de novo daqui a pouco. · I am a bit overloaded, try again in a moment.';
const LIMIT = 'Hoje já conversamos bastante! Volto amanhã com energia nova. · We talked a lot today, see you tomorrow!';
const OFF = 'Estou sem a minha IA no momento. · My AI is off right now.';

function createChat({ client, config, store, ai, character, memory, now = Date.now, log = console }) {
  const db = store.db;
  const getUsage = db.prepare('SELECT count FROM usage WHERE user_id = ? AND day = ?');
  const bump = db.prepare('INSERT INTO usage (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1');
  const lastAsk = new Map();
  const queues = new Map();

  const used = (userId) => getUsage.get(userId, dayKey(now()))?.count || 0;

  async function reply({ userId, userName, text }) {
    if (!ai.enabled()) return { ok: false, text: OFF };
    const wait = (lastAsk.get(userId) || 0) + config.limits.chatCooldownMs - now();
    if (wait > 0) return { ok: false, text: `Calma, ${Math.ceil(wait / 1000)} s e eu respondo. · Give me ${Math.ceil(wait / 1000)} s.`, silent: true };
    if (used(userId) >= config.limits.chatDailyPerUser) return { ok: false, text: LIMIT };
    lastAsk.set(userId, now());
    const data = memory.view(userId);
    const messages = [
      { role: 'system', content: character.systemPrompt({ userName, notes: data.notes }) },
      ...data.turns.slice(-8),
      { role: 'user', content: clip(text, 1500) },
    ];
    const answer = await ai.chat(messages, { maxTokens: 350, temperature: 0.9 });
    if (!answer) return { ok: false, text: BUSY };
    bump.run(userId, dayKey(now()));
    const clean = safeText(answer);
    const summarize = memory.record(userId, text, clean);
    if (summarize) memory.summarize(userId).catch((error) => log.warn?.('Memória:', error?.message || error));
    return { ok: true, text: clean };
  }

  function strip(message) {
    const id = client.user?.id;
    return String(message.content || '').replace(new RegExp(`<@!?${id}>`, 'g'), '').trim();
  }

  function addressed(message) {
    const id = client.user?.id;
    if (!id) return false;
    if (message.mentions?.users?.has?.(id) && !message.mentions.everyone) return true;
    return message.mentions?.repliedUser?.id === id && Boolean(message.reference);
  }

  async function onMessage(message) {
    if (message.author?.bot || !message.guild || message.guild.id !== config.guildId) return;
    if (!addressed(message)) return;
    const text = strip(message) || 'oi';
    const userId = message.author.id;
    const previous = queues.get(userId) || Promise.resolve();
    const run = previous.then(async () => {
      await Promise.resolve(message.channel.sendTyping?.()).catch(() => null);
      const result = await reply({ userId, userName: message.member?.displayName || message.author.username, text });
      if (result.silent) return;
      const parts = splitMessage(result.text);
      for (const [index, part] of parts.entries()) {
        const payload = { content: part, allowedMentions: { parse: [], repliedUser: false } };
        if (index === 0) await message.reply(payload).catch(() => null);
        else await message.channel.send(payload).catch(() => null);
      }
    }).catch((error) => log.warn?.('Conversa:', error?.message || error));
    queues.set(userId, run);
    await run;
    if (queues.get(userId) === run) queues.delete(userId);
  }

  return { reply, onMessage, used };
}

module.exports = { createChat };
