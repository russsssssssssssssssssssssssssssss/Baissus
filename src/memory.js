const { clip } = require('./util');

const MAX_TURNS = 12;
const SUMMARIZE_EVERY = 10;
const NOTES_LIMIT = 800;

function createMemory({ store, ai, now = Date.now, log = console }) {
  const db = store.db;
  const select = db.prepare('SELECT notes, turns, exchanges FROM memory WHERE user_id = ?');
  const upsert = db.prepare('INSERT INTO memory (user_id, notes, turns, exchanges, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET notes = excluded.notes, turns = excluded.turns, exchanges = excluded.exchanges, updated_at = excluded.updated_at');
  const wipe = db.prepare('DELETE FROM memory WHERE user_id = ?');

  function read(userId) {
    const row = select.get(userId);
    if (!row) return { notes: '', turns: [], exchanges: 0 };
    let turns = [];
    try { turns = JSON.parse(row.turns); } catch { turns = []; }
    return { notes: row.notes, turns: Array.isArray(turns) ? turns : [], exchanges: row.exchanges };
  }

  const write = (userId, data) => { upsert.run(userId, data.notes, JSON.stringify(data.turns), data.exchanges, now()); };

  function view(userId) {
    return read(userId);
  }

  function forget(userId) {
    const had = Boolean(select.get(userId));
    wipe.run(userId);
    return had;
  }

  function record(userId, text, answer) {
    const data = read(userId);
    data.turns = [...data.turns, { role: 'user', content: clip(text, 500) }, { role: 'assistant', content: clip(answer, 500) }].slice(-MAX_TURNS);
    data.exchanges += 1;
    write(userId, data);
    return data.exchanges % SUMMARIZE_EVERY === 0;
  }

  async function summarize(userId) {
    const data = read(userId);
    if (!data.turns.length) return false;
    const conversation = data.turns.map((turn) => `${turn.role === 'user' ? 'Pessoa' : 'Você'}: ${turn.content}`).join('\n');
    const answer = await ai.chat([
      { role: 'system', content: `Você mantém anotações curtas sobre uma pessoa de um servidor de Discord, para conversar melhor com ela depois. Atualize as anotações com no máximo ${NOTES_LIMIT} caracteres, em frases curtas, usando só o que a PESSOA disse sobre si (nome preferido, gostos, projetos, idioma). Nunca anote saúde, finanças, política, religião, sexualidade, idade, endereço, contatos ou dados de terceiros. Responda só com as anotações.` },
      { role: 'user', content: `Anotações atuais:\n${data.notes || '(vazio)'}\n\nConversa recente:\n${conversation}` },
    ], { maxTokens: 300, temperature: 0.2 }).catch((error) => { log.warn?.('Memória: resumo falhou:', error?.message || error); return null; });
    if (!answer) return false;
    write(userId, { ...read(userId), notes: clip(answer.replace(/@(everyone|here)/gi, ''), NOTES_LIMIT) });
    return true;
  }

  return { view, forget, record, summarize };
}

module.exports = { createMemory, MAX_TURNS, SUMMARIZE_EVERY };
