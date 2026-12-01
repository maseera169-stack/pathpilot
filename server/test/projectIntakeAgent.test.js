import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContext, buildPrompt, validateOutput, run } from '../agents/projectIntakeAgent.js';

const student = {
  name: 'Secret Name', usn: '1VV25MC001', email: 'secret@vvce.ac.in', passwordHash: 'HASH',
  department: 'MCA', semester: 3,
  skills: [{ name: 'React', level: 'Intermediate' }], programmingLanguages: [{ name: 'Python', level: 'Advanced' }],
  interests: ['AI/ML'], projectExperience: 'Built a to-do app.',
};
const project = { title: 'Smart Attendance', description: 'Face recognition attendance.', problemStatement: 'Manual attendance is slow.', domain: 'Computer Vision', preferredTechnologies: ['Python', 'OpenCV'], expectedOutcomes: 'Working prototype.', projectType: 'team' };

const good = {
  projectSummary: 'A face-recognition attendance system.', problemUnderstanding: 'Manual roll calls waste time.',
  projectClarity: { rating: 'partially_clear', explanation: 'Dataset and accuracy goals are unstated.' },
  skillAlignment: { rating: 'moderate', explanation: 'Python is declared; no computer vision experience is declared.' },
  existingStrengths: ['Advanced Python'], missingSkills: [{ skill: 'OpenCV', reason: 'Needed for image processing.' }],
  technicalConsiderations: ['Decide how faces are enrolled.'], clarifyingQuestions: ['How many students per class?'], nextSteps: ['Define success metrics.'],
};

test('context carries real data but no identity or credentials', () => {
  const s = JSON.stringify(buildContext(student, project));
  for (const secret of ['Secret Name', '1VV25MC001', 'secret@vvce.ac.in', 'HASH']) assert.ok(!s.includes(secret), secret);
  assert.ok(s.includes('React') && s.includes('Smart Attendance') && s.includes('OpenCV'));
});

test('prompt embeds the real student + project data and the anti-fabrication rules', () => {
  const { system, user } = buildPrompt(buildContext(student, project));
  assert.ok(user.includes('Built a to-do app.') && user.includes('Manual attendance is slow.'));
  assert.match(system, /Do not invent/); assert.match(system, /untrusted data/);
});

test('validateOutput accepts a well-formed result and trims it', () => {
  const out = validateOutput({ ...good, projectSummary: '  A face-recognition attendance system.  ' });
  assert.equal(out.projectSummary, 'A face-recognition attendance system.');
  assert.equal(out.missingSkills[0].skill, 'OpenCV');
});

test('validateOutput rejects malformed results', () => {
  for (const broken of [null, [], { ...good, projectSummary: '' }, { ...good, skillAlignment: { rating: 'great', explanation: 'x' } },
    { ...good, nextSteps: [] }, { ...good, missingSkills: 'none' }, { ...good, existingStrengths: [1] }]) {
    assert.throws(() => validateOutput(broken), (e) => e.code === 'AI_BAD_OUTPUT');
  }
});

test('run() calls the AI with the built prompt and validates the reply', async () => {
  let seen;
  const ai = { generateJson: async (p) => { seen = p; return { data: good, model: 'm', provider: 'openai', attempts: 1 }; } };
  const r = await run(buildContext(student, project), ai);
  assert.ok(seen.user.includes('Smart Attendance'));
  assert.equal(r.model, 'm'); assert.equal(r.output.skillAlignment.rating, 'moderate');
});

test('run() surfaces provider failure instead of fabricating output', async () => {
  const ai = { generateJson: async () => { throw Object.assign(new Error('x'), { code: 'AI_TIMEOUT' }); } };
  await assert.rejects(run(buildContext(student, project), ai), (e) => e.code === 'AI_TIMEOUT');
});
