// Pure mapping from completed agent-run envelopes to the Blueprint.outputs shape.
// This module deliberately has no Mongoose/database dependency.

export const BLUEPRINT_OUTPUT_KEYS = Object.freeze(['feasibility', 'scope', 'techStack', 'timeline']);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Map the four agentRunner results into the existing Blueprint.outputs structure.
 * Each argument is the complete result returned by agent.run(), not just its output.
 * Gated or incomplete results are rejected so a partial pipeline cannot look complete.
 */
export function mapAgentResultsToBlueprintOutputs(results) {
  if (!isRecord(results)) throw new TypeError('agent results must be an object');

  const outputs = {};
  for (const key of BLUEPRINT_OUTPUT_KEYS) {
    const result = results[key];
    if (!isRecord(result)) throw new TypeError(`${key} agent result is required`);
    if (result.agent !== key) throw new TypeError(`${key} agent result has an unexpected agent identifier`);
    if (result.gated === true) throw new TypeError(`${key} agent result is gated and cannot be persisted as a completed output`);
    if (!isRecord(result.output)) throw new TypeError(`${key} agent output must be an object`);
    outputs[key] = structuredClone(result.output);
  }

  if (!['feasible', 'feasible_with_changes'].includes(outputs.feasibility.verdict)) {
    throw new TypeError('feasibility output must have a planning-eligible verdict');
  }
  if (outputs.scope.scopeStatus !== 'defined') {
    throw new TypeError('scope output must have scopeStatus "defined"');
  }
  if (outputs.techStack.stackStatus !== 'recommended') {
    throw new TypeError('techStack output must have stackStatus "recommended"');
  }
  if (!Array.isArray(outputs.scope.mvpFeatures) || outputs.scope.mvpFeatures.length === 0) {
    throw new TypeError('scope output must contain at least one MVP feature');
  }
  if (!Array.isArray(outputs.timeline.weeks) || outputs.timeline.weeks.length === 0) {
    throw new TypeError('timeline output must contain at least one planned week');
  }

  // These keys exactly match the existing Blueprint.outputs schema. No model changes required.
  return outputs;
}

export default mapAgentResultsToBlueprintOutputs;
