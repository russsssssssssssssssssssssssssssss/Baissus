const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder, MessageFlags } = require('discord.js');
const { DEFAULT_FOOTER, GOLD, number, clip, safeText } = require('./util');
const { RPS } = require('./games');

const NO_PING = { parse: [] };
const DENIED = 'Só os Owners podem usar isto. · Owners only.';

function commandList() {
  const owner = (builder) => builder;
  return [
    new SlashCommandBuilder().setName('daily').setDescription('Claim your daily coins'),
    new SlashCommandBuilder().setName('balance').setDescription('See your coins or another member\'s')
      .addUserOption((o) => o.setName('user').setDescription('Member')),
    new SlashCommandBuilder().setName('leaderboard').setDescription('Top 10 richest members'),
    new SlashCommandBuilder().setName('give').setDescription('Give some of your coins to someone')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addIntegerOption((o) => o.setName('amount').setDescription('Coins').setMinValue(1).setRequired(true)),
    new SlashCommandBuilder().setName('coinflip').setDescription('Bet coins on a coin flip')
      .addIntegerOption((o) => o.setName('bet').setDescription('Coins').setMinValue(1).setRequired(true))
      .addStringOption((o) => o.setName('side').setDescription('Your side').setRequired(true).addChoices({ name: 'Heads', value: 'heads' }, { name: 'Tails', value: 'tails' })),
    new SlashCommandBuilder().setName('slots').setDescription('Spin the slot machine')
      .addIntegerOption((o) => o.setName('bet').setDescription('Coins').setMinValue(1).setRequired(true)),
    new SlashCommandBuilder().setName('rps').setDescription('Rock, paper, scissors against Baissus')
      .addStringOption((o) => o.setName('choice').setDescription('Your move').setRequired(true).addChoices({ name: 'Rock', value: 'rock' }, { name: 'Paper', value: 'paper' }, { name: 'Scissors', value: 'scissors' })),
    new SlashCommandBuilder().setName('trivia').setDescription('A quick AI question, win coins'),
    new SlashCommandBuilder().setName('8ball').setDescription('Ask the magic 8-ball')
      .addStringOption((o) => o.setName('question').setDescription('Your question').setRequired(true).setMaxLength(200)),
    new SlashCommandBuilder().setName('ship').setDescription('Compatibility between two members')
      .addUserOption((o) => o.setName('first').setDescription('First').setRequired(true))
      .addUserOption((o) => o.setName('second').setDescription('Second').setRequired(true)),
    new SlashCommandBuilder().setName('roll').setDescription('Roll dice, like 2d6')
      .addStringOption((o) => o.setName('dice').setDescription('Example: 1d20').setMaxLength(8)),
    new SlashCommandBuilder().setName('joke').setDescription('Baissus tells a joke'),
    new SlashCommandBuilder().setName('ask').setDescription('Talk to Baissus')
      .addStringOption((o) => o.setName('message').setDescription('Your message').setRequired(true).setMaxLength(1500)),
    new SlashCommandBuilder().setName('memory').setDescription('What Baissus remembers about you')
      .addSubcommand((s) => s.setName('view').setDescription('Show my notes'))
      .addSubcommand((s) => s.setName('forget').setDescription('Erase my notes and chat history')),
    owner(new SlashCommandBuilder().setName('character').setDescription('Baissus profile, personality and knowledge (Owners)')
      .addSubcommand((s) => s.setName('show').setDescription('Show the current character'))
      .addSubcommand((s) => s.setName('set').setDescription('Change one field')
        .addStringOption((o) => o.setName('field').setDescription('Field').setRequired(true).addChoices({ name: 'Profile', value: 'profile' }, { name: 'Personality', value: 'personality' }, { name: 'Knowledge', value: 'knowledge' }))
        .addStringOption((o) => o.setName('text').setDescription('New text').setRequired(true).setMaxLength(3500)))
      .addSubcommand((s) => s.setName('reset').setDescription('Back to the default character'))),
    owner(new SlashCommandBuilder().setName('freewill').setDescription('Baissus talks on his own (Owners)')
      .addSubcommand((s) => s.setName('status').setDescription('Show the settings'))
      .addSubcommand((s) => s.setName('enable').setDescription('Turn on'))
      .addSubcommand((s) => s.setName('disable').setDescription('Turn off'))
      .addSubcommand((s) => s.setName('channel').setDescription('Add or remove a channel')
        .addChannelOption((o) => o.setName('channel').setDescription('Text channel').setRequired(true))
        .addStringOption((o) => o.setName('action').setDescription('Action').setRequired(true).addChoices({ name: 'Add', value: 'add' }, { name: 'Remove', value: 'remove' })))
      .addSubcommand((s) => s.setName('limits').setDescription('Minutes between messages and daily maximum')
        .addIntegerOption((o) => o.setName('minutes').setDescription('30 to 1440').setMinValue(30).setMaxValue(1440).setRequired(true))
        .addIntegerOption((o) => o.setName('per_day').setDescription('1 to 24').setMinValue(1).setMaxValue(24).setRequired(true)))),
    owner(new SlashCommandBuilder().setName('economy').setDescription('Coin tools (Owners)')
      .addSubcommand((s) => s.setName('grant').setDescription('Give coins to a member')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Coins').setMinValue(1).setMaxValue(1_000_000).setRequired(true)))),
  ].map((command) => command.toJSON());
}

function createCommands({ client, config, character, memory, economy, games, trivia, fun, freewill, chat, now = Date.now }) {
  const embed = (title, description, color = GOLD) => new EmbedBuilder().setColor(color).setTitle(clip(title, 250)).setDescription(clip(description, 3800)).setFooter({ text: DEFAULT_FOOTER });
  const say = (interaction, title, description, extra = {}) => interaction.reply({ embeds: [embed(title, description)], allowedMentions: NO_PING, ...extra });
  const hidden = { flags: MessageFlags.Ephemeral };

  function isOwner(interaction) {
    const roles = interaction.member?.roles;
    const has = (id) => (Array.isArray(roles) ? roles.includes(id) : Boolean(roles?.cache?.has?.(id)));
    return config.ownerRoleIds.some(has);
  }

  const handlers = {
    async daily(interaction) {
      const result = economy.daily(interaction.user.id);
      if (!result.ok) return say(interaction, 'Daily', `Volte <t:${Math.floor(result.readyAt / 1000)}:R>. · Come back <t:${Math.floor(result.readyAt / 1000)}:R>.`, hidden);
      return say(interaction, 'Daily', `+${number(result.amount)} moedas · coins\nSequência · Streak: ${result.streak}\nSaldo · Balance: ${number(result.balance)}`);
    },
    async balance(interaction) {
      const user = interaction.options.getUser('user') || interaction.user;
      return say(interaction, 'Saldo · Balance', `${user.username ?? 'Member'}: ${number(economy.balance(user.id))} moedas · coins`);
    },
    async leaderboard(interaction) {
      const rows = economy.top(10);
      if (!rows.length) return say(interaction, 'Ranking', 'Ninguém tem moedas ainda. Use /daily! · Nobody has coins yet. Use /daily!');
      return say(interaction, 'Ranking · Leaderboard', rows.map((row, index) => `**${index + 1}.** <@${row.userId}> — ${number(row.balance)}`).join('\n'));
    },
    async give(interaction) {
      const target = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      if (target.bot || target.id === interaction.user.id) return say(interaction, 'Give', 'Escolha outra pessoa. · Pick someone else.', hidden);
      if (!economy.take(interaction.user.id, amount)) return say(interaction, 'Give', 'Moedas insuficientes. · Not enough coins.', hidden);
      economy.add(target.id, amount);
      return say(interaction, 'Give', `<@${interaction.user.id}> deu · gave ${number(amount)} → <@${target.id}>`);
    },
    async coinflip(interaction) {
      const result = games.coinflip(interaction.user.id, interaction.options.getInteger('bet'), interaction.options.getString('side'));
      if (!result.ok) return say(interaction, 'Coinflip', result.reason, hidden);
      return say(interaction, 'Coinflip', `${result.landed === 'heads' ? 'Cara · Heads' : 'Coroa · Tails'}\n${result.won ? `Ganhou · Won +${number(result.bet)}` : `Perdeu · Lost -${number(result.bet)}`}\nSaldo · Balance: ${number(result.balance)}`);
    },
    async slots(interaction) {
      const result = games.slots(interaction.user.id, interaction.options.getInteger('bet'));
      if (!result.ok) return say(interaction, 'Slots', result.reason, hidden);
      return say(interaction, 'Slots', `${result.reels.join(' | ')}\n${result.delta >= 0 ? `+${number(result.delta)}` : number(result.delta)}\nSaldo · Balance: ${number(result.balance)}`);
    },
    async rps(interaction) {
      const result = games.rps(interaction.options.getString('choice'));
      const text = { win: 'Você ganhou! · You win!', lose: 'Eu ganhei! · I win!', draw: 'Empate · Draw' }[result.outcome];
      return say(interaction, 'Rock Paper Scissors', `Você · You ${RPS[result.choice]}  vs  ${RPS[result.bot]} Baissus\n${text}`);
    },
    async trivia(interaction) {
      await interaction.deferReply();
      const quiz = await trivia.create(interaction.user.id);
      if (!quiz.ok) return interaction.editReply({ embeds: [embed('Trivia', quiz.reason)] });
      const row = new ActionRowBuilder().addComponents(quiz.options.map((option, index) => new ButtonBuilder().setCustomId(`trivia:${quiz.id}:${index}`).setLabel(clip(`${'ABCD'[index]}. ${option}`, 80)).setStyle(ButtonStyle.Secondary)));
      return interaction.editReply({ embeds: [embed('Trivia', `${quiz.question}\n\nValendo ${config.economy.triviaReward} moedas · Worth ${config.economy.triviaReward} coins · 60 s`)], components: [row] });
    },
    async '8ball'(interaction) {
      return say(interaction, '8-ball', `**${safeText(interaction.options.getString('question'))}**\n${fun.eightBall()}`);
    },
    async ship(interaction) {
      const first = interaction.options.getUser('first');
      const second = interaction.options.getUser('second');
      const result = fun.ship(first.id, second.id);
      return say(interaction, 'Ship', `<@${first.id}> + <@${second.id}>\n**${result.percent}%** — ${result.label}`);
    },
    async roll(interaction) {
      const result = fun.roll(interaction.options.getString('dice') || '1d6');
      if (!result) return say(interaction, 'Roll', 'Use algo como 2d6 (até 20 dados). · Use something like 2d6 (up to 20 dice).', hidden);
      return say(interaction, 'Roll', `${result.count}d${result.sides}: ${result.rolls.join(', ')}\nTotal: **${result.total}**`);
    },
    async joke(interaction) {
      await interaction.deferReply();
      return interaction.editReply({ embeds: [embed('Joke', safeText(await fun.joke()))], allowedMentions: NO_PING });
    },
    async ask(interaction) {
      await interaction.deferReply();
      const result = await chat.reply({ userId: interaction.user.id, userName: interaction.member?.displayName || interaction.user.username, text: interaction.options.getString('message') });
      return interaction.editReply({ content: clip(result.text, 1900), allowedMentions: NO_PING });
    },
    async memory(interaction) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'forget') {
        const had = memory.forget(interaction.user.id);
        return say(interaction, 'Memória · Memory', had ? 'Apaguei suas anotações e o histórico de conversa. · I erased your notes and chat history.' : 'Eu não tinha nada guardado sobre você. · I had nothing saved about you.', hidden);
      }
      const data = memory.view(interaction.user.id);
      return say(interaction, 'Memória · Memory', data.notes ? `${data.notes}\n\nConversas · Exchanges: ${data.exchanges}` : `Ainda sem anotações. · No notes yet.\nConversas · Exchanges: ${data.exchanges}`, hidden);
    },
    async character(interaction) {
      if (!isOwner(interaction)) return say(interaction, 'Baissus', DENIED, hidden);
      const sub = interaction.options.getSubcommand();
      if (sub === 'set') {
        const updated = character.set(interaction.options.getString('field'), interaction.options.getString('text'));
        return say(interaction, 'Character', `Campo atualizado · Field updated: **${interaction.options.getString('field')}**\n${clip(updated[interaction.options.getString('field')], 800)}`, hidden);
      }
      if (sub === 'reset') {
        character.reset();
        return say(interaction, 'Character', 'Personagem restaurado ao padrão. · Character restored to default.', hidden);
      }
      const current = character.get();
      return say(interaction, `Character · ${current.name}`, `**Profile**\n${clip(current.profile, 900)}\n\n**Personality**\n${clip(current.personality, 900)}\n\n**Knowledge**\n${clip(current.knowledge || '(vazio · empty)', 900)}`, hidden);
    },
    async freewill(interaction) {
      if (!isOwner(interaction)) return say(interaction, 'Baissus', DENIED, hidden);
      const sub = interaction.options.getSubcommand();
      if (sub === 'enable') freewill.update({ enabled: true });
      else if (sub === 'disable') freewill.update({ enabled: false });
      else if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel');
        const current = freewill.status().channelIds;
        freewill.update({ channelIds: interaction.options.getString('action') === 'add' ? [...current, channel.id] : current.filter((id) => id !== channel.id) });
      } else if (sub === 'limits') freewill.update({ intervalMinutes: interaction.options.getInteger('minutes'), maxPerDay: interaction.options.getInteger('per_day') });
      const data = freewill.status();
      const warn = data.enabled && !data.channelIds.length ? '\nSem canais, nada será enviado. · No channels, nothing will be sent.' : '';
      return say(interaction, 'Free Will', `Ligado · Enabled: **${data.enabled ? 'sim · yes' : 'não · no'}**\nCanais · Channels: ${data.channelIds.length ? data.channelIds.map((id) => `<#${id}>`).join(' ') : '(nenhum · none)'}\nIntervalo · Interval: ${data.intervalMinutes} min\nMáximo por dia · Max per day: ${data.maxPerDay}${warn}`, hidden);
    },
    async economy(interaction) {
      if (!isOwner(interaction)) return say(interaction, 'Baissus', DENIED, hidden);
      const target = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      if (target.bot) return say(interaction, 'Economy', 'Bots não têm carteira. · Bots have no wallet.', hidden);
      const balance = economy.add(target.id, amount);
      return say(interaction, 'Economy', `+${number(amount)} → <@${target.id}>\nSaldo · Balance: ${number(balance)}`, hidden);
    },
  };

  async function route(interaction) {
    if (interaction.guildId && interaction.guildId !== config.guildId) return;
    if (interaction.isButton?.() && String(interaction.customId).startsWith('trivia:')) {
      const [, id, index] = interaction.customId.split(':');
      const result = trivia.answer(id, interaction.user.id, Number(index));
      if (!result.ok) return interaction.reply({ content: result.reason, ...hidden });
      return interaction.reply({ content: result.correct ? `Certo! +${result.reward} moedas · Correct! +${result.reward} coins. ${result.explanation}` : `Errado. Era · Wrong. It was: ${result.right}. ${result.explanation}`, ...hidden });
    }
    if (!interaction.isChatInputCommand?.()) return;
    const handler = handlers[interaction.commandName];
    if (!handler) return;
    try {
      await handler(interaction);
    } catch (error) {
      console.warn(`Comando ${interaction.commandName} falhou:`, error?.message || error);
      const body = { content: 'Algo deu errado. · Something went wrong.', ...hidden };
      if (interaction.deferred || interaction.replied) await interaction.followUp(body).catch(() => null);
      else await interaction.reply(body).catch(() => null);
    }
  }

  return { route, isOwner, handlers };
}

module.exports = { createCommands, commandList };
