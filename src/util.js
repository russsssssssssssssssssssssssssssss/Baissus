const DEFAULT_FOOTER = 'RUSS • Music • Experience • Jazz • Classics';
const GOLD = 13938487;

const clip = (value, size) => (String(value ?? '').length > size ? `${String(value).slice(0, size - 1)}…` : String(value ?? ''));
const safeText = (value) => String(value ?? '').replace(/@(everyone|here)/gi, '@\u200b$1');
const number = (value) => Number(value).toLocaleString('pt-BR');
const dayKey = (ms) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 10);

function splitMessage(value, size = 1900) {
  const parts = [];
  let rest = String(value ?? '').trim();
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size / 2) cut = rest.lastIndexOf(' ', size);
    if (cut < size / 2) cut = size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

module.exports = { DEFAULT_FOOTER, GOLD, clip, safeText, number, dayKey, splitMessage };
