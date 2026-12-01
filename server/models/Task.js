import mongoose from 'mongoose';
import { TASK_CATEGORIES, TASK_STATUS } from './taskConstants.js';
export { TASK_CATEGORIES, TASK_STATUS } from './taskConstants.js';

// One row per task of a saved blueprint (written by the Timeline agent's validated plan).
const taskSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    blueprintId: { type: mongoose.Schema.Types.ObjectId, ref: 'Blueprint', required: true },
    blueprintVersion: { type: Number, required: true, min: 1 },
    taskKey: { type: String, required: true, trim: true, maxlength: 20 },   // "T01", "T02"… unique within a blueprint
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, default: '', maxlength: 1000 },
    phase: { type: String, default: '', trim: true, maxlength: 80 },
    category: { type: String, enum: TASK_CATEGORIES, required: true },
    week: { type: Number, required: true, min: 1, max: 52 },
    assigneeMemberId: { type: String, required: true, trim: true, maxlength: 10 }, // "owner", "m1"…
    assigneeName: { type: String, required: true, trim: true, maxlength: 100 },    // resolved from real profile/team data
    estimatedHours: { type: Number, required: true, min: 0.5, max: 80 },
    dependsOn: [{ type: String, trim: true, maxlength: 20 }],                      // taskKeys within the same blueprint
    deliverable: { type: String, default: '', maxlength: 300 },
    // Progress, updated by the student later (Milestone 3 check-ins build on this).
    status: { type: String, enum: TASK_STATUS, default: 'not_started' },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

taskSchema.index({ blueprintId: 1, taskKey: 1 }, { unique: true });
taskSchema.index({ studentId: 1, projectId: 1, week: 1 });

export default mongoose.model('Task', taskSchema);
