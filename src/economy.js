const DAY_MS = 24 * 3600_000;

function createEconomy({ store, config, now = Date.now }) {
  const db = store.db;
  const select = db.prepare('SELECT balance, last_daily, streak FROM wallets WHERE user_id = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO wallets (user_id, balance, last_daily, streak) VALUES (?, 0, 0, 0)');
  const setBalance = db.prepare('UPDATE wallets SET balance = ? WHERE user_id = ?');
  const setDaily = db.prepare('UPDATE wallets SET balance = ?, last_daily = ?, streak = ? WHERE user_id = ?');
  const leaders = db.prepare('SELECT user_id, balance FROM wallets WHERE balance > 0 ORDER BY balance DESC LIMIT ?');

  function wallet(userId) {
    insert.run(userId);
    return select.get(userId);
  }

  const balance = (userId) => wallet(userId).balance;

  function add(userId, amount) {
    const current = wallet(userId);
    const next = Math.max(0, current.balance + Math.floor(amount));
    setBalance.run(next, userId);
    return next;
  }

  function take(userId, amount) {
    const current = wallet(userId);
    const cost = Math.floor(amount);
    if (!(cost > 0) || current.balance < cost) return false;
    setBalance.run(current.balance - cost, userId);
    return true;
  }

  function daily(userId) {
    const current = wallet(userId);
    const time = now();
    const readyAt = current.last_daily + DAY_MS;
    if (current.last_daily && time < readyAt) return { ok: false, readyAt };
    const streak = current.last_daily && time - current.last_daily <= 2 * DAY_MS ? Math.min(current.streak + 1, 30) : 1;
    const amount = config.economy.dailyBase + Math.min(streak - 1, 7) * 20;
    setDaily.run(current.balance + amount, time, streak, userId);
    return { ok: true, amount, streak, balance: current.balance + amount };
  }

  const top = (limit = 10) => leaders.all(limit).map((row) => ({ userId: row.user_id, balance: row.balance }));

  function checkBet(userId, bet) {
    const value = Math.floor(Number(bet));
    if (!(value >= config.economy.minBet)) return { ok: false, reason: `A aposta mínima é ${config.economy.minBet}. · Minimum bet is ${config.economy.minBet}.` };
    if (value > config.economy.maxBet) return { ok: false, reason: `A aposta máxima é ${config.economy.maxBet}. · Maximum bet is ${config.economy.maxBet}.` };
    if (balance(userId) < value) return { ok: false, reason: 'Moedas insuficientes. · Not enough coins.' };
    return { ok: true, bet: value };
  }

  return { balance, add, take, daily, top, checkBet };
}

module.exports = { createEconomy };
