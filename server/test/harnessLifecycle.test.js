import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIntegrationDatabaseName,
  closeIntegrationHarness,
} from './integration/harnessLifecycle.js';

test('creates a database name with a disposable-test prefix and injected deterministic suffix', () => {
  assert.equal(createIntegrationDatabaseName(() => 1234, () => 0.5), 'pathpilot_test_1234_500000');
});

test('closes HTTP server, drops only the named database, then disconnects', async () => {
  const events = [];
  const server = {
    listening: true,
    closeAllConnections() { events.push('close-connections'); },
    close(callback) { events.push('close-server'); this.listening = false; callback(); },
  };
  const mongoose = {
    connection: {
      name: 'pathpilot_test_1_2',
      async dropDatabase() { events.push('drop-database'); },
    },
    async disconnect() { events.push('disconnect'); },
  };
  await closeIntegrationHarness({ server, mongoose, databaseName: 'pathpilot_test_1_2', connected: true });
  assert.deepEqual(events, ['close-connections', 'close-server', 'drop-database', 'disconnect']);
});

test('refuses to drop a database when the connected database name differs', async () => {
  let dropped = false;
  let disconnected = false;
  const mongoose = {
    connection: { name: 'pathpilot_app', async dropDatabase() { dropped = true; } },
    async disconnect() { disconnected = true; },
  };
  await assert.rejects(
    closeIntegrationHarness({ mongoose, databaseName: 'pathpilot_test_expected', connected: true }),
    (error) => error instanceof AggregateError && /Refusing to drop integration database/.test(error.errors[0].message),
  );
  assert.equal(dropped, false);
  assert.equal(disconnected, true);
});

test('reports database cleanup failure but still disconnects', async () => {
  let disconnected = false;
  const mongoose = {
    connection: { name: 'pathpilot_test_3_4', async dropDatabase() { throw new Error('drop denied'); } },
    async disconnect() { disconnected = true; },
  };
  await assert.rejects(
    closeIntegrationHarness({ mongoose, databaseName: 'pathpilot_test_3_4', connected: true }),
    (error) => error instanceof AggregateError && /Failed to drop disposable integration database/.test(error.errors[0].message),
  );
  assert.equal(disconnected, true);
});

test('disconnects even when HTTP server shutdown fails', async () => {
  let disconnected = false;
  const server = {
    listening: true,
    closeAllConnections() {},
    close(callback) { callback(new Error('close failed')); },
  };
  const mongoose = {
    connection: { name: 'pathpilot_test_5_6', async dropDatabase() {} },
    async disconnect() { disconnected = true; },
  };
  await assert.rejects(
    closeIntegrationHarness({ server, mongoose, databaseName: 'pathpilot_test_5_6', connected: true }),
    AggregateError,
  );
  assert.equal(disconnected, true);
});

test('does not drop a database when setup never established a connection', async () => {
  let dropped = false;
  let disconnected = false;
  const mongoose = {
    connection: { name: 'pathpilot_test_7_8', async dropDatabase() { dropped = true; } },
    async disconnect() { disconnected = true; },
  };
  await closeIntegrationHarness({ mongoose, databaseName: 'pathpilot_test_7_8', connected: false });
  assert.equal(dropped, false);
  assert.equal(disconnected, true);
});
