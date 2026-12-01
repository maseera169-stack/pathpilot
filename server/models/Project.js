import mongoose from 'mongoose';

export const PROJECT_STATUS = ['draft', 'submitted'];
export const PROJECT_TYPES = ['individual', 'team'];
// Updated by the agent orchestrator in Phase 4; until then every project stays 'not_started'.
export const ANALYSIS_STATUS = ['not_started', 'pending', 'processing', 'completed', 'failed'];

const levelEnum = ['Beginner', 'Intermediate', 'Advanced'];
// Teammates are plain embedded entries typed in by the project owner. They are NOT student accounts.
const teammateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    hoursPerWeek: { type: Number, required: true, min: 1, max: 60 },
    skills: [new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 50 }, level: { type: String, enum: levelEnum, required: true } }, { _id: false })],
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 120 },
    description: { type: String, default: '', maxlength: 3000 },
    problemStatement: { type: String, default: '', maxlength: 2000 },
    domain: { type: String, default: '', trim: true, maxlength: 50 },
    preferredTechnologies: [{ type: String, trim: true, maxlength: 50 }],
    expectedOutcomes: { type: String, default: '', maxlength: 2000 },
    projectType: { type: String, enum: PROJECT_TYPES, default: 'individual' },
    status: { type: String, enum: PROJECT_STATUS, default: 'draft' },
    analysisStatus: { type: String, enum: ANALYSIS_STATUS, default: 'not_started' },
    submittedAt: { type: Date, default: null },
    // Planning inputs (Milestone 2). All optional so projects created before Milestone 2 stay valid.
    totalWeeks: { type: Number, default: null, min: 1, max: 52 },
    ownerHoursPerWeek: { type: Number, default: null, min: 1, max: 60 }, // the owner's skills come from their profile
    teamMembers: { type: [teammateSchema], default: [] },                // teammates only; the owner is never stored here
  },
  { timestamps: true }
);

projectSchema.index({ studentId: 1, updatedAt: -1 });

export default mongoose.model('Project', projectSchema);
