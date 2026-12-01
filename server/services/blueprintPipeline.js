// Four-agent Blueprint pipeline. This service coordinates the existing validated agents,
// then persists the complete Blueprint and its Timeline-derived Tasks.
import * as feasibilityAgent from '../agents/feasibilityAgent.js';
import * as scopeAgent from '../agents/scopeAgent.js';
import * as techStackAgent from '../agents/techStackAgent.js';
import * as timelineAgent from '../agents/timelineAgent.js';
import { buildTeam } from '../utils/planning.js';
import { persistBlueprintAgentResults } from './blueprintPersistence.js';
import { mapTimelineToTasks } from './taskMapper.js';
import { persistBlueprintTasks } from './taskPersistence.js';
import { AiError } from './aiService.js';
import { AgentInputError } from './agentRunner.js';

const safeStepError = (error) => error instanceof AiError
  ? { code: error.code, message: error.message }
  : error instanceof AgentInputError
    ? { code: error.code, message: 'The project information is not complete enough to run this step. Please check the project details.' }
    : { code: 'INTERNAL', message: 'This step failed unexpectedly. Please try again.' };

const DEFAULT_AGENTS = { feasibility: feasibilityAgent, scope: scopeAgent, techStack: techStackAgent, timeline: timelineAgent };
const ORDER = ['feasibility', 'scope', 'techStack', 'timeline'];
const DEFAULT_LEASE_MS = 5 * 60 * 1000;
const DEFAULT_HEARTBEAT_MS = 30 * 1000;

export class BlueprintLeaseLostError extends Error {
  constructor(message = 'Blueprint processing lease is no longer owned by this worker.') {
    super(message);
    this.name = 'BlueprintLeaseLostError';
    this.code = 'BLUEPRINT_LEASE_LOST';
  }
}

export class BlueprintHeartbeatError extends Error {
  constructor(cause) {
    super('Blueprint heartbeat could not be persisted.', { cause });
    this.name = 'BlueprintHeartbeatError';
    this.code = 'BLUEPRINT_HEARTBEAT_FAILED';
  }
}

/**
 * Renew a processing lease with compare-and-set semantics. A stale worker must
 * never revive a Blueprint that recovery (or another worker) has already closed.
 */
export async function withBlueprintHeartbeat(
  blueprint,
  work,
  { intervalMs = DEFAULT_HEARTBEAT_MS, leaseMs = DEFAULT_LEASE_MS, BlueprintModel = blueprint?.constructor } = {},
) {
  let stopped = false;
  let heartbeatError = null;
  const abortController = new AbortController();
  let pendingHeartbeat = Promise.resolve();
  const beat = async (force = false) => {
    if ((stopped && !force) || heartbeatError) return;
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseMs);
    try {
      if (typeof BlueprintModel?.updateOne === 'function') {
        const result = await BlueprintModel.updateOne(
          { _id: blueprint._id, status: 'processing', leaseExpiresAt: { $gt: now } },
          { $set: { heartbeatAt: now, leaseExpiresAt } },
        );
        const matched = result?.matchedCount ?? result?.n ?? 0;
        if (matched !== 1) throw new BlueprintLeaseLostError();
      } else {
        // Lightweight in-memory test doubles do not expose a model. Production
        // Mongoose documents always use the atomic update branch above.
        blueprint.heartbeatAt = now;
        blueprint.leaseExpiresAt = leaseExpiresAt;
        await blueprint.save();
      }
      blueprint.heartbeatAt = now;
      blueprint.leaseExpiresAt = leaseExpiresAt;
    } catch (error) {
      heartbeatError = error instanceof BlueprintLeaseLostError ? error : new BlueprintHeartbeatError(error);
      if (!abortController.signal.aborted) abortController.abort(heartbeatError);
    }
  };
  let timer;
  const schedule = () => {
    if (stopped || heartbeatError) return;
    timer = setTimeout(async () => {
      pendingHeartbeat = beat();
      await pendingHeartbeat;
      schedule();
    }, intervalMs);
    timer.unref?.();
  };
  schedule();

  let result;
  let workError;
  try {
    result = await work({ signal: abortController.signal });
  } catch (error) {
    workError = error;
  } finally {
    stopped = true;
    clearTimeout(timer);
    await pendingHeartbeat;
    // Close the race where recovery expires the lease just before an agent
    // returns (before the next scheduled heartbeat would otherwise run).
    if (!heartbeatError) await beat(true);
  }
  // A lease failure takes precedence over an agent error: the worker no longer
  // owns the record and must not write its stale in-memory state back to MongoDB.
  if (heartbeatError) throw heartbeatError;
  if (workError) throw workError;
  return result;
}

function markSkipped(blueprint, afterIndex, reason) {
  for (const key of ORDER.slice(afterIndex)) {
    const step = blueprint.steps.find((item) => item.agent === key);
    if (step && step.status === 'pending') {
      Object.assign(step, { status: 'skipped', errorCode: 'UPSTREAM_NOT_READY', errorMessage: reason, completedAt: new Date() });
    }
  }
}

/**
 * Persist intermediate lifecycle changes only while this worker still owns a
 * live processing lease. A heartbeat can succeed and recovery can still win
 * the race before a later document.save(); compare-and-set every progress write.
 */
async function saveOwnedProgress(blueprint, BlueprintModel) {
  if (typeof BlueprintModel?.updateOne !== 'function') {
    await blueprint.save();
    return blueprint;
  }
  const now = new Date();
  const steps = (blueprint.steps ?? []).map((step) => step.toObject?.() ?? { ...step });
  const result = await BlueprintModel.updateOne(
    { _id: blueprint._id, status: 'processing', leaseExpiresAt: { $gt: now } },
    {
      $set: {
        steps,
        outputs: blueprint.outputs,
        provider: blueprint.provider,
        model: blueprint.model,
        status: blueprint.status,
        failedStep: blueprint.failedStep ?? null,
        errorCode: blueprint.errorCode ?? null,
        errorMessage: blueprint.errorMessage ?? null,
        heartbeatAt: blueprint.heartbeatAt,
        leaseExpiresAt: blueprint.leaseExpiresAt ?? null,
        completedAt: blueprint.completedAt ?? null,
      },
    },
    { runValidators: true },
  );
  const matched = result?.matchedCount ?? result?.n ?? 0;
  if (matched !== 1) throw new BlueprintLeaseLostError();
  return blueprint;
}

/**
 * Run the four agents in dependency order against the Blueprint's immutable input snapshot.
 * `blueprint` must be a newly created, hydrated Blueprint document owned by the caller.
 * Dependencies can be injected for deterministic tests; production defaults use real models/helpers.
 */
export async function executeFourAgentBlueprint({
  blueprint,
  student,
  project,
  ai,
  agents = DEFAULT_AGENTS,
  TaskModel,
  teamBuilder = buildTeam,
  taskMapper = mapTimelineToTasks,
  taskPersister = persistBlueprintTasks,
  blueprintPersister = persistBlueprintAgentResults,
  BlueprintModel = blueprint?.constructor,
  heartbeatOptions = {},
} = {}) {
  if (!blueprint || typeof blueprint.save !== 'function' || typeof blueprint.set !== 'function') {
    throw new TypeError('a hydrated Blueprint document is required');
  }
  if (!student?._id || !project?._id || String(blueprint.studentId) !== String(student._id) || String(blueprint.projectId) !== String(project._id)) {
    throw new TypeError('student, project and Blueprint ownership must match');
  }
  if (!TaskModel) throw new TypeError('TaskModel is required');
  for (const key of ORDER) {
    if (!agents[key] || typeof agents[key].run !== 'function') throw new TypeError(`agent ${key} must provide run()`);
    if (!blueprint.steps?.some((step) => step.agent === key)) throw new TypeError(`Blueprint is missing the ${key} step`);
  }

  const results = {};
  const snapshot = structuredClone(blueprint.inputSnapshot);
  blueprint.status = 'processing';
  blueprint.startedAt = new Date();
  blueprint.heartbeatAt = blueprint.startedAt;
  blueprint.leaseExpiresAt = new Date(blueprint.startedAt.getTime() + DEFAULT_LEASE_MS);
  blueprint.failedStep = null;
  await blueprint.save();

  const inputs = {
    feasibility: () => snapshot,
    scope: () => agents.scope.inputFromSnapshot(snapshot, results.feasibility.output),
    techStack: () => agents.techStack.inputFromSnapshot(snapshot, results.feasibility.output, results.scope.output),
    timeline: () => agents.timeline.inputFromSnapshot(snapshot, results.feasibility.output, results.scope.output, results.techStack.output),
  };

  for (let index = 0; index < ORDER.length; index += 1) {
    const key = ORDER[index];
    const step = blueprint.steps.find((item) => item.agent === key);
    step.status = 'processing';
    step.startedAt = new Date();
    step.errorCode = undefined;
    step.errorMessage = undefined;
    await saveOwnedProgress(blueprint, BlueprintModel);

    try {
      const result = await withBlueprintHeartbeat(blueprint, ({ signal }) => agents[key].run(inputs[key](), { ai, signal }), { BlueprintModel, ...heartbeatOptions });
      if (!result || result.agent !== key || !result.output || typeof result.output !== 'object') {
        throw new TypeError(`${key} returned an invalid result envelope`);
      }
      results[key] = result;
      blueprint.set(`outputs.${key}`, structuredClone(result.output));
      Object.assign(step, {
        status: 'completed',
        attempts: Number.isInteger(result.attempts) ? result.attempts : 0,
        invalidOutputs: Number.isInteger(result.invalidOutputs) ? result.invalidOutputs : 0,
        completedAt: new Date(),
      });
      if (result.provider) blueprint.provider = result.provider;
      if (result.model) blueprint.model = result.model;
      if (result.gated === true) {
        const message = 'More project information is needed before the remaining planning steps can run.';
        markSkipped(blueprint, index + 1, message);
        blueprint.status = 'needs_input';
        blueprint.leaseExpiresAt = null;
        blueprint.failedStep = null;
        blueprint.errorCode = 'NEEDS_INPUT';
        blueprint.errorMessage = message;
        await saveOwnedProgress(blueprint, BlueprintModel);
        return { blueprint, results, tasks: [], taskPersistence: null, needsInput: true };
      }
      await saveOwnedProgress(blueprint, BlueprintModel);
    } catch (error) {
      if (error?.code === 'BLUEPRINT_LEASE_LOST' || error?.code === 'BLUEPRINT_HEARTBEAT_FAILED') throw error;
      const safe = safeStepError(error);
      Object.assign(step, {
        status: 'failed',
        errorCode: safe.code,
        errorMessage: safe.message,
        attempts: error.attempts ?? step.attempts ?? 0,
        invalidOutputs: error.invalidOutputs ?? step.invalidOutputs ?? 0,
        completedAt: new Date(),
      });
      markSkipped(blueprint, index + 1, 'This step was not run because an earlier planning step failed.');
      blueprint.status = 'failed';
      blueprint.leaseExpiresAt = null;
      blueprint.failedStep = key;
      blueprint.errorCode = safe.code;
      blueprint.errorMessage = safe.message;
      await saveOwnedProgress(blueprint, BlueprintModel);
      return { blueprint, results, tasks: [], taskPersistence: null, needsInput: false };
    }
  }

  let tasks = [];
  let taskPersistence = null;
  try {
    // Resolve assignee display names from real student/team records, never model-generated text.
    const team = teamBuilder(student, project);
    tasks = taskMapper(results.timeline.output, {
      studentId: student._id,
      projectId: project._id,
      blueprintId: blueprint._id,
      blueprintVersion: blueprint.version,
      memberNames: team.names,
    });

    // Task writes can involve many sequential database operations. Keep the
    // processing lease alive during that work, and retain the result outside the
    // heartbeat wrapper so newly-created rows can be compensated if ownership is lost.
    await withBlueprintHeartbeat(blueprint, async ({ signal }) => {
      taskPersistence = await taskPersister({ TaskModel, tasks, blueprintId: blueprint._id, signal });
      return taskPersistence;
    }, { BlueprintModel, ...heartbeatOptions });

    // Clear the lease before the single final Blueprint save. This keeps the
    // completed state and released lease in the same atomic document write.
    blueprint.leaseExpiresAt = null;
    await blueprintPersister(blueprint, results, { BlueprintModel });
  } catch (error) {
    if (taskPersistence?.createdTaskKeys?.length > 0 && typeof TaskModel.deleteMany === 'function') {
      try {
        await TaskModel.deleteMany({ blueprintId: blueprint._id, taskKey: { $in: taskPersistence.createdTaskKeys } });
      } catch (cleanupError) {
        error = new AggregateError([error, cleanupError], 'Blueprint persistence failed and newly-created Tasks could not be cleaned up');
      }
    }

    // A worker that no longer owns the lease must not save a failure state over
    // recovery's terminal state. The compensating Task cleanup above is safe
    // because it targets only rows created by this invocation.
    if (error?.code === 'BLUEPRINT_LEASE_LOST' || error?.code === 'BLUEPRINT_HEARTBEAT_FAILED') throw error;

    const step = blueprint.steps.find((item) => item.agent === 'timeline');
    Object.assign(step, {
      status: 'failed',
      errorCode: 'PERSISTENCE_FAILED',
      errorMessage: 'The planning results could not be saved completely. Please try again.',
      completedAt: new Date(),
    });
    blueprint.status = 'failed';
    blueprint.leaseExpiresAt = null;
    blueprint.failedStep = 'timeline';
    blueprint.errorCode = 'PERSISTENCE_FAILED';
    blueprint.errorMessage = step.errorMessage;
    await saveOwnedProgress(blueprint, BlueprintModel);
    return { blueprint, results, tasks: [], taskPersistence: null, needsInput: false, persistenceError: error };
  }

  return { blueprint, results, tasks, taskPersistence, needsInput: false };
}

export default executeFourAgentBlueprint;
