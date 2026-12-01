import mongoose from 'mongoose';
import Student from '../models/Student.js';
import Project from '../models/Project.js';
import SkillAssessment from '../models/SkillAssessment.js';
import AgentExecution from '../models/AgentExecution.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = (v, max = 100) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pageOf = (q) => {
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || 20, 1), 50);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
};

// Basic overview only — advanced monitoring and project-health indicators arrive in Milestone 4.
export async function overview(_req, res) {
  const allSkills = { $concatArrays: [{ $ifNull: ['$skills', []] }, { $ifNull: ['$programmingLanguages', []] }] };
  const [students, projects, submitted, assessments, analyses, byDept, topSkills, recentStudents, recentProjects] = await Promise.all([
    Student.countDocuments(),
    Project.countDocuments(),
    Project.countDocuments({ status: 'submitted' }),
    SkillAssessment.countDocuments(),
    AgentExecution.countDocuments({ executionStatus: 'completed' }),
    Student.aggregate([{ $group: { _id: '$department', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 8 }]),
    Student.aggregate([
      { $project: { all: allSkills } }, { $unwind: '$all' },
      { $group: { _id: { $toLower: '$all.name' }, name: { $first: '$all.name' }, count: { $sum: 1 } } },
      { $sort: { count: -1, name: 1 } }, { $limit: 8 },
    ]),
    Student.find().sort({ createdAt: -1 }).limit(5).select('name usn department semester createdAt').lean(),
    Project.find({ status: 'submitted' }).sort({ submittedAt: -1 }).limit(5).populate('studentId', 'name usn').select('title domain submittedAt analysisStatus studentId').lean(),
  ]);
  res.json({
    totals: { students, projects, submittedProjects: submitted, draftProjects: projects - submitted, assessments, completedAnalyses: analyses },
    departments: byDept.map((d) => ({ department: d._id, count: d.count })),
    topSkills: topSkills.map((s) => ({ name: s.name, students: s.count })),
    recentStudents: recentStudents.map((s) => ({ id: s._id, name: s.name, usn: s.usn, department: s.department, semester: s.semester, createdAt: s.createdAt })),
    recentProjects: recentProjects.map((p) => ({ id: p._id, title: p.title, domain: p.domain, submittedAt: p.submittedAt, analysisStatus: p.analysisStatus, student: p.studentId ? { id: p.studentId._id, name: p.studentId.name, usn: p.studentId.usn } : null })),
  });
}

export async function listStudents(req, res) {
  const filter = {};
  const q = text(req.query.q);
  if (q) filter.$or = ['name', 'email', 'usn'].map((f) => ({ [f]: { $regex: esc(q), $options: 'i' } }));
  const dept = text(req.query.department);
  if (dept) filter.department = { $regex: `^${esc(dept)}$`, $options: 'i' };
  const sem = parseInt(req.query.semester, 10);
  if (Number.isInteger(sem)) filter.semester = sem;

  const { limit, page, skip } = pageOf(req.query);
  const [items, total, departments] = await Promise.all([
    Student.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Student.countDocuments(filter),
    Student.distinct('department'),
  ]);
  const ids = items.map((s) => s._id);
  const counts = await Project.aggregate([{ $match: { studentId: { $in: ids }, status: 'submitted' } }, { $group: { _id: '$studentId', n: { $sum: 1 } } }]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({
    students: items.map((s) => ({
      id: s._id, name: s.name, usn: s.usn, email: s.email, department: s.department, semester: s.semester, createdAt: s.createdAt,
      skillCount: (s.skills?.length || 0) + (s.programmingLanguages?.length || 0), submittedProjects: byId.get(String(s._id)) || 0,
    })),
    departments: departments.sort(),
    pagination: { page, limit, total, pages: Math.max(Math.ceil(total / limit), 1) },
  });
}

export async function getStudent(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Student not found.' });
  const s = await Student.findById(req.params.id).lean();
  if (!s) return res.status(404).json({ message: 'Student not found.' });
  // Drafts are the student's private working space; faculty see submitted projects only.
  const [projects, assessments] = await Promise.all([
    Project.find({ studentId: s._id, status: 'submitted' }).sort({ submittedAt: -1 }).lean(),
    SkillAssessment.find({ studentId: s._id }).sort({ createdAt: -1 }).limit(50).select('skill percent level declaredLevel correct total createdAt').lean(),
  ]);
  res.json({
    student: {
      id: s._id, name: s.name, usn: s.usn, email: s.email, department: s.department, semester: s.semester, createdAt: s.createdAt,
      skills: s.skills, programmingLanguages: s.programmingLanguages, interests: s.interests,
    },
    projects: projects.map((p) => ({ id: p._id, title: p.title, description: p.description, problemStatement: p.problemStatement, domain: p.domain, preferredTechnologies: p.preferredTechnologies, projectType: p.projectType, analysisStatus: p.analysisStatus, submittedAt: p.submittedAt })),
    assessments: assessments.map((a) => ({ id: a._id, skill: a.skill, percent: a.percent, level: a.level, declaredLevel: a.declaredLevel, correct: a.correct, total: a.total, createdAt: a.createdAt })),
  });
}

export async function listProjects(req, res) {
  const filter = { status: 'submitted' };
  const q = text(req.query.q);
  if (q) filter.title = { $regex: esc(q), $options: 'i' };
  const { limit, page, skip } = pageOf(req.query);
  const [items, total] = await Promise.all([
    Project.find(filter).sort({ submittedAt: -1 }).skip(skip).limit(limit).populate('studentId', 'name usn department').lean(),
    Project.countDocuments(filter),
  ]);
  res.json({
    projects: items.map((p) => ({
      id: p._id, title: p.title, domain: p.domain, projectType: p.projectType, preferredTechnologies: p.preferredTechnologies,
      analysisStatus: p.analysisStatus, submittedAt: p.submittedAt,
      student: p.studentId ? { id: p.studentId._id, name: p.studentId.name, usn: p.studentId.usn, department: p.studentId.department } : null,
    })),
    pagination: { page, limit, total, pages: Math.max(Math.ceil(total / limit), 1) },
  });
}
