export class AiProviderError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
  }
}

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

/** Used when no AI provider is configured. */
export class NullProvider {
  name = 'none';
  model = null;
  isAvailable = false;

  async generate() {
    return null;
  }
}

/**
 * Any OpenAI-compatible Chat Completions API:
 * OpenAI, Azure OpenAI, Groq, OpenRouter, Together, Hugging Face router, Ollama, LM Studio…
 */
export class OpenAICompatibleProvider {
  name = 'openai';
  isAvailable = true;

  constructor({ apiKey, model, baseUrl, timeoutMs = 15_000, maxTokens = 300, temperature, fetchImpl = globalThis.fetch }) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.maxTokens = maxTokens;
    this.temperature = temperature;
    this.fetch = fetchImpl;
  }

  async generate({ system, user }) {
    // OpenAI's own API renamed max_tokens; compatible third-party APIs still expect the old name.
    const tokenParam = this.baseUrl.includes('api.openai.com') ? 'max_completion_tokens' : 'max_tokens';
    const res = await this.fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey && { Authorization: `Bearer ${this.apiKey}` }),
      },
      body: JSON.stringify({
        model: this.model,
        [tokenParam]: this.maxTokens,
        ...(this.temperature !== undefined && { temperature: this.temperature }),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const data = await readJson(res);
    if (!res.ok) throw new AiProviderError(data?.error?.message ?? `AI request failed with status ${res.status}`, res.status);
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' ? content.trim() || null : null;
  }
}

/** Anthropic Messages API (Claude models). */
export class AnthropicProvider {
  name = 'anthropic';
  isAvailable = true;

  constructor({ apiKey, model, baseUrl, timeoutMs = 15_000, maxTokens = 300, temperature, fetchImpl = globalThis.fetch }) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = (baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.maxTokens = maxTokens;
    this.temperature = temperature;
    this.fetch = fetchImpl;
  }

  async generate({ system, user }) {
    const res = await this.fetch(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: this.maxTokens,
        ...(this.temperature !== undefined && { temperature: this.temperature }),
        system,
        messages: [{ role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const data = await readJson(res);
    if (!res.ok) throw new AiProviderError(data?.error?.message ?? `AI request failed with status ${res.status}`, res.status);
    const text = (data?.content ?? [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
      .trim();
    return text || null;
  }
}

export function createAiProvider(aiConfig, { fetchImpl } = {}) {
  const options = { ...aiConfig, ...(fetchImpl && { fetchImpl }) };
  switch (aiConfig?.provider) {
    case 'openai':
      return new OpenAICompatibleProvider(options);
    case 'anthropic':
      return new AnthropicProvider(options);
    default:
      return new NullProvider();
  }
}
