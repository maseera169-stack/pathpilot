import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareDirectDependencies,
  inspectDirectDependencies,
  verifyDependencyReadiness,
} from '../scripts/dependencyReadiness.js';

const pkg = { dependencies: { express: '^4.0.0', mongoose: '^8.0.0' } };
const lock = { packages: { '': { dependencies: { express: '^4.0.0', mongoose: '^8.0.0' } } } };

test('manifest and lockfile direct dependencies match', () => {
  assert.deepEqual(compareDirectDependencies(pkg, lock), []);
});

test('detects missing, extra, and version-mismatched lock entries', () => {
  const changed = { packages: { '': { dependencies: { express: '^5.0.0', extra: '^1.0.0' } } } };
  assert.deepEqual(compareDirectDependencies(pkg, changed), [
    { name: 'express', packageJson: '^4.0.0', lockfile: '^5.0.0' },
    { name: 'extra', packageJson: null, lockfile: '^1.0.0' },
    { name: 'mongoose', packageJson: '^8.0.0', lockfile: null },
  ]);
});

test('loads each direct dependency and reports success', async () => {
  const loaded = [];
  const report = await inspectDirectDependencies(pkg.dependencies, async (name) => loaded.push(name));
  assert.equal(report.ok, true);
  assert.deepEqual(loaded, ['express', 'mongoose']);
});

test('reports an installed package that cannot actually be imported', async () => {
  const report = await inspectDirectDependencies(pkg.dependencies, async (name) => {
    if (name === 'mongoose') throw Object.assign(new Error('missing'), { code: 'ERR_MODULE_NOT_FOUND' });
  });
  assert.equal(report.ok, false);
  assert.deepEqual(report.results.find((item) => item.name === 'mongoose'), {
    name: 'mongoose', ok: false, code: 'ERR_MODULE_NOT_FOUND',
  });
});

test('readiness requires both a matching lockfile and loadable packages', async () => {
  const report = await verifyDependencyReadiness({
    packageJson: pkg,
    packageLock: lock,
    loadPackage: async (name) => { if (name === 'mongoose') throw new Error('missing'); },
  });
  assert.equal(report.ok, false);
  assert.equal(report.lockMismatches.length, 0);
  assert.equal(report.installed.ok, false);
});
