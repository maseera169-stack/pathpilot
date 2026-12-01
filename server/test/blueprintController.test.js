import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlueprintController } from '../controllers/blueprintControllerCore.js';

function fixture(overrides = {}) {
  const student = { _id: 'student-1' };
  const project = { _id: 'project-1', studentId: 'student-1', status: 'submitted', totalWeeks: 10, ownerHoursPerWeek: 8, projectType: 'individual', teamMembers: [] };
  const calls = { queries: [], create: [], pipeline: [] };
  const blueprint = {
    _id: 'blueprint-1', projectId: 'project-1', projectTitle: 'PathPilot', version: 1, status: 'completed',
    steps: [{ agent: 'feasibility', status: 'completed' }], outputs: { feasibility: { ok: true } },
    failedStep: null, errorCode: undefined, errorMessage: undefined, createdAt: new Date(0), completedAt: new Date(1),
    inputSnapshot: { private: true },
  };
  const deps = {
    ProjectModel: { async findOne(query) { calls.queries.push(query); return project; } },
    TaskModel: { marker: 'task-model' },
    validObjectId: (id) => id === 'project-1',
    aiConfig: () => ({ configured: true }),
    aiConfigProblem: () => null,
    blueprintCreator: async (args) => { calls.create.push(args); return blueprint; },
    pipeline: async (args) => { calls.pipeline.push(args); return { tasks: [{ taskKey: 'W1-T1' }], needsInput: false }; },
    planningGaps: (p) => (!p.totalWeeks || !p.ownerHoursPerWeek ? ['planning details'] : []),
    ...overrides,
  };
  const req = { params: { id: 'project-1' }, student };
  const res = { statusCode: null, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  return { deps, req, res, calls, project, blueprint, student };
}

test('runs an owned submitted project and returns Blueprint outputs plus generated tasks', async () => {
  const f = fixture();
  await createBlueprintController(f.deps)(f.req, f.res);
  assert.deepEqual(f.calls.queries, [{ _id: 'project-1', studentId: 'student-1' }]);
  assert.equal(f.calls.create.length, 1);
  assert.equal(f.calls.pipeline[0].TaskModel.marker, 'task-model');
  assert.equal(f.res.statusCode, 200);
  assert.equal(f.res.body.blueprint.status, 'completed');
  assert.deepEqual(f.res.body.tasks, [{ taskKey: 'W1-T1' }]);
  assert.equal('inputSnapshot' in f.res.body.blueprint, false);
});

test('returns not found for invalid project IDs without querying the database', async () => {
  const f = fixture(); f.req.params.id = 'bad-id';
  await assert.rejects(createBlueprintController(f.deps)(f.req, f.res), (e) => e.status === 404 && e.code === 'NOT_FOUND');
  assert.equal(f.calls.queries.length, 0);
});

test('uses authenticated student ownership and hides projects not owned by the student', async () => {
  const f = fixture({ ProjectModel: { async findOne(query) { fQuery = query; return null; } } });
  let fQuery;
  await assert.rejects(createBlueprintController(f.deps)(f.req, f.res), (e) => e.status === 404);
  assert.deepEqual(fQuery, { _id: 'project-1', studentId: 'student-1' });
  assert.equal(f.calls.create.length, 0);
});

test('rejects draft projects before creating a Blueprint', async () => {
  const f = fixture(); f.project.status = 'draft';
  await assert.rejects(createBlueprintController(f.deps)(f.req, f.res), (e) => e.status === 409 && e.code === 'NOT_SUBMITTED');
  assert.equal(f.calls.create.length, 0);
});

test('rejects missing planning details before creating a Blueprint', async () => {
  const f = fixture({ planningGaps: () => ['total weeks', 'your hours per week'] });
  await assert.rejects(createBlueprintController(f.deps)(f.req, f.res), (e) => e.status === 409 && e.code === 'PLANNING_INCOMPLETE');
  assert.equal(f.calls.create.length, 0);
});

test('rejects an unconfigured AI provider before creating a Blueprint', async () => {
  const f = fixture({ aiConfig: () => ({ configured: false }), aiConfigProblem: () => 'Missing API key' });
  await assert.rejects(createBlueprintController(f.deps)(f.req, f.res), (e) => e.status === 503 && e.code === 'AI_NOT_CONFIGURED');
  assert.equal(f.calls.create.length, 0);
});

test('returns a safe conflict when the generation worker loses its processing lease', async () => {
  const f = fixture({
    pipeline: async () => { throw Object.assign(new Error('lease lost'), { code: 'BLUEPRINT_LEASE_LOST' }); },
  });
  await assert.rejects(
    createBlueprintController(f.deps)(f.req, f.res),
    (error) => error.status === 409 && error.code === 'BLUEPRINT_RUN_INTERRUPTED',
  );
});

test('returns a safe service-unavailable response when lease heartbeat persistence fails', async () => {
  const f = fixture({
    pipeline: async () => { throw Object.assign(new Error('database connection details'), { code: 'BLUEPRINT_HEARTBEAT_FAILED' }); },
  });
  await assert.rejects(
    createBlueprintController(f.deps)(f.req, f.res),
    (error) => error.status === 503 && error.code === 'BLUEPRINT_HEARTBEAT_UNAVAILABLE' && !error.message.includes('database connection details'),
  );
});
