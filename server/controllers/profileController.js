import { cleanAcademic, cleanLeveled, cleanTags, computeCompletion } from '../utils/sanitize.js';

export const serialize = (s) => ({
  id: s._id,
  name: s.name,
  usn: s.usn,
  email: s.email,
  department: s.department,
  semester: s.semester,
  skills: s.skills,
  programmingLanguages: s.programmingLanguages,
  interests: s.interests,
  projectExperience: s.projectExperience,
  assessmentSavedAt: s.assessmentSavedAt,
  updatedAt: s.updatedAt,
  completion: computeCompletion(s),
});

// Every handler works on req.student (set from the verified token) — never on an id from the client.
export const getProfile = (req, res) => res.json({ profile: serialize(req.student) });

export async function updateProfile(req, res) {
  const result = cleanAcademic(req.body || {});
  if (result.errors) return res.status(400).json({ message: 'Please fix the highlighted fields.', errors: result.errors });
  Object.assign(req.student, result.value); // usn and email are intentionally not editable
  await req.student.save();
  res.json({ profile: serialize(req.student) });
}

export async function updateSkills(req, res) {
  const { skills, programmingLanguages, interests, projectExperience } = req.body || {};
  const s = cleanLeveled(skills ?? [], 'Skills');
  const l = cleanLeveled(programmingLanguages ?? [], 'Programming languages');
  const i = cleanTags(interests ?? [], 'Interests');
  const err = s.error || l.error || i.error;
  if (err) return res.status(400).json({ message: err });

  const exp = typeof (projectExperience ?? '') === 'string' ? (projectExperience ?? '').trim() : null;
  if (exp === null || exp.length > 2000) return res.status(400).json({ message: 'Project experience must be text of up to 2000 characters.' });

  req.student.skills = s.value;
  req.student.programmingLanguages = l.value;
  req.student.interests = i.value;
  req.student.projectExperience = exp;
  req.student.assessmentSavedAt = new Date();
  await req.student.save();
  res.json({ profile: serialize(req.student) });
}
