import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectBlueprintEnvironment } from '../scripts/blueprintEnvironment.js';

const valid = {
  NODE_ENV: 'test', JWT_SECRET: 'a-dedicated-test-secret-at-least-32-chars',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/pathpilot_dev',
  MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017/pathpilot_test',
  LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'real-test-key-value',
};

test('accepts separate local application and test databases with a configured AI key', () => {
  assert.equal(inspectBlueprintEnvironment(valid).ok, true);
});

test('rejects missing database and provider configuration', () => {
  const result = inspectBlueprintEnvironment({ NODE_ENV: 'test', LLM_PROVIDER: 'gemini' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('MONGODB_TEST_URI')));
  assert.ok(result.errors.some((e) => e.includes('GEMINI_API_KEY')));
});

test('rejects an application database reused as the integration target', () => {
  const result = inspectBlueprintEnvironment({ ...valid, MONGODB_TEST_URI: valid.MONGODB_URI });
  assert.ok(result.errors.some((e) => e.includes('same host and database')));
});

test('blocks remote MongoDB test targets unless explicitly enabled', () => {
  const result = inspectBlueprintEnvironment({ ...valid, MONGODB_TEST_URI: 'mongodb+srv://cluster.example/pathpilot_test' });
  assert.ok(result.errors.some((e) => e.includes('Remote MONGODB_TEST_URI is blocked')));
});

test('remote opt-in still requires a test-named disposable database', () => {
  const result = inspectBlueprintEnvironment({ ...valid, MONGODB_TEST_URI: 'mongodb+srv://cluster.example/pathpilot', MONGODB_TEST_ALLOW_REMOTE: '1' });
  assert.ok(result.errors.some((e) => e.includes('database name must visibly include')));
});

test('refuses production mode', () => {
  const result = inspectBlueprintEnvironment({ ...valid, NODE_ENV: 'production' });
  assert.ok(result.errors.some((e) => e.includes('NODE_ENV=production')));
});
