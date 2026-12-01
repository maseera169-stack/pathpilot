// Classify MongoDB duplicate-key errors for Blueprint creation without hiding active-run conflicts.
export function classifyBlueprintDuplicate(error) {
  if (error?.code !== 11000) return null;
  const keys = error.keyPattern;
  if (keys && keys.projectId === 1 && !Object.hasOwn(keys, 'version')) return 'active-run';
  if (keys && keys.projectId === 1 && keys.version === 1) return 'version';
  const message = String(error.message ?? '');
  if (message.includes('one_active_blueprint_per_project')) return 'active-run';
  if (message.includes('unique_blueprint_project_version')) return 'version';
  // Compatibility with older driver errors that omit keyPattern: caller may retry a
  // bounded version collision, but must not classify a known active-run conflict as one.
  if (!keys) return 'unknown-duplicate';
  return null;
}
