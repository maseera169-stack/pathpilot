const POLL_DELAYS_MS = [2000, 3000, 5000, 8000, 10000];

export function isBlueprintInProgress(status) {
  return status === 'pending' || status === 'processing';
}

export function blueprintPollDelay(attempt) {
  const index = Math.max(0, Math.floor(Number(attempt) || 0));
  return POLL_DELAYS_MS[Math.min(index, POLL_DELAYS_MS.length - 1)];
}

export function shouldRetryBlueprintRead(error, attempt, maxRetries = 2) {
  if (attempt >= maxRetries) return false;
  const status = Number(error?.status || 0);
  return status === 0 || status === 429 || status >= 500;
}

export function canGenerateBlueprint(project, record, running = false, loading = false) {
  if (!project || project.status !== 'submitted' || running || loading) return false;
  if ((project.planningGaps || []).length > 0) return false;
  return !isBlueprintInProgress(record?.status);
}
