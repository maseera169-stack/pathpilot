import dns from 'node:dns/promises';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function classifyInstallFailure(logText = '') {
  const text = String(logText);
  if (/EAI_AGAIN|ENOTFOUND|EAI_FAIL|ECONNREFUSED|ETIMEDOUT/i.test(text)) {
    return 'REGISTRY_NETWORK_UNAVAILABLE';
  }
  if (/Exit handler never called/i.test(text)) return 'NPM_INTERNAL_EXIT_ERROR';
  if (/ERESOLVE/i.test(text)) return 'DEPENDENCY_RESOLUTION_CONFLICT';
  if (/EINTEGRITY/i.test(text)) return 'PACKAGE_INTEGRITY_ERROR';
  if (/ENOENT/i.test(text)) return 'MISSING_FILE_OR_DIRECTORY';
  return 'UNKNOWN_INSTALL_FAILURE';
}

export async function checkRegistryDns(hostname = 'registry.npmjs.org', lookup = dns.lookup) {
  try {
    const result = await lookup(hostname);
    return { ok: true, hostname, addressFamily: result.family };
  } catch (error) {
    return { ok: false, hostname, code: error?.code ?? 'DNS_LOOKUP_FAILED' };
  }
}

export async function inspectInstallArtifacts(serverRoot, { lookup = dns.lookup } = {}) {
  const packageJson = JSON.parse(await readFile(path.join(serverRoot, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(serverRoot, 'package-lock.json'), 'utf8'));
  let nodeModulesPresent = false;
  try {
    await access(path.join(serverRoot, 'node_modules'));
    nodeModulesPresent = true;
  } catch {}
  const packageCount = Object.keys(lock.packages ?? {}).filter((key) => key.startsWith('node_modules/')).length;
  const registry = await checkRegistryDns('registry.npmjs.org', lookup);
  return {
    packageName: packageJson.name ?? 'unknown',
    lockfileVersion: lock.lockfileVersion ?? null,
    lockedPackageCount: packageCount,
    nodeModulesPresent,
    registry,
    installCommand: 'npm ci',
  };
}

const here = path.dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(here, '..');
  const report = await inspectInstallArtifacts(root);
  console.log('PathPilot dependency installation diagnostics');
  console.log(`Package: ${report.packageName}`);
  console.log(`Lockfile version: ${report.lockfileVersion}`);
  console.log(`Locked transitive packages: ${report.lockedPackageCount}`);
  console.log(`node_modules directory: ${report.nodeModulesPresent ? 'present (may be incomplete)' : 'absent'}`);
  console.log(`npm registry DNS: ${report.registry.ok ? 'reachable' : `unavailable (${report.registry.code})`}`);
  if (!report.registry.ok) {
    console.error('Registry DNS is unavailable. Restore network/DNS access, then run npm ci. Do not delete or regenerate package-lock.json.');
    process.exitCode = 1;
  } else {
    console.log('Registry DNS resolved. Run npm ci, then npm run verify:deps.');
  }
}
