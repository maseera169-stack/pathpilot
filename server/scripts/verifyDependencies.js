import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { verifyDependencyReadiness } from './dependencyReadiness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const packageLock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
const report = await verifyDependencyReadiness({ packageJson, packageLock });

console.log('PathPilot server dependency readiness');
if (report.lockMismatches.length) {
  console.error('Package manifest and lockfile do not match:');
  for (const item of report.lockMismatches) {
    console.error(`- ${item.name}: package.json=${item.packageJson ?? 'missing'}, lockfile=${item.lockfile ?? 'missing'}`);
  }
} else {
  console.log('Package manifest and lockfile direct dependencies match.');
}
for (const item of report.installed.results) {
  console.log(`${item.ok ? 'OK' : 'MISSING/UNLOADABLE'} ${item.name}${item.code ? ` (${item.code})` : ''}`);
}
if (!report.ok) {
  console.error('Dependencies are not ready. In server/, run npm ci with registry access or a complete npm cache, then rerun npm run verify:deps.');
  process.exitCode = 1;
} else {
  console.log('All direct server dependencies load successfully.');
}
