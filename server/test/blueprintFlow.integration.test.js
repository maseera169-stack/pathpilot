import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlueprintController } from '../controllers/blueprintControllerCore.js';
import { createBlueprintReadController } from '../controllers/blueprintReadControllerCore.js';
import { executeFourAgentBlueprint } from '../services/blueprintPipeline.js';

const AGENTS = ['feasibility', 'scope', 'techStack', 'timeline'];

function query(value) {
  return {
    sort() { return this; },
    lean() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function setup({ gateAt = null, failAt = null } = {}) {
  const student = { _id: 'student-1' };
  const project = {
    _id: 'project-1', studentId: student._id, title: 'PathPilot', status: 'submitted',
    totalWeeks: 8, ownerHoursPerWeek: 8, projectType: 'individual', teamMembers: [],
  };
  const blueprint = {
    _id: 'blueprint-1', studentId: student._id, projectId: project._id, projectTitle: project.title, version: 1,
    status: 'pending', inputSnapshot: { project: { title: project.title } },
    steps: AGENTS.map((agent) => ({ agent, status: 'pending' })), outputs: {}, saves: 0,
    set(path, value) {
      const [root, child] = path.split('.');
      if (child) { this[root] ??= {}; this[root][child] = value; }
      else this[root] = value;
    },
    async save() { this.saves += 1; },
  };
  const storedTasks = [];
  const agentCalls = [];
  const agents = Object.fromEntries(AGENTS.map((key) => [key, {
    inputFromSnapshot: (...args) => ({ key, args }),
    async run(input) {
      agentCalls.push(key);
      if (key === failAt) throw new Error('private provider/database detail');
      return {
        agent: key,
        output: key === 'timeline' ? { weeks: [{ week: 1, tasks: [{ taskKey: 'T01' }] }] } : { result: key },
        attempts: 1, invalidOutputs: 0, gated: key === gateAt,
      };
    },
  }]));

  const pipeline = (args) => executeFourAgentBlueprint({
    ...args,
    agents,
    teamBuilder: () => ({ names: { owner: 'Project Owner' } }),
    taskMapper: (_timeline, context) => [{ ...context, taskKey: 'T01', title: 'Create project plan' }],
    taskPersister: async ({ tasks }) => {
      storedTasks.push(...tasks);
      return { created: tasks.length, existing: 0, taskKeys: tasks.map((task) => task.taskKey) };
    },
    blueprintPersister: async (target, results) => {
      target.set('outputs', Object.fromEntries(Object.entries(results).map(([key, result]) => [key, result.output])));
      target.status = 'completed';
      await target.save();
      return target;
    },
  });

  const controllerDeps = {
    ProjectModel: { async findOne(filter) { assert.deepEqual(filter, { _id: project._id, studentId: student._id }); return project; } },
    TaskModel: { async deleteMany() { storedTasks.length = 0; } },
    validObjectId: (id) => id === project._id,
    aiConfig: () => ({ configured: true }),
    aiConfigProblem: () => null,
    blueprintCreator: async () => blueprint,
    pipeline,
    planningGaps: () => [],
  };
  const response = () => ({ statusCode: null, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
  const runReq = { params: { id: project._id }, student };

  const readController = createBlueprintReadController({
    BlueprintModel: { findOne(filter) { return query(filter._id ? (filter._id === blueprint._id ? blueprint : null) : blueprint); } },
    TaskModel: { find(filter) { return query(storedTasks.filter((task) => String(task.blueprintId) === String(filter.blueprintId))); } },
    validObjectId: (id) => [project._id, blueprint._id].includes(id),
  });
  return { student, project, blueprint, storedTasks, agentCalls, controllerDeps, runReq, response, readController };
}

test('generation endpoint, four-agent pipeline and read endpoint complete one student Blueprint flow', async () => {
  const f = setup();
  const generated = f.response();
  await createBlueprintController(f.controllerDeps)(f.runReq, generated);

  assert.equal(generated.statusCode, 200);
  assert.equal(generated.body.blueprint.status, 'completed');
  assert.deepEqual(f.agentCalls, AGENTS);
  assert.equal(f.storedTasks.length, 1);
  assert.equal('inputSnapshot' in generated.body.blueprint, false);

  const read = f.response();
  await f.readController({ params: { id: f.project._id }, student: f.student }, read);
  assert.equal(read.statusCode, 200);
  assert.equal(read.body.blueprint.status, 'completed');
  assert.deepEqual(Object.keys(read.body.blueprint.outputs), AGENTS);
  assert.equal(read.body.tasks.length, 1);
  assert.equal(read.body.tasks[0].title, 'Create project plan');
  assert.equal('studentId' in read.body.tasks[0], false);
});

test('gated agent result is returned as needs_input and does not persist Timeline tasks', async () => {
  const f = setup({ gateAt: 'scope' });
  const generated = f.response();
  await createBlueprintController(f.controllerDeps)(f.runReq, generated);
  assert.equal(generated.body.blueprint.status, 'needs_input');
  assert.equal(generated.body.needsInput, true);
  assert.deepEqual(f.agentCalls, ['feasibility', 'scope']);
  assert.equal(f.storedTasks.length, 0);
});

test('agent failure is safely represented and downstream agents/tasks are not run', async () => {
  const f = setup({ failAt: 'techStack' });
  const generated = f.response();
  await createBlueprintController(f.controllerDeps)(f.runReq, generated);
  assert.equal(generated.body.blueprint.status, 'failed');
  assert.equal(generated.body.blueprint.failedStep, 'techStack');
  assert.equal(generated.body.blueprint.errorMessage.includes('private'), false);
  assert.deepEqual(f.agentCalls, ['feasibility', 'scope', 'techStack']);
  assert.equal(f.storedTasks.length, 0);
});

test('read endpoint never returns a Blueprint belonging to another student', async () => {
  const f = setup();
  const controller = createBlueprintReadController({
    BlueprintModel: { findOne(filter) { assert.equal(filter.studentId, 'attacker'); return query(null); } },
    TaskModel: { find() { throw new Error('must not query tasks'); } },
    validObjectId: () => true,
  });
  await assert.rejects(controller({ params: { id: f.project._id }, student: { _id: 'attacker' } }, f.response()), (error) => error.status === 404);
});
