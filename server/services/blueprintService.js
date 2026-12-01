// Runs individual agents as steps of a Blueprint and stores each validated result in Blueprint.outputs.<agent>.
// This is the minimal glue Phase 2 needs (Scope must receive the stored, validated Feasibility result and save its own
// output). It is NOT the final four-agent orchestrator: the Tech Stack and Timeline steps are added in later phases.
import mongoose from 'mongoose';
import Blueprint, { BLUEPRINT_AGENTS } from '../models/Blueprint.js';
import Project from '../models/Project.js';
import { getAiConfig, configProblem } from './aiService.js';
import { deriveStatus, safeStepError } from './blueprintStatus.js';
export { deriveStatus, safeStepError } from './blueprintStatus.js';
import * as feasibilityAgent from '../agents/feasibilityAgent.js';
import * as scopeAgent from '../agents/scopeAgent.js';
import { buildProjectContext } from '../agents/context.js';
import { HttpError } from '../utils/HttpError.js';
import { classifyBlueprintDuplicate } from '../utils/blueprintDuplicateError.js';

// New Blueprint version for a project. The snapshot is exactly what the agents will be given (no name, USN or email).
export async function createBlueprint({ student, project, cfg = getAiConfig() }) {
  const last = await Blueprint.findOne({ projectId: project._id }).sort({ version: -1 }).select('version');
  let version = (last?.version || 0) + 1;
  for (let tries = 0; ; tries++) {
    try {
      return await Blueprint.create({
        studentId: student._id, projectId: project._id, projectTitle: project.title, version, status: 'pending',
        inputSnapshot: buildProjectContext(student, project),
        steps: BLUEPRINT_AGENTS.map((agent) => ({ agent })),
        provider: cfg.provider || undefined, model: cfg.model || undefined,
        heartbeatAt: new Date(), leaseExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });
    } catch (e) {
      // The partial unique index is the cross-process guard against concurrent generation.
      // Do not mistake it for a version collision and silently create another active run.
      const duplicateKind = classifyBlueprintDuplicate(e);
      if (duplicateKind === 'active-run') {
        throw new HttpError(409, 'A Blueprint is already being generated for this project. Please wait for it to finish.', 'BLUEPRINT_ALREADY_RUNNING');
      }
      if ((duplicateKind === 'version' || duplicateKind === 'unknown-duplicate') && tries < 3) {
        version += 1;
        continue;
      }
      throw e;
    }
  }
}

// Generic step runner. A failure is recorded on the step (safe message) and never produces a fake output.
async function runStep(blueprint, agent, input, { ai } = {}) {
  const step = blueprint.steps.find((s) => s.agent === agent.KEY);
  Object.assign(step, { status: 'processing', startedAt: new Date(), completedAt: undefined, errorCode: undefined, errorMessage: undefined });
  Object.assign(blueprint, { status: 'processing', failedStep: null, errorCode: undefined, errorMessage: undefined });
  await blueprint.save();

  let result = null;
  try {
    result = await agent.run(input, { ai });
    blueprint.set(`outputs.${agent.KEY}`, result.output);
    Object.assign(step, { status: 'completed', attempts: result.attempts, invalidOutputs: result.invalidOutputs });
    if (result.provider) Object.assign(blueprint, { provider: result.provider, model: result.model });
  } catch (err) {
    const { code, message } = safeStepError(err);
    Object.assign(step, { status: 'failed', errorCode: code, errorMessage: message, attempts: err.attempts ?? 0, invalidOutputs: err.invalidOutputs ?? 0 });
    Object.assign(blueprint, { failedStep: agent.KEY, errorCode: code, errorMessage: message });
    console.error(`Blueprint ${blueprint._id} step "${agent.KEY}" failed: ${code}${err.status ? ` (provider status ${err.status})` : ''}`);
  }
  step.completedAt = new Date();
  blueprint.status = deriveStatus(blueprint.steps);
  if (blueprint.status === 'completed') blueprint.completedAt = new Date();
  await blueprint.save();
  return { ok: step.status === 'completed', result };
}

// Step 1: Feasibility, using exactly the input snapshot stored on the Blueprint.
export const runFeasibilityStep = (blueprint, opts) => runStep(blueprint, feasibilityAgent, structuredClone(blueprint.inputSnapshot), opts);

// Step 2: Scope. It receives the VALIDATED feasibility output stored on this same Blueprint, never anything else.
export async function runScopeStep(blueprint, opts) {
  const feasStep = blueprint.steps.find((s) => s.agent === 'feasibility');
  const feasibility = blueprint.outputs?.feasibility;
  if (feasStep?.status !== 'completed' || !feasibility) {
    throw new HttpError(409, 'The feasibility analysis must be completed before the scope can be defined.', 'FEASIBILITY_REQUIRED');
  }
  const input = scopeAgent.inputFromSnapshot(structuredClone(blueprint.inputSnapshot), structuredClone(feasibility));
  return runStep(blueprint, scopeAgent, input, opts);
}

// Development/integration slice: Feasibility then Scope for one of the student's own submitted projects.
// (The final pipeline orchestrator, including Tech Stack and Timeline, is a later phase.)
export async function runFeasibilityAndScope({ student, projectId, ai }) {
  if (!mongoose.isValidObjectId(projectId)) throw new HttpError(404, 'Project not found.', 'NOT_FOUND');
  const project = await Project.findOne({ _id: projectId, studentId: student._id }); // ownership in the query itself
  if (!project) throw new HttpError(404, 'Project not found.', 'NOT_FOUND');
  if (project.status !== 'submitted') throw new HttpError(409, 'Submit the project before running an analysis.', 'NOT_SUBMITTED');
  if (!ai) {
    const problem = configProblem(getAiConfig());
    if (problem) throw new HttpError(503, problem, 'AI_NOT_CONFIGURED');
  }

  const blueprint = await createBlueprint({ student, project });
  const feas = await runFeasibilityStep(blueprint, { ai });
  if (feas.ok) await runScopeStep(blueprint, { ai });
  return blueprint;
}
