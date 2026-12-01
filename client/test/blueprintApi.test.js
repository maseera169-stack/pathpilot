import test from 'node:test';
import assert from 'node:assert/strict';
import { blueprintApi } from '../src/services/api.js';

function mockFetch(t, expected) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ blueprint: { id: 'bp-1' }, tasks: [] }),
    };
  };
  t.after(() => { globalThis.fetch = original; });
  return calls;
}

test('latest Blueprint API uses the project-scoped authenticated read route', async (t) => {
  const calls = mockFetch(t);
  const result = await blueprintApi.latest('project-1');
  assert.equal(calls[0].url, '/api/projects/project-1/blueprints/latest');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.credentials, 'include');
  assert.equal(result.blueprint.id, 'bp-1');
});

test('generate Blueprint API sends POST to the project-scoped run route', async (t) => {
  const calls = mockFetch(t);
  await blueprintApi.run('project-2');
  assert.equal(calls[0].url, '/api/projects/project-2/blueprints/run');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.credentials, 'include');
});

test('specific Blueprint API uses the project and Blueprint identifiers', async (t) => {
  const calls = mockFetch(t);
  await blueprintApi.get('project-3', 'blueprint-9');
  assert.equal(calls[0].url, '/api/projects/project-3/blueprints/blueprint-9');
  assert.equal(calls[0].options.method, 'GET');
});
