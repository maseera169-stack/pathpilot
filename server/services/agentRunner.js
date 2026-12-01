// Shared runner for all Milestone 2 agents. It reuses the existing aiService (generateJson), which already handles the
// provider, timeouts and transient failures, and adds what it does not do: validating the model's JSON against the
// agent's schema and, when invalid, sending the validation errors back to the model for a corrective retry.
import { AiError, generateJson } from './aiService.js';
import { safeJson } from '../prompts/shared.js';

export class AgentInputError extends Error {
  constructor(agentName, errors) {
    super(`${agentName} was given invalid input: ${errors.join('; ')}`);
    this.name = 'AgentInputError';
    this.code = 'AGENT_INPUT_INVALID';
    this.errors = errors;
  }
}

// How many times an answer that is valid JSON but fails the schema may be sent back for correction (1-3 tries in total).
export function maxInvalidRetries(env = process.env, override) {
  const n = Number(override ?? env.LLM_MAX_INVALID_RETRIES);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 2;
}

function correctionPrompt(base, previous, errors) {
  return {
    system: base.system,
    user: `${base.user}

Your previous answer was REJECTED by automatic validation. Fix every problem listed below and return the COMPLETE corrected JSON object.
<previous_answer>
${safeJson(previous).slice(0, 6000)}
</previous_answer>
<validation_errors>
${errors.map((e) => `- ${e}`).join('\n')}
</validation_errors>`,
  };
}

// agent = { KEY, NAME, buildPrompt(input), validate(raw, input) -> { value, errors }, checkInput?(input) -> errors[] }
function throwIfAborted(signal) {
  if (signal?.aborted) throw (signal.reason instanceof Error ? signal.reason : new Error('Agent execution was cancelled.'));
}

export async function runAgent(agent, input, { ai = { generateJson }, maxInvalid, env = process.env, signal } = {}) {
  const inputErrors = agent.checkInput ? agent.checkInput(input) : [];
  if (inputErrors.length) throw new AgentInputError(agent.NAME, inputErrors);

  const limit = maxInvalidRetries(env, maxInvalid);
  const base = agent.buildPrompt(input);
  let prompt = base;
  let attempts = 0;      // every LLM call, including transient-failure retries inside aiService
  let invalidOutputs = 0;
  let lastErrors = [];

  for (;;) {
    throwIfAborted(signal);
    const res = await ai.generateJson(prompt, { signal }); // provider/transport errors (AiError) propagate unchanged
    throwIfAborted(signal);
    attempts += res.attempts ?? 1;
    const { value, errors } = agent.validate(res.data, input);
    if (!errors.length) return { agent: agent.KEY, output: value, model: res.model, provider: res.provider, attempts, invalidOutputs };

    invalidOutputs += 1;
    lastErrors = errors;
    if (invalidOutputs > limit) break;
    prompt = correctionPrompt(base, res.data, errors);
  }

  const err = new AiError('AI_BAD_OUTPUT', `The ${agent.NAME} could not produce a valid result. Please try again.`, { retryable: false });
  err.validationErrors = lastErrors; // for logs and tests; never shown to students
  err.attempts = attempts;
  err.invalidOutputs = invalidOutputs;
  throw err;
}
