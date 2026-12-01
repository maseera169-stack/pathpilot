import { assertSafeTestMongoUri } from './blueprintEnvironment.js';

/** Build a safe plan for the focused MongoDB-backed Blueprint integration suites. */
export function prepareBlueprintIntegrationRun(env = process.env, hasMongoose = true) {
  const errors = [];
  if (env.NODE_ENV === 'production') errors.push('Refusing to run integration tests while NODE_ENV=production.');
  const testUri = String(env.MONGODB_TEST_URI ?? '').trim();
  if (!testUri) errors.push('MONGODB_TEST_URI is required.');
  if (!hasMongoose) errors.push('Mongoose is not installed. Run npm ci from server/ before retrying.');

  if (testUri) {
    try {
      const safety = assertSafeTestMongoUri(
        testUri,
        String(env.MONGODB_URI ?? '').trim() || undefined,
        env.MONGODB_TEST_ALLOW_REMOTE === '1',
      );
      if (!safety.database) errors.push('MONGODB_TEST_URI must include an explicit disposable database name.');
    } catch (error) {
      errors.push(error.message);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    suites: [
      'test/integration/blueprintMongoPersistence.test.js',
      'test/integration/blueprintPipeline.test.js',
      'test/integration/blueprintRecovery.test.js',
    ],
  };
}

/** Verify that the configured test MongoDB is reachable without writing or dropping data. */
export async function probeBlueprintMongoConnection(mongoose, uri, timeoutMS = 5000) {
  if (!mongoose || typeof mongoose.createConnection !== 'function') {
    throw new Error('Mongoose connection API is unavailable.');
  }
  if (!String(uri ?? '').trim()) throw new Error('MONGODB_TEST_URI is required.');

  const connection = mongoose.createConnection(uri, { serverSelectionTimeoutMS: timeoutMS });
  let result;
  let connectionError;
  try {
    await connection.asPromise();
    result = { connected: true };
  } catch (error) {
    connectionError = error;
  }

  // Closing this isolated connection never drops or modifies the test database.
  // A close failure must not be swallowed: otherwise the CLI could report a clean
  // preflight while leaving a live socket/connection behind.
  try {
    await connection.close();
  } catch (closeError) {
    if (connectionError) {
      throw new AggregateError(
        [connectionError, closeError],
        'MongoDB test connection failed and its probe connection could not be closed.',
      );
    }
    throw new Error('MongoDB test connection succeeded but the probe connection could not be closed.', {
      cause: closeError,
    });
  }

  if (connectionError) throw connectionError;
  return result;
}
