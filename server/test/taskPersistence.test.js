import test from 'node:test';
import assert from 'node:assert/strict';
import { persistBlueprintTasks } from '../services/taskPersistence.js';

const blueprintId = 'blueprint-1';
const tasks = () => [
  { studentId: 's1', projectId: 'p1', blueprintId, blueprintVersion: 1, taskKey: 'T01', title: 'Design', category: 'design', week: 1, assigneeMemberId: 'owner', assigneeName: 'Student', estimatedHours: 2, dependsOn: [], description: '', phase: '', deliverable: '' },
  { studentId: 's1', projectId: 'p1', blueprintId, blueprintVersion: 1, taskKey: 'T02', title: 'Build', category: 'development', week: 1, assigneeMemberId: 'm1', assigneeName: 'Member', estimatedHours: 3, dependsOn: ['T01'], description: '', phase: '', deliverable: '' },
];
function fakeModel({ failAt } = {}) {
  const rows = [];
  let creates = 0;
  return {
    rows,
    async findOne(filter) { return rows.find((row) => String(row.blueprintId) === String(filter.blueprintId) && row.taskKey === filter.taskKey) ?? null; },
    async create(value) {
      creates += 1;
      if (creates === failAt) throw new Error('simulated database failure');
      const docs = Array.isArray(value) ? value : [value];
      for (const doc of docs) rows.push(structuredClone(doc));
      return docs;
    },
    async deleteMany(filter) {
      const keys = new Set(filter.taskKey.$in);
      this.rows.splice(0, this.rows.length, ...this.rows.filter((row) => !(String(row.blueprintId) === String(filter.blueprintId) && keys.has(row.taskKey))));
    },
  };
}

test('persists all mapped tasks and reports created rows', async () => {
  const TaskModel = fakeModel();
  const result = await persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId });
  assert.deepEqual(result, { created: 2, existing: 0, taskKeys: ['T01', 'T02'], createdTaskKeys: ['T01', 'T02'] });
  assert.equal(TaskModel.rows.length, 2);
});

test('is idempotent for already-persisted identical tasks', async () => {
  const TaskModel = fakeModel();
  await persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId });
  const result = await persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId });
  assert.equal(result.created, 0);
  assert.equal(result.existing, 2);
  assert.deepEqual(result.createdTaskKeys, []);
  assert.equal(TaskModel.rows.length, 2);
});

test('rejects conflicting data for an existing task key', async () => {
  const TaskModel = fakeModel();
  await persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId });
  const changed = tasks(); changed[0].title = 'Different title';
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: changed, blueprintId }), /existing task conflicts/);
  assert.equal(TaskModel.rows.length, 2);
});

test('cleans up newly created tasks if a later standalone write fails', async () => {
  const TaskModel = fakeModel({ failAt: 2 });
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId }), /simulated database failure/);
  assert.deepEqual(TaskModel.rows, []);
});

test('rejects duplicate task keys before writing', async () => {
  const TaskModel = fakeModel(); const duplicate = tasks(); duplicate[1].taskKey = 'T01';
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: duplicate, blueprintId }), /duplicate taskKey/);
  assert.equal(TaskModel.rows.length, 0);
});

test('rejects tasks belonging to a different Blueprint', async () => {
  const TaskModel = fakeModel(); const wrong = tasks(); wrong[0].blueprintId = 'another-blueprint';
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: wrong, blueprintId }), /does not match/);
  assert.equal(TaskModel.rows.length, 0);
});

test('rejects a task batch that mixes student, project or Blueprint version ownership', async () => {
  const TaskModel = fakeModel();
  for (const [field, value] of [['studentId', 'another-student'], ['projectId', 'another-project'], ['blueprintVersion', 2]]) {
    const mixed = tasks();
    mixed[1][field] = value;
    await assert.rejects(
      () => persistBlueprintTasks({ TaskModel, tasks: mixed, blueprintId }),
      new RegExp(`${field} does not match the task batch owner`),
    );
  }
  assert.equal(TaskModel.rows.length, 0);
});

test('requires a model, Blueprint ID and task array', async () => {
  await assert.rejects(() => persistBlueprintTasks({ tasks: [], blueprintId }), /TaskModel/);
  const TaskModel = fakeModel();
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: [], blueprintId: '' }), /blueprintId is required/);
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: {}, blueprintId }), /tasks must be an array/);
});

test('passes a supplied session to model queries and writes', async () => {
  const session = { marker: true }; const calls = []; const rows = [];
  const TaskModel = {
    findOne() { return { session(value) { calls.push(['session-query', value]); return Promise.resolve(null); } }; },
    async create(value, options) { calls.push(['create', options.session]); rows.push(...value); },
  };
  await persistBlueprintTasks({ TaskModel, tasks: [tasks()[0]], blueprintId, session });
  assert.deepEqual(calls, [['session-query', session], ['create', session]]);
  assert.equal(rows.length, 1);
});

test('rejects an empty task batch before database access', async () => {
  const TaskModel = fakeModel();
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: [], blueprintId }), /at least one task/);
  assert.equal(TaskModel.rows.length, 0);
});

test('rejects missing dependency references before writing', async () => {
  const TaskModel = fakeModel(); const invalid = tasks(); invalid[1].dependsOn = ['T99'];
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: invalid, blueprintId }), /unknown dependency/);
  assert.equal(TaskModel.rows.length, 0);
});

test('rejects self-dependencies and dependency cycles before writing', async () => {
  const TaskModel = fakeModel(); const self = tasks(); self[0].dependsOn = ['T01'];
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: self, blueprintId }), /cannot depend on itself/);
  const cycle = tasks(); cycle[0].dependsOn = ['T02'];
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: cycle, blueprintId }), /dependency cycle detected/);
  assert.equal(TaskModel.rows.length, 0);
});

test('rejects values outside the existing Task schema limits before writing', async () => {
  const TaskModel = fakeModel(); const invalid = tasks(); invalid[0].estimatedHours = 0;
  await assert.rejects(() => persistBlueprintTasks({ TaskModel, tasks: invalid, blueprintId }), /estimatedHours/);
  assert.equal(TaskModel.rows.length, 0);
});

test('surfaces both write and cleanup failures', async () => {
  const TaskModel = fakeModel({ failAt: 2 });
  TaskModel.deleteMany = async () => { throw new Error('simulated cleanup failure'); };
  await assert.rejects(
    () => persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId }),
    (error) => error instanceof AggregateError && error.errors.length === 2 && /cleanup also failed/.test(error.message),
  );
});

test('stops before database access when the lease signal is already aborted', async () => {
  const TaskModel = fakeModel();
  let reads = 0;
  const originalFindOne = TaskModel.findOne;
  TaskModel.findOne = async (...args) => { reads += 1; return originalFindOne(...args); };
  const controller = new AbortController();
  controller.abort(Object.assign(new Error('lease lost'), { code: 'BLUEPRINT_LEASE_LOST' }));
  await assert.rejects(
    () => persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId, signal: controller.signal }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.equal(reads, 0);
  assert.equal(TaskModel.rows.length, 0);
});

test('compensates a write that completes while the lease is being cancelled', async () => {
  const TaskModel = fakeModel();
  const controller = new AbortController();
  const originalCreate = TaskModel.create.bind(TaskModel);
  let creates = 0;
  TaskModel.create = async (...args) => {
    const result = await originalCreate(...args);
    creates += 1;
    if (creates === 1) controller.abort(Object.assign(new Error('lease lost'), { code: 'BLUEPRINT_LEASE_LOST' }));
    return result;
  };
  await assert.rejects(
    () => persistBlueprintTasks({ TaskModel, tasks: tasks(), blueprintId, signal: controller.signal }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.deepEqual(TaskModel.rows, []);
});
