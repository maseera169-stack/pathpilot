// MongoDB-backed Phase 3.5B.7 integration checks.
// Run only against a dedicated test server/database:
// MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
// The harness creates and drops a uniquely named database for each test file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_URI, startApp, client, studentA, studentB, projectBody } from './helpers.js';
import { persistBlueprintTasks } from '../../services/taskPersistence.js';

if (!TEST_URI) {
  test('MongoDB Blueprint and Task persistence integration', { skip: 'Set MONGODB_TEST_URI to run against a dedicated MongoDB test server' }, () => {});
} else {
  let app, Blueprint, Task;
  const A = {}, B = {};
  let projectId;

  const blueprintInput = (studentId, projectId, version = 1, status = 'completed') => ({
    studentId, projectId, projectTitle: 'Mongo persistence test', version, status, leaseExpiresAt: status === 'completed' ? null : new Date(Date.now() + 60_000),
    inputSnapshot: { project: { title: 'Mongo persistence test' } },
    steps: ['feasibility', 'scope', 'techStack', 'timeline'].map((agent) => ({ agent })),
  });

  const taskRows = (blueprint) => [
    {
      studentId: blueprint.studentId, projectId: blueprint.projectId, blueprintId: blueprint._id,
      blueprintVersion: blueprint.version, taskKey: 'T01', title: 'Create the project plan',
      description: 'Write the initial plan.', phase: 'Planning', category: 'planning', week: 1,
      assigneeMemberId: 'owner', assigneeName: 'Asha Rao', estimatedHours: 3, dependsOn: [], deliverable: 'Project plan',
    },
    {
      studentId: blueprint.studentId, projectId: blueprint.projectId, blueprintId: blueprint._id,
      blueprintVersion: blueprint.version, taskKey: 'T02', title: 'Build the first feature',
      description: 'Implement the first feature.', phase: 'Development', category: 'development', week: 2,
      assigneeMemberId: 'owner', assigneeName: 'Asha Rao', estimatedHours: 6, dependsOn: ['T01'], deliverable: 'Working feature',
    },
  ];

  test.before(async () => {
    app = await startApp();
    Blueprint = (await import('../../models/Blueprint.js')).default;
    Task = (await import('../../models/Task.js')).default;
    await Promise.all([Blueprint.init(), Task.init()]);
    A.c = client(app.base); B.c = client(app.base);
    A.id = (await A.c.post('/auth/register', studentA)).data.student.id;
    B.id = (await B.c.post('/auth/register', studentB)).data.student.id;
    const created = await A.c.post('/projects', {
      ...projectBody, submit: true, totalWeeks: 8, ownerHoursPerWeek: 8, teamMembers: [],
    });
    assert.equal(created.status, 201);
    projectId = created.data.project.id;
  });

  test.after(async () => { await app?.close(); });

  test('real MongoDB stores Blueprint and Tasks and read API returns the persisted records to their owner', async () => {
    const blueprint = await Blueprint.create(blueprintInput(A.id, projectId));
    const tasks = taskRows(blueprint);
    const saved = await persistBlueprintTasks({ TaskModel: Task, tasks, blueprintId: blueprint._id });
    assert.deepEqual(saved, { created: 2, existing: 0, taskKeys: ['T01', 'T02'], createdTaskKeys: ['T01', 'T02'] });

    blueprint.outputs.feasibility = { verdict: 'feasible' };
    blueprint.outputs.scope = { scopeStatus: 'defined' };
    blueprint.outputs.techStack = { recommendation: 'MERN' };
    blueprint.outputs.timeline = { weeks: [{ week: 1, tasks: [{ taskKey: 'T01' }] }] };
    blueprint.status = 'completed';
    blueprint.completedAt = new Date();
    await blueprint.save();

    const response = await A.c.get(`/projects/${projectId}/blueprints/${blueprint._id}`);
    assert.equal(response.status, 200);
    assert.equal(response.data.blueprint.status, 'completed');
    assert.equal(response.data.blueprint.outputs.feasibility.verdict, 'feasible');
    assert.deepEqual(response.data.tasks.map((task) => task.taskKey), ['T01', 'T02']);
    assert.equal(response.data.tasks[1].dependsOn[0], 'T01');
    assert.equal(response.data.tasks[0].status, 'not_started');

    // The same real records must not be exposed to a different authenticated student.
    const foreign = await B.c.get(`/projects/${projectId}/blueprints/${blueprint._id}`);
    assert.equal(foreign.status, 404);
  });

  test('real unique indexes reject duplicate Blueprint versions and duplicate task keys within one Blueprint', async () => {
    await assert.rejects(Blueprint.create(blueprintInput(A.id, projectId, 1)), /duplicate key|E11000/i);
    const blueprint = await Blueprint.create(blueprintInput(A.id, projectId, 2));
    const [task] = taskRows(blueprint);
    await Task.create(task);
    await assert.rejects(Task.create(task), /duplicate key|E11000/i);
    assert.equal(await Task.countDocuments({ blueprintId: blueprint._id }), 1);
  });

  test('partial unique index permits only one pending/processing Blueprint per project', async () => {
    const active = await Blueprint.create(blueprintInput(A.id, projectId, 7, 'pending'));
    await assert.rejects(
      Blueprint.create(blueprintInput(A.id, projectId, 8, 'processing')),
      /duplicate key|E11000/i,
    );

    await Blueprint.updateOne({ _id: active._id }, { $set: { status: 'completed' } });
    const next = await Blueprint.create(blueprintInput(A.id, projectId, 8, 'pending'));
    assert.equal(next.status, 'pending');
    assert.equal(await Blueprint.countDocuments({ projectId, status: { $in: ['pending', 'processing'] } }), 1);
  });

  test('idempotent retry preserves existing task progress in MongoDB', async () => {
    const blueprint = await Blueprint.create(blueprintInput(A.id, projectId, 3));
    const tasks = taskRows(blueprint);
    await persistBlueprintTasks({ TaskModel: Task, tasks, blueprintId: blueprint._id });
    await Task.updateOne({ blueprintId: blueprint._id, taskKey: 'T01' }, { $set: { status: 'in_progress' } });
    const retry = await persistBlueprintTasks({ TaskModel: Task, tasks, blueprintId: blueprint._id });
    assert.deepEqual(retry, { created: 0, existing: 2, taskKeys: ['T01', 'T02'], createdTaskKeys: [] });
    assert.equal((await Task.findOne({ blueprintId: blueprint._id, taskKey: 'T01' })).status, 'in_progress');
  });

  test('partial MongoDB write failure removes only tasks created by that persistence attempt', async () => {
    const blueprint = await Blueprint.create(blueprintInput(A.id, projectId, 4));
    const tasks = taskRows(blueprint);
    let creates = 0;
    const failingModel = {
      findOne: (...args) => Task.findOne(...args),
      create: async (...args) => {
        creates += 1;
        if (creates === 2) throw new Error('simulated second insert failure');
        return Task.create(...args);
      },
      deleteMany: (...args) => Task.deleteMany(...args),
    };
    await assert.rejects(
      persistBlueprintTasks({ TaskModel: failingModel, tasks, blueprintId: blueprint._id }),
      /simulated second insert failure/,
    );
    assert.equal(await Task.countDocuments({ blueprintId: blueprint._id }), 0);
  });

  test('Blueprint and Task Mongoose validation rejects invalid persisted values', async () => {
    const blueprint = await Blueprint.create(blueprintInput(A.id, projectId, 5));
    const [task] = taskRows(blueprint);
    await assert.rejects(Task.create({ ...task, category: 'not-a-category' }));
    await assert.rejects(Task.create({ ...task, estimatedHours: 0 }));
    await assert.rejects(Blueprint.create({ ...blueprintInput(A.id, projectId, 6), status: 'not-a-status' }));
    assert.equal(await Task.countDocuments({ blueprintId: blueprint._id }), 0);
  });
}
