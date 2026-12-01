/**
 * Dependency readiness checks for PathPilot's server workspace.
 * This intentionally performs no installation and makes no network requests.
 */
export function compareDirectDependencies(packageJson, packageLock) {
  const declared = packageJson?.dependencies ?? {};
  const locked = packageLock?.packages?.['']?.dependencies ?? {};
  const names = new Set([...Object.keys(declared), ...Object.keys(locked)]);
  const mismatches = [];
  for (const name of [...names].sort()) {
    if (declared[name] !== locked[name]) {
      mismatches.push({
        name,
        packageJson: declared[name] ?? null,
        lockfile: locked[name] ?? null,
      });
    }
  }
  return mismatches;
}

export async function inspectDirectDependencies(dependencies, loadPackage = (name) => import(name)) {
  const results = [];
  for (const name of Object.keys(dependencies ?? {}).sort()) {
    try {
      await loadPackage(name);
      results.push({ name, ok: true });
    } catch (error) {
      results.push({
        name,
        ok: false,
        code: error?.code ?? error?.name ?? 'LOAD_ERROR',
      });
    }
  }
  return {
    ok: results.every((item) => item.ok),
    results,
  };
}

export async function verifyDependencyReadiness({ packageJson, packageLock, loadPackage }) {
  const lockMismatches = compareDirectDependencies(packageJson, packageLock);
  const installed = await inspectDirectDependencies(packageJson?.dependencies, loadPackage);
  return {
    ok: lockMismatches.length === 0 && installed.ok,
    lockMismatches,
    installed,
  };
}
