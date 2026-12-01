import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareBlueprintIntegrationRun } from '../scripts/blueprintIntegrationRunner.js';

const local = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/pathpilot_app',
  MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017/pathpilot_integration_test',
};

test('prepares the focused MongoDB Blueprint suites for a safe local test target', () => {
  const result = prepareBlueprintIntegrationRun(local, true);
  assert.equal(result.ok, true);
  assert.equal(result.suites.length, 3);
  assert.ok(result.suites.every((suite) => suite.includes('blueprint')));
});

test('blocks a missing test URI', () => {
  const result = prepareBlueprintIntegrationRun({ ...local, MONGODB_TEST_URI: '' }, true);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /MONGODB_TEST_URI is required/);
});

test('blocks missing Mongoose before attempting a connection', () => {
  const result = prepareBlueprintIntegrationRun(local, false);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /Mongoose is not installed/);
});

test('blocks a test URI that targets the application database', () => {
  const result = prepareBlueprintIntegrationRun({
    ...local,
    MONGODB_TEST_URI: local.MONGODB_URI,
  }, true);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /same host and database/);
});

test('blocks remote test clusters unless explicitly allowed', () => {
  const result = prepareBlueprintIntegrationRun({
    ...local,
    MONGODB_TEST_URI: 'mongodb+srv://user:pass@example.mongodb.net/pathpilot_integration_test',
  }, true);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /Remote MONGODB_TEST_URI is blocked/);
});

test('blocks production mode even with a safe local test URI', () => {
  const result = prepareBlueprintIntegrationRun({ ...local, NODE_ENV: 'production' }, true);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /NODE_ENV=production/);
});

test('requires an explicit disposable database name', () => {
  const result = prepareBlueprintIntegrationRun({
    ...local,
    MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017',
  }, true);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /explicit disposable database name/);
});


test('MongoDB connection probe opens and closes an isolated connection without writes', async () => {
  const events = [];
  const fakeMongoose = {
    createConnection(uri, options) {
      events.push(['connect', uri, options.serverSelectionTimeoutMS]);
      return {
        async asPromise() { events.push(['ready']); },
        async close() { events.push(['close']); },
      };
    },
  };
  const { probeBlueprintMongoConnection } = await import('../scripts/blueprintIntegrationRunner.js');
  const result = await probeBlueprintMongoConnection(fakeMongoose, local.MONGODB_TEST_URI, 1200);
  assert.deepEqual(result, { connected: true });
  assert.deepEqual(events, [
    ['connect', local.MONGODB_TEST_URI, 1200], ['ready'], ['close'],
  ]);
});

test('MongoDB connection probe closes its connection after a failed server selection', async () => {
  let closed = false;
  const fakeMongoose = {
    createConnection() {
      return {
        async asPromise() { throw Object.assign(new Error('unreachable'), { code: 'ECONNREFUSED' }); },
        async close() { closed = true; },
      };
    },
  };
  const { probeBlueprintMongoConnection } = await import('../scripts/blueprintIntegrationRunner.js');
  await assert.rejects(probeBlueprintMongoConnection(fakeMongoose, local.MONGODB_TEST_URI), /unreachable/);
  assert.equal(closed, true);
});

test('MongoDB connection probe rejects missing URI before opening a connection', async () => {
  let opened = false;
  const fakeMongoose = { createConnection() { opened = true; throw new Error('must not open'); } };
  const { probeBlueprintMongoConnection } = await import('../scripts/blueprintIntegrationRunner.js');
  await assert.rejects(probeBlueprintMongoConnection(fakeMongoose, ''), /MONGODB_TEST_URI is required/);
  assert.equal(opened, false);
});


test('MongoDB connection probe reports a close failure after a successful connection', async () => {
  const fakeMongoose = {
    createConnection() {
      return {
        async asPromise() {},
        async close() { throw new Error('socket close failed'); },
      };
    },
  };
  const { probeBlueprintMongoConnection } = await import('../scripts/blueprintIntegrationRunner.js');
  await assert.rejects(
    probeBlueprintMongoConnection(fakeMongoose, local.MONGODB_TEST_URI),
    /probe connection could not be closed/,
  );
});

test('MongoDB connection probe preserves both connection and close failures', async () => {
  const fakeMongoose = {
    createConnection() {
      return {
        async asPromise() { throw new Error('server selection failed'); },
        async close() { throw new Error('socket close failed'); },
      };
    },
  };
  const { probeBlueprintMongoConnection } = await import('../scripts/blueprintIntegrationRunner.js');
  await assert.rejects(
    probeBlueprintMongoConnection(fakeMongoose, local.MONGODB_TEST_URI),
    (error) => error instanceof AggregateError
      && error.errors.length === 2
      && /server selection failed/.test(error.errors[0].message)
      && /socket close failed/.test(error.errors[1].message),
  );
});
