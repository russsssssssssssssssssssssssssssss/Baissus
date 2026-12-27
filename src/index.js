require('dotenv').config();
const { Client, Events, GatewayIntentBits, REST, Routes } = require('discord.js');
const { loadConfig } = require('./config');
const { openStore } = require('./store');
const { createAi } = require('./ai');
const { createCharacter } = require('./character');
const { createMemory } = require('./memory');
const { createChat } = require('./chat');
const { createEconomy } = require('./economy');
const { createGames, createTrivia } = require('./games');
const { createFun } = require('./fun');
const { createFreeWill } = require('./freewill');
const { createCommands, commandList } = require('./commands');
const { createControl } = require('./control');

function assemble({ client, config, store, fetchImpl, log = console, now = Date.now, rng = Math.random }) {
  const ai = createAi({ config, fetchImpl, log });
  const character = createCharacter({ store });
  const memory = createMemory({ store, ai, now, log });
  const chat = createChat({ client, config, store, ai, character, memory, now, log });
  const economy = createEconomy({ store, config, now });
  const games = createGames({ economy, rng });
  const trivia = createTrivia({ ai, economy, config, rng, now });
  const fun = createFun({ ai, rng });
  const freewill = createFreeWill({ client, config, store, ai, character, now, rng, log });
  const commands = createCommands({ client, config, character, memory, economy, games, trivia, fun, freewill, chat, now });
  return { ai, character, memory, chat, economy, games, trivia, fun, freewill, commands };
}

async function main() {
  const config = loadConfig();
  const store = openStore(config.databasePath);
  const intents = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages];
  if (config.messageContent) intents.push(GatewayIntentBits.MessageContent);
  const client = new Client({ intents });
  const parts = assemble({ client, config, store });

  const count = (table) => Number(store.db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total);
  const control = createControl({
    name: 'Baissus',
    store,
    client,
    key: config.controlKey,
    status: () => ({
      'IA': parts.ai.enabled() ? `${config.ai.provider} ${config.ai.model}` : 'desligada',
      'Chave da IA': config.ai.key ? 'definida' : 'ausente',
      'Carteiras': count('wallets'),
      'Memórias de membros': count('memory'),
      'Fala espontânea': parts.freewill.status().enabled ? `ligada (${parts.freewill.status().sentToday} hoje)` : 'desligada',
    }),
    settings: [
      { key: 'aiEnabled', label: 'IA ligada', type: 'bool', hint: 'Só funciona com GEMINI_API_KEY ou OPENAI_API_KEY nas Variables.', get: () => config.ai.enabled, set: (value) => { config.ai.enabled = value; } },
      { key: 'chatDailyPerUser', label: 'Mensagens de IA por membro por dia', type: 'int', min: 1, max: 1000, get: () => config.limits.chatDailyPerUser, set: (value) => { config.limits.chatDailyPerUser = value; } },
      { key: 'chatCooldownSeconds', label: 'Espera entre mensagens de IA do mesmo membro (segundos)', type: 'int', min: 1, max: 600, get: () => Math.round(config.limits.chatCooldownMs / 1000), set: (value) => { config.limits.chatCooldownMs = value * 1000; } },
      { key: 'freewillEnabled', label: 'Puxar assunto sozinho no chat', type: 'bool', persist: false, get: () => parts.freewill.status().enabled, set: (value) => { parts.freewill.update({ enabled: value }); } },
      { key: 'freewillIntervalMinutes', label: 'Intervalo entre falas espontâneas (minutos, mínimo 30)', type: 'int', min: 30, max: 1440, persist: false, get: () => parts.freewill.status().intervalMinutes, set: (value) => { parts.freewill.update({ intervalMinutes: value }); } },
      { key: 'freewillMaxPerDay', label: 'Máximo de falas espontâneas por dia', type: 'int', min: 1, max: 24, persist: false, get: () => parts.freewill.status().maxPerDay, set: (value) => { parts.freewill.update({ maxPerDay: value }); } },
      { key: 'freewillChannels', label: 'IDs dos canais da fala espontânea (separados por vírgula)', type: 'text', maxLength: 400, pattern: /^\d{5,25}(\s*,\s*\d{5,25})*$/, persist: false, get: () => parts.freewill.status().channelIds.join(','), set: (value) => { parts.freewill.update({ channelIds: value ? value.split(',').map((id) => id.trim()) : [] }); } },
    ],
  });

  client.on(Events.InteractionCreate, (interaction) => parts.commands.route(interaction));
  client.on(Events.MessageCreate, (message) => parts.chat.onMessage(message));
  client.once(Events.ClientReady, async () => {
    console.log(`Baissus online como ${client.user.tag}. IA: ${parts.ai.enabled() ? `${config.ai.provider} ${config.ai.model}` : 'desligada'}.`);
    try {
      await new REST({ version: '10' }).setToken(config.token).put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commandList() });
    } catch (error) {
      console.warn('Não consegui registrar os comandos:', error?.message || error);
    }
    parts.freewill.start();
  });

  await client.login(config.token);
  control.start(Number(process.env.PORT) || 3000);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Falha ao iniciar:', error?.message || error);
    process.exit(1);
  });
}

module.exports = { assemble, commandList, main };
