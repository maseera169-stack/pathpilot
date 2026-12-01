import { HttpError } from './HttpError.js';

// The partial unique index is the final authority when two requests race past
// the preflight active-run query at the same time.
export function isActiveAgentExecutionDuplicate(err) {
  return err?.code === 11000
    && err?.keyPattern?.projectId === 1
    && !err?.keyPattern?.version;
}

export function activeAgentExecutionConflict(err) {
  if (!isActiveAgentExecutionDuplicate(err)) return null;
  return new HttpError(409, 'An analysis is already running for this project.', 'ALREADY_RUNNING');
}
