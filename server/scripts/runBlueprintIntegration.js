import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { prepareBlueprintIntegrationRun, probeBlueprintMongoConnection } from './blueprintIntegrationRunner.js';

try { process.loadEnvFile(); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

const require = createRequire(import.meta.url);
let hasMongoose = true;
try { require.resolve('mongoose'); }
catch { hasMongoose = false; }

const plan = prepareBlueprintIntegrationRun(process.env, hasMongoose);
console.log('PathPilot MongoDB-backed Blueprint integration runner');
for (const error of plan.errors) console.error(`BLOCKED: ${error}`);
if (!plan.ok) {
  console.error('No database connection or destructive operation was attempted.');
  process.exitCode = 1;
} else {
  let mongoose;
  try { mongoose = (await import('mongoose')).default; }
  catch {
    console.error('BLOCKED: Mongoose could not be loaded. Run npm ci from server/.');
    process.exitCode = 1;
  }
  if (mongoose) {
    try {
      await probeBlueprintMongoConnection(mongoose, process.env.MONGODB_TEST_URI);
      console.log('Safety checks passed and MongoDB is reachable. Running the focused Blueprint suites.');
    } catch (error) {
      console.error(`BLOCKED: MongoDB test connection failed (${error.code || error.name || 'connection error'}). Check that the test server is running and the test URI is correct.`);
      process.exitCode = 1;
    }
  }
  if (mongoose && process.exitCode !== 1) {
    const result = spawnSync(process.execPath, [
      '--test', '--test-concurrency=1', ...plan.suites,
    ], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'test' },
      stdio: 'inherit',
    });
    if (result.error) {
      console.error(`Unable to start integration tests: ${result.error.message}`);
      process.exitCode = 1;
    } else {
      process.exitCode = result.status ?? 1;
    }
  }
}
