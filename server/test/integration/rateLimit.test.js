// Separate file = separate process, so a tiny auth limit doesn't affect the other suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_URI, startApp, client } from './helpers.js';

if (!TEST_URI) {
  test('rate limit', { skip: 'Set MONGODB_TEST_URI to run' }, () => {});
} else {
  test('login/register are rate limited per IP', async () => {
    const app = await startApp({ AUTH_RATE_LIMIT_MAX: '4' });
    try {
      const c = client(app.base);
      const statuses = [];
      for (let i = 0; i < 6; i++) statuses.push((await c.post('/auth/login', { email: 'x@y.co', password: 'Wrong1234' })).status);
      assert.deepEqual(statuses, [401, 401, 401, 401, 429, 429]);
      const limited = await c.post('/auth/login', { email: 'x@y.co', password: 'Wrong1234' });
      assert.equal(limited.data.code, 'RATE_LIMITED');
    } finally { await app.close(); }
  });
}
