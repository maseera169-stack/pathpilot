import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProject, cleanPlanning, MAX_TEAMMATES } from '../utils/projectValidation.js';
import { buildTeam, planningGaps } from '../utils/planning.js';

const base = {
  title: 'Smart Attendance', description: 'A system that records attendance using face recognition for classrooms.',
  problemStatement: 'Manual attendance wastes class time.', domain: 'Computer Vision',
  preferredTechnologies: ['Python'], expectedOutcomes: 'A working prototype with measured accuracy.', projectType: 'team',
};
const mate = (over = {}) => ({ name: 'Ravi K', hoursPerWeek: 8, skills: [{ name: 'React', level: 'Intermediate' }], ...over });

// ---------- backward compatibility ----------
test('a project body WITHOUT any planning fields is still valid and adds no planning keys (old clients keep working)', () => {
  const r = cleanProject(base, { submit: true });
  assert.ok(r.value);
  for (const k of ['totalWeeks', 'ownerHoursPerWeek', 'teamMembers']) assert.equal(k in r.value, false, k);
});
test('an old-style update cannot wipe existing planning data (absent keys are left out of the update)', () => {
  const r = cleanProject({ ...base, projectType: 'team' });
  assert.equal(Object.keys(r.value).some((k) => ['totalWeeks', 'ownerHoursPerWeek', 'teamMembers'].includes(k)), false);
});
test('switching to Individual without a team list clears old teammates; omitting projectType does not', () => {
  assert.deepEqual(cleanProject({ ...base, projectType: 'individual' }).value.teamMembers, []);
  assert.equal('teamMembers' in cleanProject({ title: 'Valid title' }).value, false);
});

// ---------- planning fields on project create/update ----------
test('valid planning fields are accepted, normalised and numeric strings from the form are converted', () => {
  const r = cleanProject({ ...base, totalWeeks: '12', ownerHoursPerWeek: 10, teamMembers: [mate({ name: '  Ravi   K ', hoursPerWeek: '6' })] }, { submit: true });
  assert.equal(r.value.totalWeeks, 12);
  assert.equal(r.value.ownerHoursPerWeek, 10);
  assert.deepEqual(r.value.teamMembers, [{ name: 'Ravi K', hoursPerWeek: 6, skills: [{ name: 'React', level: 'Intermediate' }] }]);
});
test('null or empty string clears a value', () => {
  const r = cleanPlanning({ totalWeeks: '', ownerHoursPerWeek: null });
  assert.equal(r.value.totalWeeks, null); assert.equal(r.value.ownerHoursPerWeek, null);
});
test('out-of-range, fractional, non-numeric and object values are rejected', () => {
  for (const bad of [0, 53, -3, 12.5, 'abc', '1e2', {}, [], { $gt: 0 }, true]) {
    assert.ok(cleanPlanning({ totalWeeks: bad }).errors?.totalWeeks, `totalWeeks ${JSON.stringify(bad)}`);
  }
  for (const bad of [0, 61, 2.5, 'x', { $ne: 1 }]) {
    assert.ok(cleanPlanning({ ownerHoursPerWeek: bad }).errors?.ownerHoursPerWeek, `hours ${JSON.stringify(bad)}`);
  }
});
test('teammate rules: needs name, hours 1-60, valid skill levels, unique names, max count, correct types', () => {
  const t = (list, projectType = 'team') => cleanPlanning({ teamMembers: list }, { projectType });
  assert.ok(t('Ravi').errors.teamMembers);
  assert.ok(t(['Ravi']).errors.teamMembers);
  assert.ok(t([mate({ name: '' })]).errors.teamMembers);
  assert.ok(t([mate({ name: 'x'.repeat(61) })]).errors.teamMembers);
  assert.ok(t([mate({ hoursPerWeek: 0 })]).errors.teamMembers);
  assert.ok(t([mate({ hoursPerWeek: undefined })]).errors.teamMembers);
  assert.ok(t([mate({ skills: [{ name: 'Go', level: '' }] })]).errors.teamMembers);
  assert.ok(t([mate({ skills: 'React' })]).errors.teamMembers);
  assert.ok(t([mate(), mate({ name: 'ravi k' })]).errors.teamMembers);
  assert.ok(t(Array.from({ length: MAX_TEAMMATES + 1 }, (_, i) => mate({ name: `P${i}` }))).errors.teamMembers);
  assert.ok(t(Array.from({ length: MAX_TEAMMATES }, (_, i) => mate({ name: `P${i}` }))).value);
  assert.deepEqual(t([mate({ skills: [] })]).value.teamMembers[0].skills, []); // a teammate with no declared skills is allowed
});
test('an Individual project cannot carry teammates (no silent dropping)', () => {
  assert.ok(cleanProject({ ...base, projectType: 'individual', teamMembers: [mate()] }).errors.teamMembers);
  assert.ok(cleanProject({ ...base, projectType: 'team', teamMembers: [mate()] }).value);
});
test('planning errors do not hide the existing field errors and vice-versa', () => {
  const r = cleanProject({ title: 'ab', totalWeeks: 99 });
  assert.ok(r.errors.title); assert.ok(r.errors.totalWeeks);
});
test('client-supplied ids or status never reach the saved value', () => {
  const r = cleanProject({ ...base, teamMembers: [{ ...mate(), _id: 'x', studentId: 'y' }] });
  assert.deepEqual(Object.keys(r.value.teamMembers[0]).sort(), ['hoursPerWeek', 'name', 'skills']);
});

// ---------- planning editor (require = complete) ----------
test('the planning editor requires weeks and owner hours, and a teammate for team projects', () => {
  const e = cleanPlanning({}, { projectType: 'team', require: true }).errors;
  assert.ok(e.totalWeeks && e.ownerHoursPerWeek && e.teamMembers);
  const ind = cleanPlanning({ totalWeeks: 10, ownerHoursPerWeek: 8 }, { projectType: 'individual', require: true });
  assert.deepEqual(ind.value, { totalWeeks: 10, ownerHoursPerWeek: 8, teamMembers: [] });
});

// ---------- team building from real profile data ----------
const student = {
  name: 'Asha Rao', usn: '1VV25MC001', email: 'asha@vvce.ac.in', department: 'MCA', semester: 3,
  skills: [{ name: 'React', level: 'Intermediate' }, { name: 'SQL', level: 'Beginner' }],
  programmingLanguages: [{ name: 'JavaScript', level: 'Advanced' }, { name: 'react', level: 'Advanced' }],
  interests: ['AI/ML'], projectExperience: 'Built a library app.',
};
const project = { projectType: 'team', totalWeeks: 10, ownerHoursPerWeek: 8, teamMembers: [mate(), mate({ name: 'Sneha P', hoursPerWeek: 5, skills: [] })] };

test('buildTeam: owner comes from the real profile, merged skills keep the higher level', () => {
  const t = buildTeam(student, project);
  const owner = t.members[0];
  assert.equal(owner.memberId, 'owner'); assert.equal(owner.hoursPerWeek, 8);
  assert.deepEqual(owner.skills.map((s) => [s.name.toLowerCase(), s.level]).sort(), [['javascript', 'Advanced'], ['react', 'Advanced'], ['sql', 'Beginner']]);
  assert.deepEqual(owner.interests, ['AI/ML']);
});
test('buildTeam: teammates get ids m1, m2 and capacity is summed from real hours', () => {
  const t = buildTeam(student, project);
  assert.deepEqual(t.members.map((m) => m.memberId), ['owner', 'm1', 'm2']);
  assert.equal(t.weeklyCapacityHours, 8 + 8 + 5);
  assert.equal(t.totalWeeks, 10);
  assert.equal(t.totalCapacityHours, 21 * 10);
});
test('buildTeam: nothing identifying is sent to the AI; names stay in a separate map', () => {
  const t = buildTeam(student, project);
  const sent = JSON.stringify(t.members);
  for (const secret of ['Asha', 'Rao', '1VV25MC001', 'vvce', 'Ravi', 'Sneha']) assert.equal(sent.includes(secret), false, secret);
  assert.deepEqual(t.names, { owner: 'Asha Rao', m1: 'Ravi K', m2: 'Sneha P' });
});
test('buildTeam: an individual project is just the owner', () => {
  const t = buildTeam(student, { projectType: 'individual', totalWeeks: 6, ownerHoursPerWeek: 12, teamMembers: [] });
  assert.equal(t.members.length, 1); assert.equal(t.totalCapacityHours, 72);
  assert.match(t.members[0].role, /sole developer/);
});
test('buildTeam works on a project saved before Milestone 2 (no planning fields) without crashing', () => {
  const t = buildTeam(student, { projectType: 'individual' });
  assert.equal(t.weeklyCapacityHours, 0); assert.equal(t.totalCapacityHours, 0);
});
test('planningGaps lists exactly what is missing', () => {
  assert.deepEqual(planningGaps({ projectType: 'individual' }), ['total weeks', 'your hours per week']);
  assert.deepEqual(planningGaps({ projectType: 'team', totalWeeks: 8, ownerHoursPerWeek: 5, teamMembers: [] }), ['at least one teammate']);
  assert.deepEqual(planningGaps(project), []);
});
