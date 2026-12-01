// Pure Blueprint lifecycle helpers. Kept independent of Mongoose for unit tests and reuse.
import { AiError } from './aiService.js';
import { AgentInputError } from './agentRunner.js';

// Blueprint.status is derived from its steps; completed only when all four agents finish.
export function deriveStatus(steps) {
  if (steps.some((step) => step.status === 'failed')) return 'failed';
  if (steps.length && steps.every((step) => step.status === 'completed')) return 'completed';
  if (steps.some((step) => step.status === 'processing')) return 'processing';
  return 'pending';
}

// Only safe, user-facing text is stored; never persist provider bodies or validator details.
export function safeStepError(err) {
  if (err instanceof AiError) return { code: err.code, message: err.message };
  if (err instanceof AgentInputError) return {
    code: err.code,
    message: 'The project information is not complete enough to run this step. Please check the project details.',
  };
  return { code: 'INTERNAL', message: 'This step failed unexpectedly. Please try again.' };
}
