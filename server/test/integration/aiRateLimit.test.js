// Own file = own process, so limiter state from other suites can't interfere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_URI, startApp, client } from './helpers.js';

if (!TEST_URI) {
  test('AI rate limit', { skip: 'Set MONGODB_TEST_URI to run' }, () => {});
} else {
  test('AI runs are limited per student', async () => {
    const { startFakeProvider, reply, completion, answerFor, waitForTerminal, projectBody, studentA } = await import('./helpers.js');
    const provider = await startFakeProvider((_n, body, res) => reply(res, 200, completion(answerFor(body))));
    Object.assign(process.env, { LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: provider.url });
    const app = await startApp({ AI_RATE_LIMIT_MAX: '2' });
    try {
      const c = client(app.base);
      await c.post('/auth/register', studentA);
      const p = (await c.post('/projects', { ...projectBody, submit: true })).data.project;
      const codes = [];
      for (let i = 0; i < 3; i++) {
        const r = await c.post('/agents/project-intake/run', { projectId: p.id });
        codes.push(r.status);
        if (r.status === 202) await waitForTerminal(c, r.data.execution.id);
      }
      assert.deepEqual(codes, [202, 202, 429]);
    } finally { provider.close(); await app.close(); }
  });
}
