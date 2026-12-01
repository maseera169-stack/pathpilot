import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlueprintReadController } from '../controllers/blueprintReadControllerCore.js';

function fixture({ blueprint = null, tasks = [], overrides = {} } = {}) {
  const calls = { blueprintQueries: [], taskQueries: [], blueprintSorts: [], taskSorts: [] };
  const blueprintDoc = blueprint || {
    _id: 'blueprint-1', studentId: 'student-1', projectId: 'project-1', projectTitle: 'PathPilot', version: 2,
    status: 'processing', steps: [{ agent: 'timeline', status: 'processing' }], outputs: { feasibility: { feasible: true } },
    inputSnapshot: { private: true }, provider: 'private-provider', model: 'private-model', createdAt: new Date(0),
    updatedAt: new Date(1), startedAt: new Date(2), completedAt: null,
  };
  const taskDocs = tasks.length ? tasks : [{
    _id: 'task-1', studentId: 'student-1', projectId: 'project-1', blueprintId: 'blueprint-1', taskKey: 'T01',
    title: 'Build login', description: 'Implement login', phase: 'MVP', category: 'development', week: 1,
    assigneeMemberId: 'owner', assigneeName: 'Student', estimatedHours: 5, dependsOn: [], deliverable: 'Login page',
    status: 'not_started', completedAt: null, internalField: 'private',
  }];
  const deps = {
    BlueprintModel: { findOne(query) { calls.blueprintQueries.push(query); return { sort(spec) { calls.blueprintSorts.push(spec); return Promise.resolve(blueprintDoc); } }; } },
    TaskModel: { find(query) { calls.taskQueries.push(query); return { sort(spec) { calls.taskSorts.push(spec); return Promise.resolve(taskDocs); } }; } },
    validObjectId: (id) => ['project-1', 'blueprint-1'].includes(id),
    ...overrides,
  };
  const req = { params: { id: 'project-1' }, student: { _id: 'student-1' } };
  const res = { statusCode: null, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  return { deps, req, res, calls, blueprintDoc };
}

test('returns the latest owned Blueprint and its ordered Tasks', async () => {
  const f = fixture();
  await createBlueprintReadController(f.deps)(f.req, f.res);
  assert.deepEqual(f.calls.blueprintQueries, [{ projectId: 'project-1', studentId: 'student-1' }]);
  assert.deepEqual(f.calls.blueprintSorts, [{ version: -1, createdAt: -1 }]);
  assert.deepEqual(f.calls.taskQueries, [{ blueprintId: 'blueprint-1', projectId: 'project-1', studentId: 'student-1' }]);
  assert.deepEqual(f.calls.taskSorts, [{ week: 1, taskKey: 1 }]);
  assert.equal(f.res.statusCode, 200);
  assert.equal(f.res.body.blueprint.status, 'processing');
  assert.equal(f.res.body.tasks[0].taskKey, 'T01');
  assert.equal('inputSnapshot' in f.res.body.blueprint, false);
  assert.equal('provider' in f.res.body.blueprint, false);
  assert.equal('internalField' in f.res.body.tasks[0], false);
});

test('retrieves a specific Blueprint only within the authenticated student project', async () => {
  const f = fixture(); f.req.params.blueprintId = 'blueprint-1';
  await createBlueprintReadController(f.deps)(f.req, f.res);
  assert.deepEqual(f.calls.blueprintQueries, [{ projectId: 'project-1', studentId: 'student-1', _id: 'blueprint-1' }]);
  assert.deepEqual(f.calls.blueprintSorts, []);
});

test('returns 404 for an invalid project ID without database access', async () => {
  const f = fixture(); f.req.params.id = 'bad';
  await assert.rejects(createBlueprintReadController(f.deps)(f.req, f.res), (e) => e.status === 404 && e.code === 'NOT_FOUND');
  assert.equal(f.calls.blueprintQueries.length, 0);
});

test('returns 404 for an invalid Blueprint ID without database access', async () => {
  const f = fixture(); f.req.params.blueprintId = 'bad';
  await assert.rejects(createBlueprintReadController(f.deps)(f.req, f.res), (e) => e.status === 404);
  assert.equal(f.calls.blueprintQueries.length, 0);
});

test('hides a Blueprint that does not belong to the authenticated student', async () => {
  const f = fixture({ overrides: { BlueprintModel: { findOne(query) { f.calls.blueprintQueries.push(query); return { sort() { return Promise.resolve(null); } }; } } } });
  await assert.rejects(createBlueprintReadController(f.deps)(f.req, f.res), (e) => e.status === 404 && e.code === 'NOT_FOUND');
  assert.deepEqual(f.calls.blueprintQueries[0], { projectId: 'project-1', studentId: 'student-1' });
  assert.equal(f.calls.taskQueries.length, 0);
});

test('returns an empty task list when the owned Blueprint has no generated tasks', async () => {
  const f = fixture({ tasks: [] });
  f.deps.TaskModel = { find(query) { f.calls.taskQueries.push(query); return { sort() { return Promise.resolve([]); } }; } };
  await createBlueprintReadController(f.deps)(f.req, f.res);
  assert.deepEqual(f.res.body.tasks, []);
});
