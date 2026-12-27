const list = (value) => String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
const text = (value) => String(value ?? '').trim();
const flag = (value, fallback = false) => (value === undefined || value === '' ? fallback : String(value).trim().toLowerCase() === 'true');
const whole = (value, fallback) => {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

function loadConfig(env = process.env) {
  const need = (name) => {
    if (!text(env[name])) throw new Error(`Falta a variável ${name}.`);
    return text(env[name]);
  };
  const asked = text(env.BAISSUS_AI_PROVIDER).toLowerCase();
  const provider = ['gemini', 'openai'].includes(asked) ? asked : (text(env.GEMINI_API_KEY) ? 'gemini' : 'openai');
  const key = provider === 'gemini' ? text(env.GEMINI_API_KEY) : text(env.OPENAI_API_KEY);
  return {
    token: need('DISCORD_TOKEN'),
    clientId: need('CLIENT_ID'),
    guildId: text(env.GUILD_ID) || '1571946589562609714',
    ownerRoleIds: list(env.OWNER_ROLE_IDS || '1578242031212560464'),
    messageContent: flag(env.MESSAGE_CONTENT, false),
    ai: {
      provider,
      key,
      enabled: flag(env.BAISSUS_AI_ENABLED, true) && Boolean(key),
      model: text(env.BAISSUS_AI_MODEL) || (provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini'),
      fallbackModel: text(env.BAISSUS_AI_FALLBACK_MODEL) || (provider === 'gemini' ? 'gemini-3.7-flash' : ''),
    },
    limits: {
      chatCooldownMs: 6000,
      chatDailyPerUser: whole(env.BAISSUS_DAILY_AI_LIMIT, 60),
    },
    economy: { dailyBase: 100, minBet: 10, maxBet: 5000, triviaReward: 50 },
    controlKey: text(env.CONTROL_KEY),
    databasePath: text(env.DATABASE_PATH) || '/data/baissus.sqlite',
  };
}

module.exports = { loadConfig };
