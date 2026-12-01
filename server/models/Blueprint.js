import mongoose from 'mongoose';
import { BLUEPRINT_STATUS, BLUEPRINT_AGENTS, STEP_STATUS } from './blueprintConstants.js';
export { BLUEPRINT_STATUS, BLUEPRINT_AGENTS, STEP_STATUS } from './blueprintConstants.js';

// One step of the pipeline: bookkeeping only. The validated output itself lives in `outputs`.
const stepSchema = new mongoose.Schema(
  {
    agent: { type: String, enum: BLUEPRINT_AGENTS, required: true },
    status: { type: String, enum: STEP_STATUS, default: 'pending' },
    attempts: { type: Number, default: 0 },           // LLM calls made for this step
    invalidOutputs: { type: Number, default: 0 },     // answers rejected by validation (drives the retry limit)
    errorCode: String,
    errorMessage: String,                              // safe, user-facing text only
    startedAt: Date,
    heartbeatAt: Date,
    leaseExpiresAt: Date,
    completedAt: Date,
  },
  { _id: false }
);

const blueprintSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    projectTitle: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },  // 1, 2, 3… per project
    status: { type: String, enum: BLUEPRINT_STATUS, default: 'pending' },
    // Exactly what the agents were given (project, team by member id, capacity). No name, USN, email or credentials.
    inputSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    steps: { type: [stepSchema], default: [] },
    // The four validated agent outputs. null until that agent has completed.
    outputs: {
      feasibility: { type: mongoose.Schema.Types.Mixed, default: null },
      scope: { type: mongoose.Schema.Types.Mixed, default: null },
      techStack: { type: mongoose.Schema.Types.Mixed, default: null },
      timeline: { type: mongoose.Schema.Types.Mixed, default: null },
    },
    provider: String,
    model: String,
    failedStep: { type: String, enum: [...BLUEPRINT_AGENTS, null], default: null },
    errorCode: String,
    errorMessage: String,
    startedAt: Date,
    heartbeatAt: Date,
    leaseExpiresAt: Date,
    completedAt: Date,
  },
  { timestamps: true }
);

blueprintSchema.index({ projectId: 1, version: 1 }, { unique: true, name: 'projectId_1_version_1' }); // versions are unique per project
// At most one active generation may exist for a project. Terminal states (completed, failed, needs_input) allow a later run.
blueprintSchema.index(
  { projectId: 1 },
  {
    unique: true,
    name: 'one_active_blueprint_per_project',
    partialFilterExpression: { status: { $in: ['pending', 'processing'] } },
  },
);
blueprintSchema.index({ studentId: 1, projectId: 1, createdAt: -1 });

export default mongoose.model('Blueprint', blueprintSchema);
