import mongoose from 'mongoose';

// Faculty are provisioned by an administrator (npm run create-faculty); there is no public sign-up.
// Kept in its own collection so a faculty account can never be mistaken for, or act as, a student.
const facultySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    employeeId: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 30 }, // unique faculty ID
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    department: { type: String, required: true, trim: true, maxlength: 100 },
    role: { type: String, enum: ['faculty'], default: 'faculty', immutable: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model('Faculty', facultySchema);
