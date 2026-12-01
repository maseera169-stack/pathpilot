import mongoose from 'mongoose';

const levelEnum = ['Beginner', 'Intermediate', 'Advanced'];
const leveled = { _id: false, name: { type: String, required: true, trim: true, maxlength: 50 }, level: { type: String, enum: levelEnum, required: true } };

const studentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    usn: { type: String, required: true, unique: true, uppercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    // Fixed for every student; faculty live in their own collection and cannot be created through registration.
    role: { type: String, enum: ['student'], default: 'student', immutable: true },
    department: { type: String, required: true, trim: true, maxlength: 100 },
    semester: { type: Number, required: true, min: 1, max: 12 },
    // Student-declared (self-reported) skill assessment — not verified or scored.
    skills: [new mongoose.Schema(leveled, { _id: false })],
    programmingLanguages: [new mongoose.Schema(leveled, { _id: false })],
    interests: [{ type: String, trim: true, maxlength: 50 }],
    projectExperience: { type: String, default: '', maxlength: 2000 },
    assessmentSavedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('Student', studentSchema);
