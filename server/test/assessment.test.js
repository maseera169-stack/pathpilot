import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../data/assessmentBank.js';
import { levelFor, scoreAttempt, publicQuestions, buildRecommendations, findSkill } from '../services/assessmentService.js';

const allCorrect = (skill) => Object.fromEntries(BANK[skill].questions.map((q) => [q.id, q.a]));

test('every bank question is well-formed with varied answer positions', () => {
  for (const [skill, { questions }] of Object.entries(BANK)) {
    assert.equal(questions.length, 8, skill);
    const ids = new Set();
    for (const q of questions) {
      assert.ok(!ids.has(q.id), `duplicate id ${q.id}`); ids.add(q.id);
      assert.equal(q.options.length, 4); assert.equal(new Set(q.options).size, 4);
      assert.ok(Number.isInteger(q.a) && q.a >= 0 && q.a < 4);
    }
    assert.ok(new Set(questions.map((q) => q.a)).size >= 3, `${skill}: answers are too predictable`);
  }
});

test('public questions never reveal the answer', () => {
  for (const skill of Object.keys(BANK)) for (const q of publicQuestions(skill)) {
    assert.deepEqual(Object.keys(q).sort(), ['id', 'options', 'text', 'topic']);
  }
});

test('rubric thresholds', () => {
  assert.equal(levelFor(0), 'Beginner'); assert.equal(levelFor(39), 'Beginner');
  assert.equal(levelFor(40), 'Intermediate'); assert.equal(levelFor(74), 'Intermediate');
  assert.equal(levelFor(75), 'Advanced'); assert.equal(levelFor(100), 'Advanced');
});

test('scoring: perfect, all wrong, and partial attempts', () => {
  const perfect = scoreAttempt('Python', allCorrect('Python'));
  assert.equal(perfect.percent, 100); assert.equal(perfect.level, 'Advanced');
  const wrong = scoreAttempt('Python', Object.fromEntries(BANK.Python.questions.map((q) => [q.id, (q.a + 1) % 4])));
  assert.equal(wrong.percent, 0); assert.equal(wrong.level, 'Beginner');
  const half = allCorrect('SQL'); for (const q of BANK.SQL.questions.slice(0, 4)) half[q.id] = (q.a + 1) % 4;
  const r = scoreAttempt('SQL', half);
  assert.equal(r.correct, 4); assert.equal(r.percent, 50); assert.equal(r.level, 'Intermediate');
});

test('scoring rejects incomplete, out-of-range and malformed answers', () => {
  const a = allCorrect('Java');
  assert.ok(scoreAttempt('Java', { ...a, jv1: undefined }).error);
  delete a.jv2; assert.ok(scoreAttempt('Java', a).error);
  assert.ok(scoreAttempt('Java', { ...allCorrect('Java'), jv1: 9 }).error);
  assert.ok(scoreAttempt('Java', { ...allCorrect('Java'), jv1: '1' }).error);
  assert.ok(scoreAttempt('Java', null).error); assert.ok(scoreAttempt('Java', []).error);
});

test('recommendations name the missed topics; skill lookup is case-insensitive', () => {
  const r = scoreAttempt('React', Object.fromEntries(BANK.React.questions.map((q) => [q.id, (q.a + 1) % 4])));
  const recs = buildRecommendations('React', r.level, r.responses);
  assert.ok(recs.some((x) => x.startsWith('Revisit')));
  assert.equal(findSkill('  react '), 'React'); assert.equal(findSkill('cobol'), undefined);
});
