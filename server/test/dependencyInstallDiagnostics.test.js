import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  classifyInstallFailure,
  checkRegistryDns,
  inspectInstallArtifacts,
} from '../scripts/dependencyInstallDiagnostics.js';

test('classifies registry DNS and network failures without exposing log content', () => {
  assert.equal(classifyInstallFailure('request failed EAI_AGAIN registry.npmjs.org'), 'REGISTRY_NETWORK_UNAVAILABLE');
  assert.equal(classifyInstallFailure('getaddrinfo ENOTFOUND registry.npmjs.org'), 'REGISTRY_NETWORK_UNAVAILABLE');
});

test('recognizes npm internal exit errors separately from network errors', () => {
  assert.equal(classifyInstallFailure('Exit handler never called!'), 'NPM_INTERNAL_EXIT_ERROR');
});

test('classifies common lockfile and package installation failures', () => {
  assert.equal(classifyInstallFailure('ERESOLVE unable to resolve dependency tree'), 'DEPENDENCY_RESOLUTION_CONFLICT');
  assert.equal(classifyInstallFailure('EINTEGRITY checksum failed'), 'PACKAGE_INTEGRITY_ERROR');
  assert.equal(classifyInstallFailure('ENOENT no such file'), 'MISSING_FILE_OR_DIRECTORY');
  assert.equal(classifyInstallFailure('other failure'), 'UNKNOWN_INSTALL_FAILURE');
});

test('registry DNS probe returns a safe success result', async () => {
  const result = await checkRegistryDns('registry.example.test', async () => ({ address: '192.0.2.1', family: 4 }));
  assert.deepEqual(result, { ok: true, hostname: 'registry.example.test', addressFamily: 4 });
});

test('registry DNS probe reports a safe failure code', async () => {
  const result = await checkRegistryDns('registry.example.test', async () => { throw Object.assign(new Error('private detail'), { code: 'EAI_AGAIN' }); });
  assert.deepEqual(result, { ok: false, hostname: 'registry.example.test', code: 'EAI_AGAIN' });
});

test('install artifact inspection reports lockfile and partial node_modules state', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pathpilot-deps-'));
  try {
    await mkdir(path.join(root, 'node_modules'));
    await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'fixture' }));
    await writeFile(path.join(root, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/a': {}, 'node_modules/b': {} } }));
    const report = await inspectInstallArtifacts(root, { lookup: async () => ({ address: '192.0.2.2', family: 4 }) });
    assert.equal(report.packageName, 'fixture');
    assert.equal(report.lockfileVersion, 3);
    assert.equal(report.lockedPackageCount, 2);
    assert.equal(report.nodeModulesPresent, true);
    assert.equal(report.registry.ok, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
