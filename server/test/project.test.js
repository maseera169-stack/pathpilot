import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProject } from '../utils/projectValidation.js';

const full = {
  title: '  Smart   Attendance ', description: 'A system that records attendance using face recognition for classrooms.',
  problemStatement: 'Manual attendance wastes class time.', domain: 'Computer Vision',
  preferredTechnologies: ['Python', 'python', 'OpenCV'], expectedOutcomes: 'A working prototype with measured accuracy.', projectType: 'team',
};

test('draft needs only a valid title', () => {
  assert.ok(cleanProject({ title: 'ab' }).errors.title);
  assert.ok(cleanProject({ title: 'Valid title' }).value);
});
test('submission requires every field', () => {
  const r = cleanProject({ title: 'Valid title' }, { submit: true });
  for (const k of ['description', 'problemStatement', 'domain', 'preferredTechnologies', 'expectedOutcomes']) assert.ok(r.errors[k], k);
});
test('complete submission is normalised', () => {
  const r = cleanProject(full, { submit: true });
  assert.equal(r.value.title, 'Smart Attendance');
  assert.deepEqual(r.value.preferredTechnologies, ['Python', 'OpenCV']);
  assert.equal(r.value.projectType, 'team');
});
test('rejects bad project type and oversize fields', () => {
  assert.ok(cleanProject({ ...full, projectType: 'solo' }).errors.projectType);
  assert.ok(cleanProject({ ...full, description: 'x'.repeat(3001) }).errors.description);
  assert.ok(cleanProject({ ...full, preferredTechnologies: 'React' }).errors.preferredTechnologies);
});
test('ignores client-supplied status / studentId fields', () => {
  const r = cleanProject({ ...full, status: 'submitted', studentId: 'x', analysisStatus: 'completed' });
  assert.equal(r.value.status, undefined); assert.equal(r.value.studentId, undefined); assert.equal(r.value.analysisStatus, undefined);
});
