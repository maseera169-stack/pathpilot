import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateJson, getAiConfig, configProblem, DEFAULT_GEMINI_MODEL } from '../services/aiService.js';

// A local HTTP server stands in for the provider so request building, parsing,
// retry and error mapping can be verified without a real key. Test-only.
function mock(handler) {
  return new Promise((resolve) => {
    const calls = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => { calls.push({ url: req.url, headers: req.headers, body: body ? JSON.parse(body) : null }); handler(calls.length, req, res); });
    });
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, calls, close: () => { server.closeAllConnections(); server.close(); } }));
  });
}
const KEYS = ['LLM_PROVIDER', 'LLM_API_KEY', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'LLM_MODEL', 'LLM_BASE_URL', 'LLM_TIMEOUT_MS', 'LLM_MAX_RETRIES', 'LLM_RETRY_BASE_MS'];
const setEnv = (env) => { KEYS.forEach((k) => delete process.env[k]); Object.assign(process.env, { LLM_RETRY_BASE_MS: '1', ...env }); };
const json = (res, status, obj, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
const prompt = { system: 'sys', user: 'usr' };

test('reports exactly which settings are missing', () => {
  setEnv({ LLM_PROVIDER: 'openai' });
  const cfg = getAiConfig();
  assert.equal(cfg.configured, false);
  assert.deepEqual(cfg.missing, ['LLM_API_KEY', 'LLM_MODEL']);
  assert.match(configProblem(cfg), /LLM_API_KEY, LLM_MODEL/);
});

test('no key -> AI_NOT_CONFIGURED, no network call, no fallback', async () => {
  setEnv({});
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_NOT_CONFIGURED');
});

test('openai: sends bearer key + model + messages, parses JSON', async () => {
  const m = await mock((_n, _q, res) => json(res, 200, { choices: [{ message: { content: '{"ok":true}' } }] }));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'sk-test', LLM_MODEL: 'm1', LLM_BASE_URL: m.url });
  const r = await generateJson(prompt);
  assert.deepEqual(r.data, { ok: true });
  assert.equal(m.calls[0].url, '/chat/completions');
  assert.equal(m.calls[0].headers.authorization, 'Bearer sk-test');
  assert.equal(m.calls[0].body.model, 'm1');
  assert.deepEqual(m.calls[0].body.messages.map((x) => x.role), ['system', 'user']);
  m.close();
});

test('anthropic: sends x-api-key, system prompt, parses fenced JSON', async () => {
  const m = await mock((_n, _q, res) => json(res, 200, { content: [{ type: 'text', text: '```json\n{"ok":2}\n```' }] }));
  setEnv({ LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'ak-test', LLM_MODEL: 'm2', LLM_BASE_URL: m.url });
  const r = await generateJson(prompt);
  assert.deepEqual(r.data, { ok: 2 });
  assert.equal(m.calls[0].url, '/messages');
  assert.equal(m.calls[0].headers['x-api-key'], 'ak-test');
  assert.equal(m.calls[0].body.system, 'sys');
  m.close();
});

test('429 is retried and then succeeds', async () => {
  const m = await mock((n, _q, res) => (n === 1 ? json(res, 429, {}, { 'retry-after': '0' }) : json(res, 200, { choices: [{ message: { content: '{"a":1}' } }] })));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url });
  const r = await generateJson(prompt);
  assert.equal(r.attempts, 2); assert.equal(m.calls.length, 2);
  m.close();
});

test('persistent 429 ends as AI_RATE_LIMITED after bounded retries', async () => {
  const m = await mock((_n, _q, res) => json(res, 429, {}, { 'retry-after': '0' }));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url, LLM_MAX_RETRIES: '2' });
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_RATE_LIMITED');
  assert.equal(m.calls.length, 3);
  m.close();
});

test('401 is not retried and maps to AI_AUTH_FAILED', async () => {
  const m = await mock((_n, _q, res) => json(res, 401, { error: 'secret details' }));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url });
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_AUTH_FAILED' && !e.message.includes('secret'));
  assert.equal(m.calls.length, 1);
  m.close();
});

test('400 (e.g. bad model) is not retried', async () => {
  const m = await mock((_n, _q, res) => json(res, 400, {}));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url });
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_PROVIDER_ERROR' && e.status === 400);
  assert.equal(m.calls.length, 1);
  m.close();
});

test('non-JSON output -> AI_BAD_OUTPUT', async () => {
  const m = await mock((_n, _q, res) => json(res, 200, { choices: [{ message: { content: 'Sure! Here you go.' } }] }));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url, LLM_MAX_RETRIES: '0' });
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_BAD_OUTPUT');
  m.close();
});

test('slow provider -> AI_TIMEOUT', async () => {
  const m = await mock(() => { /* never responds */ });
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url, LLM_TIMEOUT_MS: '60', LLM_MAX_RETRIES: '0' });
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_TIMEOUT');
  m.close();
});

test('placeholder / template keys are rejected as not configured, with a clear message', () => {
  for (const key of ['your_actual_api_key', 'YOUR_API_KEY_HERE', '<paste-key>', 'changeme', 'sk-...']) {
    setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: key, LLM_MODEL: 'm' });
    const cfg = getAiConfig();
    assert.equal(cfg.configured, false, key);
    assert.match(configProblem(cfg), /placeholder/i);
  }
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'sk-proj-abcdefghijklmnopqrstuvwxyz0123456789', LLM_MODEL: 'm' });
  assert.equal(getAiConfig().configured, true);
});

test('values are trimmed and stray quotes removed (Windows/CRLF .env files)', () => {
  setEnv({ LLM_PROVIDER: ' OpenAI\r', LLM_API_KEY: '"sk-realkey-1234567890abcdef"\r', LLM_MODEL: 'gpt-x ' });
  const cfg = getAiConfig();
  assert.equal(cfg.provider, 'openai'); assert.equal(cfg.apiKey, 'sk-realkey-1234567890abcdef'); assert.equal(cfg.model, 'gpt-x'); assert.equal(cfg.configured, true);
});

// ---------------- Gemini ----------------
const gem = (extra = {}) => ({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'AIzaFAKEKEY1234567890', ...extra });
const gemOk = (text) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] });

test('gemini: only the key is needed — free-tier default model is used', () => {
  setEnv(gem());
  const cfg = getAiConfig();
  assert.equal(cfg.configured, true); assert.equal(cfg.model, DEFAULT_GEMINI_MODEL); assert.equal(cfg.model, 'gemini-3.5-flash-lite');
  setEnv(gem({ GEMINI_MODEL: 'gemini-3.1-flash-lite' })); assert.equal(getAiConfig().model, 'gemini-3.1-flash-lite');
  setEnv(gem({ LLM_MODEL: 'models/custom-x' })); assert.equal(getAiConfig().model, 'models/custom-x');
});

test('gemini: missing key names GEMINI_API_KEY; placeholder is rejected; provider auto-detected from the key', () => {
  setEnv({ LLM_PROVIDER: 'gemini' });
  assert.match(configProblem(getAiConfig()), /GEMINI_API_KEY/);
  setEnv(gem({ GEMINI_API_KEY: 'your_actual_api_key' }));
  assert.match(configProblem(getAiConfig()), /GEMINI_API_KEY.*placeholder/i);
  setEnv({ GEMINI_API_KEY: 'AIzaFAKEKEY1234567890' });
  assert.equal(getAiConfig().provider, 'gemini'); assert.equal(getAiConfig().configured, true);
});

test('gemini: request goes to :generateContent with the key in a header (never the URL), system prompt and JSON mode', async () => {
  const m = await mock((_n, _q, res) => json(res, 200, gemOk('```json\n{"ok":3}\n```')));
  setEnv(gem({ LLM_BASE_URL: m.url, LLM_MODEL: 'models/gemini-3.5-flash-lite' }));
  const r = await generateJson(prompt);
  assert.deepEqual(r.data, { ok: 3 }); assert.equal(r.provider, 'gemini');
  const c = m.calls[0];
  assert.equal(c.url, '/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(c.headers['x-goog-api-key'], 'AIzaFAKEKEY1234567890'); assert.ok(!c.url.includes('AIza'));
  assert.equal(c.body.systemInstruction.parts[0].text, 'sys'); assert.equal(c.body.contents[0].parts[0].text, 'usr');
  assert.equal(c.body.generationConfig.responseMimeType, 'application/json');
  m.close();
});

test('gemini: ignores "thought" parts and joins text parts', async () => {
  const m = await mock((_n, _q, res) => json(res, 200, { candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }, { text: '{"a":' }, { text: '1}' }] } }] }));
  setEnv(gem({ LLM_BASE_URL: m.url }));
  assert.deepEqual((await generateJson(prompt)).data, { a: 1 });
  m.close();
});

test('gemini: invalid key (HTTP 400 API_KEY_INVALID) -> AI_AUTH_FAILED, not retried, body not leaked', async () => {
  const m = await mock((_n, _q, res) => json(res, 400, { error: { code: 400, message: 'API key not valid. secret-detail', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }));
  setEnv(gem({ LLM_BASE_URL: m.url }));
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_AUTH_FAILED' && !e.message.includes('secret-detail'));
  assert.equal(m.calls.length, 1);
  m.close();
});

test('gemini: per-minute 429 is retried using the suggested delay, then succeeds', async () => {
  const m = await mock((n, _q, res) => (n === 1
    ? json(res, 429, { error: { status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }, { retryDelay: '0s' }] } })
    : json(res, 200, gemOk('{"a":1}'))));
  setEnv(gem({ LLM_BASE_URL: m.url }));
  const r = await generateJson(prompt);
  assert.equal(r.attempts, 2); assert.equal(m.calls.length, 2);
  m.close();
});

test('gemini: daily free quota exhausted -> clear message, no pointless retries', async () => {
  const m = await mock((_n, _q, res) => json(res, 429, { error: { status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }));
  setEnv(gem({ LLM_BASE_URL: m.url }));
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_RATE_LIMITED' && /daily/i.test(e.message));
  assert.equal(m.calls.length, 1);
  m.close();
});

test('gemini: long retry delay is not waited out (fail fast with guidance)', async () => {
  const m = await mock((_n, _q, res) => json(res, 429, { error: { status: 'RESOURCE_EXHAUSTED', details: [{ retryDelay: '55s' }] } }));
  setEnv(gem({ LLM_BASE_URL: m.url }));
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_RATE_LIMITED' && /minute/i.test(e.message));
  assert.equal(m.calls.length, 1);
  m.close();
});

test('gemini: unknown model (404) points to the model list', async () => {
  const m = await mock((_n, _q, res) => json(res, 404, { error: { status: 'NOT_FOUND' } }));
  setEnv(gem({ LLM_BASE_URL: m.url, LLM_MODEL: 'nope' }));
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_PROVIDER_ERROR' && /check:ai -- --models/.test(e.message));
  assert.equal(m.calls.length, 1);
  m.close();
});

test('gemini: safety block and empty candidates become AI_BAD_OUTPUT, never fake text', async () => {
  const m = await mock((_n, _q, res) => json(res, 200, { promptFeedback: { blockReason: 'SAFETY' } }));
  setEnv(gem({ LLM_BASE_URL: m.url, LLM_MAX_RETRIES: '0' }));
  await assert.rejects(generateJson(prompt), (e) => e.code === 'AI_BAD_OUTPUT');
  m.close();
});


test('external cancellation aborts an in-flight provider fetch without converting it to a retryable timeout', async () => {
  const m = await mock(() => { /* deliberately hold the response open */ });
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url, LLM_TIMEOUT_MS: '5000', LLM_MAX_RETRIES: '2' });
  const controller = new AbortController();
  const reason = Object.assign(new Error('Blueprint lease lost'), { code: 'BLUEPRINT_LEASE_LOST' });
  const pending = generateJson(prompt, { signal: controller.signal });
  await new Promise((resolve) => setTimeout(resolve, 25));
  controller.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
  assert.equal(m.calls.length, 1, 'a cancelled request must not be retried');
  m.close();
});

test('external cancellation interrupts a transient-error retry delay', async () => {
  const m = await mock((_n, _q, res) => json(res, 503, {}));
  setEnv({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: m.url, LLM_RETRY_BASE_MS: '5000', LLM_MAX_RETRIES: '2' });
  const controller = new AbortController();
  const reason = Object.assign(new Error('Blueprint lease lost during retry wait'), { code: 'BLUEPRINT_LEASE_LOST' });
  const pending = generateJson(prompt, { signal: controller.signal });
  try {
    while (m.calls.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    // Let the 503 response enter its 5-second retry delay before cancelling.
    await new Promise((resolve) => setTimeout(resolve, 30));
    controller.abort(reason);
    await assert.rejects(pending, (error) => error === reason);
    assert.equal(m.calls.length, 1, 'no second provider call should start after cancellation');
  } finally { m.close(); }
});
