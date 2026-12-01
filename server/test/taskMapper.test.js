// Pure unit tests: no Mongoose, database, AI provider or network required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mapTimelineToTasks } from '../services/taskMapper.js';

const context = {
  studentId: 'student-1', projectId: 'project-1', blueprintId: 'blueprint-1', blueprintVersion: 2,
  // In production this is buildTeam(student, project).names; names are never inferred from AI output.
  memberNames: { owner: 'Student Owner', m1: 'Team Member One' },
};
const timeline = () => ({ weeks: [
  { week: 1, tasks: [
    { taskKey: 'T01', title: 'Design database schema', description: 'Prepare the initial data model.', phase: 'Planning', category: 'design', assigneeMemberId: 'owner', estimatedHours: 5, dependsOn: [], deliverable: 'Schema document', relatedFeatureIds: ['M1'] },
    { taskKey: 'T02', title: 'Implement database models', description: 'Create and validate the required models.', phase: 'Build', category: 'development', assigneeMemberId: 'm1', estimatedHours: 6, dependsOn: ['T01'], deliverable: 'Working models', relatedFeatureIds: ['M1'] },
  ] },
] });

test('maps validated timeline tasks to Task-compatible fields and resolves real names', () => {
  const result = mapTimelineToTasks(timeline(), context);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    studentId: 'student-1', projectId: 'project-1', blueprintId: 'blueprint-1', blueprintVersion: 2,
    taskKey: 'T01', title: 'Design database schema', description: 'Prepare the initial data model.', phase: 'Planning',
    category: 'design', week: 1, assigneeMemberId: 'owner', assigneeName: 'Student Owner', estimatedHours: 5,
    dependsOn: [], deliverable: 'Schema document',
  });
  assert.equal(result[1].assigneeName, 'Team Member One');
  assert.deepEqual(result[1].dependsOn, ['T01']);
});

test('does not copy relatedFeatureIds because Task schema has no such field', () => {
  const [mapped] = mapTimelineToTasks(timeline(), context);
  assert.equal('relatedFeatureIds' in mapped, false);
});

test('preserves an explicit task week and rejects mismatch with containing week', () => {
  const input = timeline(); input.weeks[0].tasks[0].week = 1;
  assert.equal(mapTimelineToTasks(input, context)[0].week, 1);
  input.weeks[0].tasks[0].week = 2;
  assert.throws(() => mapTimelineToTasks(input, context), /does not match its containing week/);
});

test('rejects missing timeline and required persistence identifiers', () => {
  assert.throws(() => mapTimelineToTasks(null, context), /timeline.weeks/);
  for (const field of ['studentId', 'projectId', 'blueprintId']) {
    const bad = { ...context, [field]: '' };
    assert.throws(() => mapTimelineToTasks(timeline(), bad), new RegExp(`${field} is required`));
  }
  assert.throws(() => mapTimelineToTasks(timeline(), { ...context, blueprintVersion: 0 }), /positive integer/);
});

test('rejects unresolved or blank assignee names', () => {
  assert.throws(() => mapTimelineToTasks(timeline(), { ...context, memberNames: { owner: 'Student Owner' } }), /no resolvable member name: m1/);
  assert.throws(() => mapTimelineToTasks(timeline(), { ...context, memberNames: { owner: '   ', m1: 'Team Member One' } }), /no resolvable member name: owner/);
});

test('rejects duplicate task keys', () => {
  const input = timeline(); input.weeks[0].tasks[1].taskKey = 'T01';
  assert.throws(() => mapTimelineToTasks(input, context), /duplicate taskKey: T01/);
});

test('rejects invalid task hours, week, title and dependency shape', () => {
  for (const [change, pattern] of [
    [t => { t.estimatedHours = '5'; }, /estimatedHours/],
    [t => { t.estimatedHours = 81; }, /estimatedHours/],
    [t => { t.week = 0; }, /week must be/],
    [t => { t.title = ''; }, /title must be/],
    [t => { t.dependsOn = 'T01'; }, /dependsOn must be/],
  ]) {
    const input = timeline(); change(input.weeks[0].tasks[0]);
    assert.throws(() => mapTimelineToTasks(input, context), pattern);
  }
});

test('empty timeline week list maps to an empty task list', () => {
  assert.deepEqual(mapTimelineToTasks({ weeks: [] }, context), []);
});
