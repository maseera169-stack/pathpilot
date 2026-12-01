import mongoose from 'mongoose';
import SkillAssessment from '../models/SkillAssessment.js';
import { findSkill, listBankSkills, publicQuestions, scoreAttempt, buildRecommendations, declaredLevel } from '../services/assessmentService.js';

const summary = (a) => ({ id: a._id, skill: a.skill, correct: a.correct, total: a.total, percent: a.percent, level: a.level, declaredLevel: a.declaredLevel, createdAt: a.createdAt });
const detail = (a) => ({ ...summary(a), recommendations: a.recommendations, review: a.responses });

// Every query below is scoped to the signed-in student (req.student, from the verified token).
export async function listSkills(req, res) {
  const mine = await SkillAssessment.find({ studentId: req.student._id }).sort({ createdAt: -1 }).lean();
  const skills = listBankSkills().map((s) => {
    const attempts = mine.filter((a) => a.skill === s.skill);
    return { ...s, attempts: attempts.length, last: attempts[0] ? summary(attempts[0]) : null, declaredLevel: declaredLevel(req.student, s.skill) };
  });
  res.json({ skills });
}

export async function getQuestions(req, res) {
  const skill = findSkill(req.params.skill);
  if (!skill) return res.status(404).json({ message: 'No assessment exists for that skill.' });
  res.json({ skill, questions: publicQuestions(skill) });
}

export async function submit(req, res) {
  const skill = findSkill(req.params.skill);
  if (!skill) return res.status(404).json({ message: 'No assessment exists for that skill.' });
  const result = scoreAttempt(skill, req.body?.answers);
  if (result.error) return res.status(400).json({ message: result.error });

  const doc = await SkillAssessment.create({
    studentId: req.student._id,
    skill,
    bankVersion: result.bankVersion,
    responses: result.responses,
    correct: result.correct,
    total: result.total,
    percent: result.percent,
    level: result.level,
    declaredLevel: declaredLevel(req.student, skill),
    recommendations: buildRecommendations(skill, result.level, result.responses),
  });
  res.status(201).json({ assessment: detail(doc) });
}

export async function history(req, res) {
  const items = await SkillAssessment.find({ studentId: req.student._id }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ assessments: items.map(summary) });
}

export async function getOne(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Assessment not found.' });
  const doc = await SkillAssessment.findOne({ _id: req.params.id, studentId: req.student._id }).lean();
  if (!doc) return res.status(404).json({ message: 'Assessment not found.' });
  res.json({ assessment: detail(doc) });
}
