const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS wallets (user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, last_daily INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS memory (user_id TEXT PRIMARY KEY, notes TEXT NOT NULL DEFAULT '', turns TEXT NOT NULL DEFAULT '[]', exchanges INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS usage (user_id TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
  `);
  const get = db.prepare('SELECT value FROM meta WHERE key = ?');
  const put = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  return {
    db,
    getJson(key, fallback) {
      try {
        const value = JSON.parse(get.get(key)?.value ?? 'null');
        return value ?? fallback;
      } catch {
        return fallback;
      }
    },
    setJson(key, value) { put.run(key, JSON.stringify(value)); },
    close: () => db.close(),
  };
}

module.exports = { openStore };
