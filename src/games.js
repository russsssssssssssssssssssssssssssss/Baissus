const SLOT_SYMBOLS = ['🎷', '🎺', '🎹', '🥁', '🎸', '💎'];
const RPS = { rock: '🪨', paper: '📄', scissors: '✂️' };
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

function createGames({ economy, rng = Math.random }) {
  const pick = (list) => list[Math.floor(rng() * list.length)];

  function coinflip(userId, bet, side) {
    const check = economy.checkBet(userId, bet);
    if (!check.ok) return check;
    economy.take(userId, check.bet);
    const landed = rng() < 0.5 ? 'heads' : 'tails';
    const won = landed === side;
    if (won) economy.add(userId, check.bet * 2);
    return { ok: true, landed, won, bet: check.bet, delta: won ? check.bet : -check.bet, balance: economy.balance(userId) };
  }

  function slots(userId, bet) {
    const check = economy.checkBet(userId, bet);
    if (!check.ok) return check;
    economy.take(userId, check.bet);
    const reels = [pick(SLOT_SYMBOLS), pick(SLOT_SYMBOLS), pick(SLOT_SYMBOLS)];
    const distinct = new Set(reels).size;
    let payout = 0;
    if (distinct === 1) payout = check.bet * (reels[0] === '💎' ? 12 : 5);
    else if (distinct === 2) payout = Math.floor(check.bet * 1.5);
    if (payout) economy.add(userId, payout);
    return { ok: true, reels, bet: check.bet, payout, delta: payout - check.bet, balance: economy.balance(userId) };
  }

  function rps(choice) {
    const bot = pick(Object.keys(RPS));
    const outcome = bot === choice ? 'draw' : (BEATS[choice] === bot ? 'win' : 'lose');
    return { choice, bot, outcome, icons: RPS };
  }

  return { coinflip, slots, rps };
}

function createTrivia({ ai, economy, config, rng = Math.random, now = Date.now }) {
  const pending = new Map();
  const cooldown = new Map();
  const TTL = 60_000;
  const COOLDOWN = 20_000;
  let counter = 0;

  function parse(content) {
    const raw = String(content || '').replace(/```(?:json)?/gi, '').trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      const data = JSON.parse(raw.slice(start, end + 1));
      const options = Array.isArray(data.options) ? data.options.map((option) => String(option).slice(0, 80)) : [];
      const answer = Number(data.answer);
      if (!data.question || options.length !== 4 || !(answer >= 0 && answer <= 3)) return null;
      return { question: String(data.question).slice(0, 300), options, answer, explanation: String(data.explanation || '').slice(0, 300) };
    } catch {
      return null;
    }
  }

  async function create(userId) {
    const wait = (cooldown.get(userId) || 0) + COOLDOWN - now();
    if (wait > 0) return { ok: false, reason: `Espere ${Math.ceil(wait / 1000)} s para outra pergunta. · Wait ${Math.ceil(wait / 1000)} s.` };
    if (!ai.enabled()) return { ok: false, reason: 'Estou sem a minha IA no momento. · My AI is off right now.' };
    cooldown.set(userId, now());
    const topics = ['música e jazz', 'cultura geral', 'ciência', 'geografia', 'cinema e séries', 'história do Brasil', 'tecnologia', 'animais'];
    const content = await ai.chat([
      { role: 'system', content: 'Crie UMA pergunta de múltipla escolha em português, adequada para todas as idades, com 4 alternativas curtas e só uma correta. Responda SOMENTE com JSON no formato {"question":"...","options":["...","...","...","..."],"answer":0,"explanation":"uma frase"} onde answer é o índice (0 a 3) da alternativa correta.' },
      { role: 'user', content: `Tema: ${topics[Math.floor(rng() * topics.length)]}. Sorteio: ${Math.floor(rng() * 100000)}.` },
    ], { maxTokens: 300, temperature: 1 });
    const quiz = parse(content);
    if (!quiz) return { ok: false, reason: 'Não consegui criar a pergunta agora, tente de novo. · Could not create a question, try again.' };
    counter += 1;
    const id = `${now().toString(36)}${counter}`;
    pending.set(id, { ...quiz, answered: new Set(), expires: now() + TTL });
    for (const [key, value] of pending) if (value.expires < now() - 5 * TTL) pending.delete(key);
    return { ok: true, id, question: quiz.question, options: quiz.options, ttl: TTL };
  }

  function answer(id, userId, index) {
    const quiz = pending.get(id);
    if (!quiz || quiz.expires < now()) return { ok: false, reason: 'Essa pergunta já acabou. · This question has ended.' };
    if (quiz.answered.has(userId)) return { ok: false, reason: 'Você já respondeu essa. · You already answered.' };
    quiz.answered.add(userId);
    const correct = index === quiz.answer;
    if (correct) economy.add(userId, config.economy.triviaReward);
    return { ok: true, correct, reward: correct ? config.economy.triviaReward : 0, right: quiz.options[quiz.answer], explanation: quiz.explanation };
  }

  return { create, answer, parse };
}

module.exports = { createGames, createTrivia, SLOT_SYMBOLS, RPS };
