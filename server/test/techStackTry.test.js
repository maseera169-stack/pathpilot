// MOCKED TESTS for scripts/techStackTry.js (Stage 3.3A). fetch is replaced by a fake that returns Gemini-SHAPED replies built
// from a hand-written fixture. No request leaves the machine and no quota is used. A pass here is NOT a Gemini verification.
// The real aiService, agentRunner and Tech Stack validator run underneath.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main, trialInput } from '../scripts/techStackTry.js';
import { checkInput } from '../agents/techStackAgent.js';
import { techStackFor } from './helpers/techStackFixtures.js';

const KEY_VALUE = 'test-only-fake-key-000000';
const AI_VARS = ['LLM_PROVIDER', 'GEMINI_API_KEY', 'LLM_API_KEY', 'LLM_MODEL', 'GEMINI_MODEL', 'LLM_BASE_URL', 'LLM_TIMEOUT_MS', 'LLM_MAX_RETRIES', 'LLM_RETRY_BASE_MS', 'LLM_MAX_INVALID_RETRIES'];
const reply = (data, finishReason = 'STOP') => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: typeof data === 'string' ? data : JSON.stringify(data) }] }, finishReason }],
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 200 }, modelVersion: 'mock-model',
}), { status: 200 });
const good = () => techStackFor(trialInput(), {}, { ai: false });

// Runs main() with a controlled environment and a fake fetch, then restores both.
async function trial({ env = { GEMINI_API_KEY: KEY_VALUE }, replies = [], args = [] } = {}) {
  const saved = Object.fromEntries(AI_VARS.map((k) => [k, process.env[k]]));
  const realFetch = globalThis.fetch;
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-try-'));
  const urls = [], lines = [];
  try {
    for (const k of AI_VARS) delete process.env[k];
    Object.assign(process.env, env);
    const fake = async (url) => { urls.push(url); if (!replies.length) throw new Error('unexpected request'); return replies.shift(); };
    globalThis.fetch = fake;
    const code = await main(args, { log: (l) => lines.push(l), outDir });
    assert.equal(globalThis.fetch, fake, 'fetch is restored');
    assert.equal(process.env.LLM_MAX_RETRIES, env.LLM_MAX_RETRIES, 'retry setting is restored');
    const files = fs.readdirSync(outDir).map((f) => fs.readFileSync(path.join(outDir, f), 'utf8'));
    return { code, urls, log: lines.join('\n'), files, saved: files[0] ? JSON.parse(files[0]) : null };
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

test('[mock] the trial input passes the real Tech Stack input check', () => {
  assert.deepEqual(checkInput(trialInput()), []);
});
test('[mock] dry run needs no key and sends nothing', async () => {
  const r = await trial({ env: {}, args: ['--dry-run'] });
  assert.equal(r.code, 0); assert.equal(r.urls.length, 0); assert.equal(r.files.length, 0);
});
test('[mock] refuses without sending anything: no key, placeholder key, other provider, other base URL, bad options', async () => {
  const cases = [
    { env: {} },
    { env: { GEMINI_API_KEY: 'your_actual_api_key' } },
    { env: { LLM_PROVIDER: 'openai', LLM_API_KEY: KEY_VALUE, LLM_MODEL: 'x' } },
    { env: { GEMINI_API_KEY: KEY_VALUE, LLM_BASE_URL: 'http://localhost:9999' } },
    { args: ['--dryrun'] },
    { args: ['--max-invalid', '9'] },
    { args: ['--only', 'no-such-idea'] },
  ];
  for (const c of cases) {
    const r = await trial(c);
    assert.equal(r.code, 2, JSON.stringify(c)); assert.equal(r.urls.length, 0);
    assert.equal(r.log.includes(KEY_VALUE), false);
  }
});
test('[mock] a valid Gemini-shaped reply is parsed, validated and reported with one request, without exposing the key', async () => {
  const r = await trial({ replies: [reply(good())] });
  assert.equal(r.code, 0, r.log); assert.equal(r.urls.length, 1);
  assert.ok(r.urls[0].startsWith('https://generativelanguage.googleapis.com/')); assert.equal(r.urls[0].includes(KEY_VALUE), false);
  assert.equal(r.saved.verified, true); assert.equal(r.saved.result.output.stackStatus, 'recommended'); assert.equal(r.saved.result.provider, 'gemini');
  assert.equal(r.saved.requests[0].usage.outputTokens, 200);
  for (const text of [r.log, ...r.files]) assert.equal(text.includes(KEY_VALUE), false);
});
test('[mock] an invalid reply gets one corrective retry through the shared runner', async () => {
  const r = await trial({ replies: [reply({ summary: 'x' }), reply(good())] });
  assert.equal(r.code, 0, r.log); assert.equal(r.urls.length, 2); assert.equal(r.saved.rejectedAnswers.length, 1); assert.equal(r.saved.result.invalidOutputs, 1);
});
test('[mock] two invalid replies: not verified, and no third request', async () => {
  const r = await trial({ replies: [reply({}), reply({})] });
  assert.equal(r.code, 1); assert.equal(r.urls.length, 2); assert.equal(r.saved.verified, false); assert.equal(r.saved.rejectedAnswers.length, 2);
});
test('[mock] a cut-off reply is reported as truncated and is not retried by default', async () => {
  const r = await trial({ replies: [reply('{"summary":', 'MAX_TOKENS')] });
  assert.equal(r.code, 1); assert.equal(r.urls.length, 1); assert.equal(r.saved.truncated, true); assert.match(r.log, /MAX_TOKENS/);
});
test('[mock] a rate limit or rejected key is reported after exactly one request', async () => {
  for (const [status, code] of [[429, 'AI_RATE_LIMITED'], [403, 'AI_AUTH_FAILED']]) {
    const r = await trial({ replies: [new Response('{}', { status })] });
    assert.equal(r.code, 1); assert.equal(r.urls.length, 1); assert.equal(r.saved.error.code, code);
    assert.equal(r.log.includes(KEY_VALUE), false);
  }
});
