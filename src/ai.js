const ENDPOINTS = { openai: 'https://api.openai.com/v1/chat/completions', gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' };
const TIMEOUT_MS = 25_000;

function createAi({ config, fetchImpl = fetch, log = console }) {
  const enabled = () => Boolean(config.ai.enabled && config.ai.key);

  async function attempt(model, messages, maxTokens, temperature) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const gemini = config.ai.provider === 'gemini';
      const response = await fetchImpl(ENDPOINTS[config.ai.provider] || ENDPOINTS.openai, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.ai.key}` },
        body: JSON.stringify(gemini
          ? { model, messages, max_tokens: Math.max(maxTokens * 4, 1500), temperature, reasoning_effort: 'low' }
          : { model, messages, max_tokens: maxTokens, temperature }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.json().then((body) => body?.error || {}).catch(() => ({}));
        log.warn?.(`IA do Baissus: a API respondeu ${response.status}${detail.code ? ` (${detail.code})` : ''} no modelo ${model}.`);
        return { content: null, retry: response.status >= 500 || response.status === 429 };
      }
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      return { content: typeof content === 'string' && content.trim() ? content.trim() : null, retry: false };
    } catch (error) {
      log.warn?.('IA do Baissus falhou:', error?.message || error);
      return { content: null, retry: true };
    } finally {
      clearTimeout(timer);
    }
  }

  async function chat(messages, { maxTokens = 400, temperature = 0.8 } = {}) {
    if (!enabled()) return null;
    const models = [config.ai.model, config.ai.fallbackModel].filter((model, index, all) => model && all.indexOf(model) === index);
    for (const [index, model] of models.entries()) {
      const outcome = await attempt(model, messages, maxTokens, temperature);
      if (outcome.content || !outcome.retry || index === models.length - 1) return outcome.content;
    }
    return null;
  }

  return { enabled, chat };
}

module.exports = { createAi };
