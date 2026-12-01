import { inspectBlueprintEnvironment } from './blueprintEnvironment.js';

// Node 20.6+ can load .env without requiring application dependencies.
try { process.loadEnvFile(); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

const result = inspectBlueprintEnvironment(process.env);
console.log('PathPilot Blueprint live-verification preflight');
console.log(`AI provider: ${result.provider}`);
for (const warning of result.warnings) console.warn(`WARNING: ${warning}`);
for (const error of result.errors) console.error(`BLOCKED: ${error}`);
if (result.ok) {
  console.log('Preflight passed. This checks configuration only; it does not connect to MongoDB or call the AI provider.');
} else {
  console.error(`Preflight failed with ${result.errors.length} issue(s). No database or AI calls were made.`);
  process.exitCode = 1;
}
