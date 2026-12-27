const BALL = [
  'Sim, com certeza. · Yes, definitely.', 'Tudo indica que sim. · Signs point to yes.', 'Pode apostar. · You can bet on it.',
  'Talvez. · Maybe.', 'Pergunte de novo mais tarde. · Ask again later.', 'Não conte com isso. · Do not count on it.',
  'Minha resposta é não. · My answer is no.', 'Muito duvidoso. · Very doubtful.',
];

const FALLBACK_JOKES = [
  'Por que o saxofonista levou uma escada ao show? Para alcançar as notas altas. · Why did the sax player bring a ladder? To reach the high notes.',
  'O que o pianista disse ao baterista? Entra no ritmo! · What did the pianist tell the drummer? Get in the groove!',
  'Por que o trompetista nunca se perde? Porque sempre segue a melodia. · Why does the trumpeter never get lost? He follows the melody.',
];

function createFun({ ai, rng = Math.random }) {
  const pick = (list) => list[Math.floor(rng() * list.length)];

  const eightBall = () => pick(BALL);

  function ship(firstId, secondId) {
    const pair = [String(firstId), String(secondId)].sort().join(':');
    let hash = 0;
    for (const char of pair) hash = (hash * 31 + char.charCodeAt(0)) % 101;
    const label = hash >= 90 ? 'Alma gêmea do jazz · Jazz soulmates' : hash >= 70 ? 'Combinação perfeita · Great match' : hash >= 40 ? 'Dá para rolar um dueto · A duet could work' : 'Só amizade, e tá ótimo · Just friends, and that is great';
    return { percent: hash, label };
  }

  function roll(spec = '1d6') {
    const match = /^(\d{1,2})?d(\d{1,4})$/i.exec(String(spec).trim());
    if (!match) return null;
    const count = Number(match[1] || 1);
    const sides = Number(match[2]);
    if (!(count >= 1 && count <= 20 && sides >= 2)) return null;
    const rolls = Array.from({ length: count }, () => 1 + Math.floor(rng() * sides));
    return { count, sides, rolls, total: rolls.reduce((sum, value) => sum + value, 0) };
  }

  async function joke() {
    if (ai.enabled()) {
      const answer = await ai.chat([
        { role: 'system', content: 'Conte UMA piada curta, leve e adequada para todas as idades, sobre música ou jazz, em português. Máximo 40 palavras. Sem ofender ninguém.' },
        { role: 'user', content: `Sorteio ${Math.floor(rng() * 100000)}` },
      ], { maxTokens: 120, temperature: 1 });
      if (answer) return answer;
    }
    return pick(FALLBACK_JOKES);
  }

  return { eightBall, ship, roll, joke };
}

module.exports = { createFun };
