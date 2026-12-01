import mongoose from 'mongoose';
import Project from '../models/Project.js';
import AgentExecution from '../models/AgentExecution.js';
import { AiError, getAiConfig, configProblem } from '../services/aiService.js';
import * as projectIntakeAgent from '../agents/projectIntakeAgent.js';
import { HttpError } from '../utils/HttpError.js';
import { activeAgentExecutionConflict } from '../utils/agentExecutionDuplicateError.js';

const STALE_MS = 5 * 60 * 1000;
const ACTIVE = ['pending', 'processing'];

const safeError = (err) =>
  err instanceof AiError
    ? { code: err.code, message: err.message }
    : { code: 'INTERNAL', message: 'The analysis failed unexpectedly. Please try again.' };

// A server restart mid-run would otherwise leave an execution "processing" forever.
export async function reapStale(studentId) {
  const cutoff = new Date(Date.now() - STALE_MS);
  const stale = await AgentExecution.find({
    studentId,
    $or: [
      { executionStatus: 'pending', createdAt: { $lt: cutoff } },
      { executionStatus: 'processing', startedAt: { $lt: cutoff } },
    ],
  }).select('_id projectId');
  for (const ex of stale) {
    // Reap only the exact stale state. A worker that has already completed or
    // otherwise changed the row must not be overwritten by recovery.
    const result = await AgentExecution.updateOne(
      {
        _id: ex._id,
        $or: [
          { executionStatus: 'pending', createdAt: { $lt: cutoff } },
          { executionStatus: 'processing', startedAt: { $lt: cutoff } },
        ],
      },
      { $set: { executionStatus: 'failed', errorCode: 'AI_INTERRUPTED', errorMessage: 'The analysis was interrupted before it finished. Run it again.', completedAt: new Date() } },
    );
    if (result.modifiedCount === 1) {
      await Project.updateOne({ _id: ex.projectId, studentId }, { $set: { analysisStatus: 'failed' } });
    }
  }
}

// Validates, records a "pending" execution from real MongoDB data, then runs the agent in the background.
export async function startProjectIntake({ student, projectId }) {
  if (!mongoose.isValidObjectId(projectId)) throw new HttpError(404, 'Project not found.', 'NOT_FOUND');
  const project = await Project.findOne({ _id: projectId, studentId: student._id });
  if (!project) throw new HttpError(404, 'Project not found.', 'NOT_FOUND');
  if (project.status !== 'submitted') throw new HttpError(409, 'Submit the project before running an analysis.', 'NOT_SUBMITTED');

  const cfg = getAiConfig();
  const problem = configProblem(cfg);
  if (problem) throw new HttpError(503, problem, 'AI_NOT_CONFIGURED');

  await reapStale(student._id);
  const active = await AgentExecution.findOne({ projectId: project._id, executionStatus: { $in: ACTIVE } });
  if (active) throw new HttpError(409, 'An analysis is already running for this project.', 'ALREADY_RUNNING');

  const version = (await AgentExecution.countDocuments({ projectId: project._id })) + 1;
  let execution;
  try {
    execution = await AgentExecution.create({
      studentId: student._id,
      projectId: project._id,
      projectTitle: project.title,
      agentName: projectIntakeAgent.AGENT_NAME,
      version,
      executionStatus: 'pending',
      inputSnapshot: projectIntakeAgent.buildContext(student, project),
      provider: cfg.provider,
      model: cfg.model,
    });
  } catch (err) {
    // Handles the race where another request creates the active run after our
    // read check but before this insert. Do not mask unrelated duplicate keys.
    const conflict = activeAgentExecutionConflict(err);
    if (conflict) throw conflict;
    throw err;
  }
  await Project.updateOne({ _id: project._id }, { analysisStatus: 'pending' });

  setImmediate(() => executeProjectIntakeExecution(execution._id).catch((e) => console.error('Execution bookkeeping failed:', execution._id.toString(), e.message)));
  return execution;
}

export async function executeProjectIntakeExecution(executionId) {
  // Claim the pending row atomically. A duplicate callback, retrying scheduler,
  // or future multi-worker runner must not let two workers call the AI provider.
  const ex = await AgentExecution.findOneAndUpdate(
    { _id: executionId, executionStatus: 'pending' },
    { $set: { executionStatus: 'processing', startedAt: new Date() } },
    { new: true },
  );
  if (!ex) return null;
  await Project.updateOne({ _id: ex.projectId }, { analysisStatus: 'processing' });

  try {
    const result = await projectIntakeAgent.run(ex.inputSnapshot);
    ex.output = result.output;
    ex.model = result.model;
    ex.provider = result.provider;
    ex.attempts = result.attempts;
    ex.executionStatus = 'completed';
  } catch (err) {
    const { code, message } = safeError(err);
    ex.executionStatus = 'failed';
    ex.errorCode = code;
    ex.errorMessage = message;
    console.error(`Agent execution ${ex._id} failed: ${code}${err.status ? ` (provider status ${err.status})` : ''}`);
  }
  ex.completedAt = new Date();
  // A stale-run reaper may have won while the provider request was in flight.
  // Persist terminal output only while this worker still owns a processing row.
  const saved = await AgentExecution.updateOne(
    { _id: ex._id, executionStatus: 'processing' },
    { $set: {
      output: ex.output,
      model: ex.model,
      provider: ex.provider,
      attempts: ex.attempts,
      executionStatus: ex.executionStatus,
      errorCode: ex.errorCode,
      errorMessage: ex.errorMessage,
      completedAt: ex.completedAt,
    } },
  );
  if (saved.modifiedCount === 1) {
    await Project.updateOne({ _id: ex.projectId }, { $set: { analysisStatus: ex.executionStatus } });
  }
}
