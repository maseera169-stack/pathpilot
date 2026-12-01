import { mapAgentResultsToBlueprintOutputs } from './blueprintMapper.js';

const BLUEPRINT_AGENTS = ['feasibility', 'scope', 'techStack', 'timeline'];

function leaseLostError() {
  const error = new Error('Blueprint processing lease is no longer owned by this worker.');
  error.code = 'BLUEPRINT_LEASE_LOST';
  return error;
}

/**
 * Persist the four validated agent outputs on an existing Blueprint document.
 * In production, completion uses a compare-and-set update against the active,
 * unexpired lease. This prevents a slow final write from overwriting recovery.
 * The document-save fallback is retained for isolated unit-test doubles only.
 */
export async function persistBlueprintAgentResults(blueprint, agentResults, { BlueprintModel, now = new Date() } = {}) {
  if (!blueprint || typeof blueprint.save !== 'function' || typeof blueprint.set !== 'function') {
    throw new TypeError('a hydrated Blueprint document is required');
  }

  // Validate and clone every result before mutating the document.
  const outputs = mapAgentResultsToBlueprintOutputs(agentResults);
  const steps = Array.isArray(blueprint.steps) ? blueprint.steps : [];
  for (const agent of BLUEPRINT_AGENTS) {
    if (!steps.some((step) => step.agent === agent)) {
      throw new TypeError(`Blueprint is missing the ${agent} step`);
    }
  }

  const completedAt = new Date(now);
  const completedSteps = steps.map((step) => {
    const plain = step.toObject?.() ?? { ...step };
    if (!BLUEPRINT_AGENTS.includes(plain.agent)) return plain;
    const result = agentResults[plain.agent];
    return {
      ...plain,
      status: 'completed',
      attempts: Number.isInteger(result.attempts) && result.attempts >= 0 ? result.attempts : 0,
      invalidOutputs: Number.isInteger(result.invalidOutputs) && result.invalidOutputs >= 0 ? result.invalidOutputs : 0,
      completedAt,
      errorCode: undefined,
      errorMessage: undefined,
    };
  });

  const completedFields = {
    outputs,
    steps: completedSteps,
    status: 'completed',
    failedStep: null,
    errorCode: null,
    errorMessage: null,
    completedAt,
    leaseExpiresAt: null,
  };

  if (BlueprintModel && typeof BlueprintModel.updateOne === 'function') {
    // The lease must still be live at the moment the final write is accepted.
    // Recovery and this update race through MongoDB's atomic document match.
    const result = await BlueprintModel.updateOne(
      { _id: blueprint._id, status: 'processing', leaseExpiresAt: { $gt: now } },
      { $set: completedFields },
      { runValidators: true },
    );
    const matched = result?.matchedCount ?? result?.n ?? 0;
    if (matched !== 1) throw leaseLostError();
  } else {
    // Test-double compatibility. Production pipeline always injects its Model.
    blueprint.set('outputs', outputs);
    blueprint.steps = completedSteps;
    blueprint.status = 'completed';
    blueprint.failedStep = null;
    blueprint.errorCode = undefined;
    blueprint.errorMessage = undefined;
    blueprint.completedAt = completedAt;
    blueprint.leaseExpiresAt = null;
    await blueprint.save();
    return blueprint;
  }

  // Reflect the successfully persisted values in the hydrated document returned by the API.
  blueprint.set('outputs', outputs);
  blueprint.steps = completedSteps;
  blueprint.status = 'completed';
  blueprint.failedStep = null;
  blueprint.errorCode = undefined;
  blueprint.errorMessage = undefined;
  blueprint.completedAt = completedAt;
  blueprint.leaseExpiresAt = null;
  return blueprint;
}

export default persistBlueprintAgentResults;
