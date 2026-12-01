import mongoose from 'mongoose';

export const EXECUTION_STATUS = ['pending', 'processing', 'completed', 'failed'];

const executionSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    projectTitle: { type: String, required: true },
    agentName: { type: String, required: true },
    version: { type: Number, required: true }, // 1, 2, 3… per project
    executionStatus: { type: String, enum: EXECUTION_STATUS, default: 'pending' },
    // Exactly what the agent was given (no name, USN, email or credentials), so history stays reproducible.
    inputSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    output: { type: mongoose.Schema.Types.Mixed, default: null },
    provider: String,
    model: String,
    attempts: { type: Number, default: 0 },
    errorCode: String,
    errorMessage: String, // safe, user-facing text only — never raw provider responses
    startedAt: Date,
    completedAt: Date,
  },
  { timestamps: true }
);

// A query-only active check is not enough: simultaneous requests can both pass it.
// This partial unique index makes MongoDB enforce one pending/processing run per project.
executionSchema.index(
  { projectId: 1 },
  {
    unique: true,
    name: 'one_active_agent_execution_per_project',
    partialFilterExpression: { executionStatus: { $in: ['pending', 'processing'] } },
  },
);
executionSchema.index({ studentId: 1, projectId: 1, createdAt: -1 });
executionSchema.index({ studentId: 1, createdAt: -1 });

export default mongoose.model('AgentExecution', executionSchema);
