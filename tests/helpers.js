const { Collection } = require('discord.js');
const { loadConfig } = require('../src/config');
const { openStore } = require('../src/store');
const { assemble } = require('../src/index');

const OWNER = '1578242031212560464';
const ENV = { DISCORD_TOKEN: 'tok', CLIENT_ID: '1', GUILD_ID: 'G', GEMINI_API_KEY: 'key' };

function fakeFetch(answers = ['Oi, tudo bem?']) {
  const calls = [];
  const queue = [...answers];
  const impl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, headers: init.headers });
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (typeof next === 'object' && next?.status) return { ok: false, status: next.status, json: async () => ({ error: { code: next.status } }) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: typeof next === 'function' ? next(body) : next } }] }) };
  };
  impl.calls = calls;
  return impl;
}

function fakeChannel(id, extra = {}) {
  const sent = [];
  const channel = { id, guildId: 'G', sent, messages: { list: [], fetch: async () => ({ first: () => channel.messages.list.at(-1) }) }, send: async (body) => { const message = { id: `${id}-${sent.length + 1}`, author: { id: 'BOT' }, body }; sent.push(message); channel.messages.list.push(message); return message; }, sendTyping: async () => {}, ...extra };
  return channel;
}

function build({ env = {}, answers, clock = { t: 1_800_000_000_000 }, rng } = {}) {
  const config = loadConfig({ ...ENV, ...env });
  const store = openStore(':memory:');
  const channels = new Map();
  const client = { user: { id: 'BOT' }, channels: { cache: { get: (id) => channels.get(id) }, fetch: async (id) => channels.get(id) || null } };
  const fetchImpl = fakeFetch(answers);
  const log = { warn: () => {} };
  const parts = assemble({ client, config, store, fetchImpl, log, now: () => clock.t, rng });
  return { config, store, client, channels, fetchImpl, clock, ...parts, addChannel: (id, extra) => { const channel = fakeChannel(id, extra); channels.set(id, channel); return channel; } };
}

function interaction(name, { sub, options = {}, user = { id: 'U1', username: 'Maria', bot: false }, roles = [], guildId = 'G' } = {}) {
  const replies = [];
  const it = {
    commandName: name, guildId, user, replies,
    member: { displayName: user.username, roles: { cache: { has: (id) => roles.includes(id) } } },
    deferred: false, replied: false,
    isChatInputCommand: () => true,
    isButton: () => false,
    options: {
      getSubcommand: () => sub,
      getUser: (key) => options[key] ?? null,
      getInteger: (key) => options[key] ?? null,
      getString: (key) => options[key] ?? null,
      getChannel: (key) => options[key] ?? null,
    },
    reply: async (body) => { it.replied = true; replies.push(body); },
    deferReply: async () => { it.deferred = true; },
    editReply: async (body) => { replies.push(body); },
    followUp: async (body) => { replies.push(body); },
  };
  return it;
}

function button(customId, user = { id: 'U1' }) {
  const replies = [];
  return { customId, user, replies, guildId: 'G', isButton: () => true, isChatInputCommand: () => false, reply: async (body) => { replies.push(body); } };
}

function message({ content, userId = 'U1', mentionsBot = true, replyTo = null } = {}) {
  const replies = [];
  const sent = [];
  const channel = { sendTyping: async () => {}, send: async (body) => { sent.push(body); } };
  return {
    content, replies, sent, channel,
    author: { id: userId, bot: false, username: 'Maria' },
    member: { displayName: 'Maria' },
    guild: { id: 'G' },
    mentions: { users: { has: (id) => mentionsBot && id === 'BOT' }, everyone: false, repliedUser: replyTo },
    reference: replyTo ? { messageId: 'x' } : null,
    reply: async (body) => { replies.push(body); },
  };
}

const textOf = (reply) => reply.content ?? reply.embeds?.[0]?.data?.description ?? '';

module.exports = { build, interaction, button, message, textOf, OWNER, fakeChannel, Collection };
