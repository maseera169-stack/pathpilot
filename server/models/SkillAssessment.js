import mongoose from 'mongoose';

const responseSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    topic: String,
    text: String,
    options: [String],
    selected: { type: Number, required: true },
    correctIndex: { type: Number, required: true },
    isCorrect: { type: Boolean, required: true },
  },
  { _id: false }
);

// One scored attempt. Assessed results are stored separately from the self-declared skills on Student.
const assessmentSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    skill: { type: String, required: true },
    bankVersion: { type: Number, required: true },
    responses: [responseSchema],
    correct: { type: Number, required: true },
    total: { type: Number, required: true },
    percent: { type: Number, required: true, min: 0, max: 100 },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], required: true },
    declaredLevel: { type: String, default: null }, // what the student had self-declared at the time, for comparison
    recommendations: [String],
  },
  { timestamps: true }
);

assessmentSchema.index({ studentId: 1, createdAt: -1 });
assessmentSchema.index({ studentId: 1, skill: 1, createdAt: -1 });

export default mongoose.model('SkillAssessment', assessmentSchema);
