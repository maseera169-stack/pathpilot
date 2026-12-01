// Provider-agnostic LLM client: Gemini (free tier), OpenAI chat-completions, or Anthropic messages.
// Uses built-in fetch, no SDK dependency. Never logs prompts, responses or keys, and never puts keys in URLs.

export class AiError extends Error {
  constructor(code, message, { status = null, retryable = false } = {}) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

// A model that is free of charge on the Gemini API free tier (checked Nov 2026). Override with LLM_MODEL / GEMINI_MODEL.
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const PROVIDERS = {
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
  openai: { baseUrl: 'https://api.openai.com/v1', path: '/chat/completions' },
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', path: '/messages' },
};

// Obvious "fill me in" values copied from templates (e.g. GEMINI_API_KEY=your_actual_api_key).
const PLACEHOLDER = /^(your[_\- ]|<|\[|changeme|replace|insert|xxx|todo|sk-\.\.\.|api[_-]?key$)/i;
export const isPlaceholder = (v) => PLACEHOLDER.test(v) || /your[_-]?(actual|real)?[_-]?(api)?[_-]?key/i.test(v);

// Config is read at call time so a restart with a fixed .env is the only step needed.
export function getAiConfig(env = process.env) {
  const val = (k) => (env[k] || '').trim().replace(/^["']|["']$/g, '');
  // If only a Gemini key is present and no provider was chosen, use Gemini.
  const provider = (val('LLM_PROVIDER') || (val('GEMINI_API_KEY') ? 'gemini' : '')).toLowerCase();
  const isGemini = provider === 'gemini';
  const keyName = isGemini ? 'GEMINI_API_KEY' : 'LLM_API_KEY';
  const apiKey = isGemini ? val('GEMINI_API_KEY') || val('LLM_API_KEY') : val('LLM_API_KEY');
  const model = val('LLM_MODEL') || (isGemini ? val('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL : '');

  const missing = [];
  if (!provider) missing.push('LLM_PROVIDER');
  if (!apiKey) missing.push(keyName);
  if (!model) missing.push('LLM_MODEL');
  const invalidProvider = provider && !PROVIDERS[provider];
  const placeholderKey = !!apiKey && isPlaceholder(apiKey);
  return {
    configured: missing.length === 0 && !invalidProvider && !placeholderKey,
    missing,
    keyName,
    placeholderKey,
    invalidProvider: invalidProvider ? `LLM_PROVIDER must be one of: ${Object.keys(PROVIDERS).join(', ')}` : null,
    provider,
    apiKey,
    model,
    baseUrl: (val('LLM_BASE_URL') || PROVIDERS[provider]?.baseUrl || '').replace(/\/$/, ''),
    timeoutMs: Number(env.LLM_TIMEOUT_MS) || 60000,
    maxRetries: env.LLM_MAX_RETRIES !== undefined ? Number(env.LLM_MAX_RETRIES) : 2,
    retryBaseMs: env.LLM_RETRY_BASE_MS !== undefined ? Number(env.LLM_RETRY_BASE_MS) : 1000,
  };
}

export function configProblem(cfg = getAiConfig()) {
  if (cfg.configured) return null;
  if (cfg.invalidProvider) return cfg.invalidProvider;
  if (cfg.placeholderKey && !cfg.missing.length) return `${cfg.keyName} in the server .env file is still a placeholder. Replace it with your real API key and restart the server.`;
  return `The AI service is not configured. Set ${cfg.missing.join(', ')} in the server .env file and restart the server.`;
}

function mapStatus(status) {
  if (status === 401 || status === 403) return new AiError('AI_AUTH_FAILED', 'The AI provider rejected the configured API key.', { status });
  if (status === 429) return new AiError('AI_RATE_LIMITED', 'The AI provider’s rate limit was reached. Try again in a few minutes.', { status, retryable: true });
  if (status === 408 || status >= 500) return new AiError('AI_PROVIDER_ERROR', `The AI provider is temporarily unavailable (status ${status}).`, { status, retryable: true });
  return new AiError('AI_PROVIDER_ERROR', `The AI provider rejected the request (status ${status}). Check LLM_MODEL and LLM_PROVIDER.`, { status });
}

// Gemini reports a bad key as HTTP 400 (API_KEY_INVALID) and quota problems as 429 RESOURCE_EXHAUSTED.
// The response body is only used to classify the error; it is never copied into messages or logs.
async function mapGeminiError(res) {
  const status = res.status;
  const err = (await res.json().catch(() => null))?.error || {};
  const details = Array.isArray(err.details) ? err.details : [];
  const reason = details.find((d) => d.reason)?.reason;

  if ((status === 400 && (reason === 'API_KEY_INVALID' || /api key/i.test(err.message || ''))) || status === 401 || status === 403) {
    return new AiError('AI_AUTH_FAILED', 'Google rejected the configured Gemini API key. Create a key in Google AI Studio and check GEMINI_API_KEY.', { status });
  }
  if (status === 404) return new AiError('AI_PROVIDER_ERROR', 'Gemini could not find that model. Check LLM_MODEL (run `npm run check:ai -- --models` to list models your key can use).', { status });
  if (status === 429) {
    const violations = details.flatMap((d) => d.violations || []);
    if (violations.some((v) => /PerDay/i.test(`${v.quotaId || ''}${v.quotaMetric || ''}`))) {
      return new AiError('AI_RATE_LIMITED', 'The Gemini free-tier daily quota is used up. It resets at midnight Pacific time; try again later.', { status });
    }
    const delay = parseFloat(details.find((d) => d.retryDelay)?.retryDelay);
    const e = new AiError('AI_RATE_LIMITED', 'The Gemini free-tier per-minute limit was reached. Wait a minute and try again.', { status, retryable: !(delay > 20) });
    if (Number.isFinite(delay)) e.retryAfterMs = Math.min(delay * 1000, 30000);
    return e;
  }
  return mapStatus(status);
}

function buildRequest(cfg, { system, user }) {
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.provider === 'gemini') {
    headers['x-goog-api-key'] = cfg.apiKey; // header, not ?key=, so the key never appears in URLs or proxy logs
    const model = encodeURIComponent(cfg.model.replace(/^models\//, ''));
    return {
      url: `${cfg.baseUrl}/models/${model}:generateContent`,
      headers,
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192 },
      },
    };
  }
  const spec = PROVIDERS[cfg.provider];
  if (cfg.provider === 'openai') {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
    return { url: `${cfg.baseUrl}${spec.path}`, headers, body: { model: cfg.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], response_format: { type: 'json_object' } } };
  }
  headers['x-api-key'] = cfg.apiKey;
  headers['anthropic-version'] = '2023-06-01';
  return { url: `${cfg.baseUrl}${spec.path}`, headers, body: { model: cfg.model, max_tokens: 3000, system, messages: [{ role: 'user', content: user }] } };
}

function extractText(cfg, data) {
  if (cfg.provider === 'openai') return data?.choices?.[0]?.message?.content;
  if (cfg.provider === 'anthropic') return data?.content?.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const cand = data?.candidates?.[0];
  const text = cand?.content?.parts?.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
  if (!text) {
    if (data?.promptFeedback?.blockReason || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST'].includes(cand?.finishReason)) {
      throw new AiError('AI_BAD_OUTPUT', 'Gemini declined to answer this request (safety filter).', { retryable: false });
    }
  }
  if (cand?.finishReason === 'MAX_TOKENS') throw new AiError('AI_BAD_OUTPUT', 'The AI response was cut off before it finished.', { retryable: true });
  return text;
}

async function callOnce(cfg, prompt, { signal } = {}) {
  if (signal?.aborted) throw (signal.reason instanceof Error ? signal.reason : new Error('AI request was cancelled.'));
  const req = buildRequest(cfg, prompt);
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, cfg.timeoutMs);
  let res;
  try {
    res = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: controller.signal });
  } catch (e) {
    if (signal?.aborted) throw (signal.reason instanceof Error ? signal.reason : e);
    if (timedOut || e.name === 'AbortError') throw new AiError('AI_TIMEOUT', 'The AI provider took too long to respond.', { retryable: true });
    throw new AiError('AI_NETWORK', 'Could not reach the AI provider.', { retryable: true });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  if (!res.ok) {
    const err = cfg.provider === 'gemini' ? await mapGeminiError(res) : mapStatus(res.status);
    const retryAfterHeader = res.headers.get('retry-after');
    // Headers.get() returns null when absent; Number(null) is 0, which would
    // accidentally disable exponential backoff for every provider error.
    const ra = retryAfterHeader == null || retryAfterHeader.trim() === '' ? NaN : Number(retryAfterHeader);
    if (Number.isFinite(ra) && ra >= 0 && err.retryAfterMs === undefined) err.retryAfterMs = Math.min(ra * 1000, 30000);
    throw err;
  }

  const data = await res.json().catch(() => null);
  const text = extractText(cfg, data);
  if (!text || typeof text !== 'string') throw new AiError('AI_BAD_OUTPUT', 'The AI provider returned an empty response.', { retryable: true });
  return text;
}

export function parseJsonLoose(text) {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(stripped); } catch { /* fall through */ }
  const a = stripped.indexOf('{'), b = stripped.lastIndexOf('}');
  if (a !== -1 && b > a) { try { return JSON.parse(stripped.slice(a, b + 1)); } catch { /* fall through */ } }
  throw new AiError('AI_BAD_OUTPUT', 'The AI response was not valid JSON.', { retryable: true });
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason instanceof Error ? signal.reason : new Error('AI request was cancelled.'));
  return new Promise((resolve, reject) => {
    const finish = () => { signal?.removeEventListener('abort', onAbort); resolve(); };
    const timer = setTimeout(finish, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(signal.reason instanceof Error ? signal.reason : new Error('AI request was cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// Retries only transient failures (per-minute 429, 5xx, timeouts, network, unparseable output).
export async function generateJson({ system, user }, { signal } = {}) {
  const cfg = getAiConfig();
  const problem = configProblem(cfg);
  if (problem) throw new AiError('AI_NOT_CONFIGURED', problem);

  let lastErr;
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    if (signal?.aborted) throw (signal.reason instanceof Error ? signal.reason : new Error('AI request was cancelled.'));
    try {
      const text = await callOnce(cfg, { system, user }, { signal });
      return { data: parseJsonLoose(text), model: cfg.model, provider: cfg.provider, attempts: attempt + 1 };
    } catch (err) {
      if (signal?.aborted) throw (signal.reason instanceof Error ? signal.reason : err);
      lastErr = err;
      if (!(err instanceof AiError) || !err.retryable || attempt === cfg.maxRetries) throw err;
      await sleep(err.retryAfterMs ?? cfg.retryBaseMs * 2 ** attempt, signal);
    }
  }
  throw lastErr;
}
