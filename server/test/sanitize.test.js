import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLeveled, cleanTags, cleanAcademic, computeCompletion } from '../utils/sanitize.js';

test('cleanLeveled trims, dedupes case-insensitively and keeps levels', () => {
  const r = cleanLeveled([{ name: ' React ', level: 'Advanced' }, { name: 'react', level: 'Beginner' }, { name: 'SQL', level: 'Intermediate' }], 'Skills');
  assert.deepEqual(r.value, [{ name: 'React', level: 'Advanced' }, { name: 'SQL', level: 'Intermediate' }]);
});
test('cleanLeveled rejects bad level, missing name, non-array', () => {
  assert.ok(cleanLeveled([{ name: 'Git', level: 'Expert' }], 'Skills').error);
  assert.ok(cleanLeveled([{ name: '', level: 'Beginner' }], 'Skills').error);
  assert.ok(cleanLeveled('x', 'Skills').error);
});
test('cleanLeveled enforces size limits', () => {
  assert.ok(cleanLeveled(Array.from({ length: 41 }, (_, i) => ({ name: `s${i}`, level: 'Beginner' })), 'Skills').error);
  assert.ok(cleanLeveled([{ name: 'x'.repeat(51), level: 'Beginner' }], 'Skills').error);
});
test('cleanTags dedupes and rejects empties', () => {
  assert.deepEqual(cleanTags(['AI/ML', 'ai/ml', ' Cloud  Computing '], 'Interests').value, ['AI/ML', 'Cloud Computing']);
  assert.ok(cleanTags(['  '], 'Interests').error);
});
test('cleanAcademic validates semester and required fields', () => {
  assert.ok(cleanAcademic({ name: 'A', department: 'MCA', semester: 13 }).errors.semester);
  assert.ok(cleanAcademic({ name: '', department: '', semester: 3 }).errors.name);
  assert.deepEqual(cleanAcademic({ name: ' A B ', department: 'MCA', semester: '3' }).value, { name: 'A B', department: 'MCA', semester: 3 });
});
test('computeCompletion reflects only real fields', () => {
  const base = { name: 'A', department: 'MCA', semester: 3, skills: [], programmingLanguages: [], interests: [], projectExperience: '' };
  assert.equal(computeCompletion(base).percent, 20);
  const full = { ...base, skills: [{}], programmingLanguages: [{}], interests: ['x'], projectExperience: 'did a thing' };
  assert.equal(computeCompletion(full).percent, 100);
});
