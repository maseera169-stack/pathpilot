/**
 * Resource lifecycle helpers for disposable MongoDB integration-test databases.
 * These helpers deliberately fail loudly when cleanup cannot be completed.
 */
export function createIntegrationDatabaseName(now = Date.now, random = Math.random) {
  const timestamp = Math.max(0, Math.floor(Number(now()) || 0));
  const suffix = Math.max(0, Math.floor((Number(random()) || 0) * 1_000_000));
  return `pathpilot_test_${timestamp}_${suffix}`;
}

async function closeHttpServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

/**
 * Close resources in dependency order. A database is dropped only when the
 * connected database name matches the unique name allocated by this harness.
 */
export async function closeIntegrationHarness({ server, mongoose, databaseName, connected = false } = {}) {
  const errors = [];
  try {
    await closeHttpServer(server);
  } catch (error) {
    errors.push(new Error('Failed to close integration HTTP server.', { cause: error }));
  }

  if (connected && mongoose?.connection) {
    const actualName = mongoose.connection.name;
    if (!databaseName || actualName !== databaseName) {
      errors.push(new Error(
        `Refusing to drop integration database: expected "${databaseName || '(missing)'}" but connected to "${actualName || '(unknown)'}".`,
      ));
    } else {
      try {
        await mongoose.connection.dropDatabase();
      } catch (error) {
        errors.push(new Error('Failed to drop disposable integration database.', { cause: error }));
      }
    }
  }

  if (mongoose && typeof mongoose.disconnect === 'function') {
    try {
      await mongoose.disconnect();
    } catch (error) {
      errors.push(new Error('Failed to disconnect integration MongoDB connection.', { cause: error }));
    }
  }

  if (errors.length) {
    throw new AggregateError(errors, 'Integration harness cleanup was incomplete.');
  }
}
