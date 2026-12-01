import { BANK, BANK_VERSION } from '../data/assessmentBank.js';

// Scoring rubric (documented in docs/ARCHITECTURE.md): percent = correct / total.
//   < 40%  → Beginner   |   40–74% → Intermediate   |   ≥ 75% → Advanced
export const LEVEL_RULES = [
  { min: 75, level: 'Advanced' },
  { min: 40, level: 'Intermediate' },
  { min: 0, level: 'Beginner' },
];
export const levelFor = (percent) => LEVEL_RULES.find((r) => percent >= r.min).level;

export const findSkill = (name) => Object.keys(BANK).find((k) => k.toLowerCase() === String(name ?? '').trim().toLowerCase());

export const listBankSkills = () =>
  Object.entries(BANK).map(([skill, v]) => ({ skill, description: v.description, questionCount: v.questions.length }));

// Questions as the student sees them — never includes the answer.
export const publicQuestions = (skill) =>
  BANK[skill].questions.map(({ id, topic, text, options }) => ({ id, topic, text, options }));

// answers: { [questionId]: optionIndex }. Every question must be answered.
export function scoreAttempt(skill, answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { error: 'Submit your answers as an object of questionId → option.' };
  const responses = [];
  for (const q of BANK[skill].questions) {
    const sel = Object.hasOwn(answers, q.id) ? answers[q.id] : undefined;
    if (!Number.isInteger(sel) || sel < 0 || sel >= q.options.length) return { error: 'Answer every question before submitting.' };
    responses.push({ questionId: q.id, topic: q.topic, text: q.text, options: q.options, selected: sel, correctIndex: q.a, isCorrect: sel === q.a });
  }
  const total = responses.length;
  const correct = responses.filter((r) => r.isCorrect).length;
  const percent = Math.round((correct / total) * 100);
  return { responses, correct, total, percent, level: levelFor(percent), bankVersion: BANK_VERSION };
}

// Deterministic, rubric-based guidance. This is not AI-generated and not a certification.
export function buildRecommendations(skill, level, responses) {
  const missed = {};
  for (const r of responses) if (!r.isCorrect) missed[r.topic] = (missed[r.topic] || 0) + 1;
  const out = Object.entries(missed)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([topic, n]) => `Revisit ${topic}: you missed ${n} question${n > 1 ? 's' : ''} on it.`);
  if (level === 'Beginner') out.push(`Work through a structured beginner path in ${skill} and complete a few small exercises before relying on it in your project.`);
  else if (level === 'Intermediate') out.push(`Consolidate ${skill} by applying it in a small end-to-end task, then retake this check to track improvement.`);
  else out.push(`Strong result. Consider taking on a ${skill}-heavy part of your project, or explaining it to a teammate to deepen it.`);
  if (!Object.keys(missed).length) out.unshift('No topic gaps found in this short check.');
  return out;
}

// Case-insensitive lookup of what the student self-declared for the same skill.
export function declaredLevel(student, skill) {
  const key = skill.toLowerCase();
  const all = [...(student.skills || []), ...(student.programmingLanguages || [])];
  return all.find((s) => s.name.toLowerCase() === key)?.level ?? null;
}
