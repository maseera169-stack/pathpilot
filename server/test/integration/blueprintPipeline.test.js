// Real MongoDB + real HTTP route integration for the four-agent Blueprint pipeline.
// The LLM endpoint is a local stand-in returning hand-written fixtures: this verifies
// orchestration, aiService wiring, persistence and read-back, NOT genuine AI quality.
// Run only against a dedicated disposable database via MONGODB_TEST_URI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEST_URI, startApp, client, startFakeProvider, reply, completion,
  studentA, studentB, projectBody,
} from './helpers.js';
import { feasibilityFor, scopeFor } from '../helpers/scopeFixtures.js';
import { techStackFor } from '../helpers/techStackFixtures.js';
import { timelineFor } from '../helpers/timelineFixtures.js';

if (!TEST_URI) {
  test('four-agent Blueprint API pipeline with MongoDB and a local stand-in provider', {
    skip: 'Set MONGODB_TEST_URI to run against a dedicated disposable MongoDB server',
  }, () => {});
} else {
  let app, provider, Blueprint, Task;
  const A = {}, B = {};
  const mate = { name: 'Ravi K', hoursPerWeek: 8, skills: [{ name: 'React', level: 'Intermediate' }] };
  const planning = { totalWeeks: 6, ownerHoursPerWeek: 10, teamMembers: [mate] };

  const readBlock = (content, tag) => {
    const match = content.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`));
    if (!match) throw new Error(`Expected <${tag}> block in agent prompt`);
    return JSON.parse(match[1]);
  };

  const handler = (_n, body, res) => {
    const system = body.messages[0].content;
    const user = body.messages[1].content;
    if (system.includes('YOUR ROLE: Feasibility Analysis Agent')) {
      return reply(res, 200, completion(feasibilityFor('feasible', {
        project: readBlock(user, 'project'), team: readBlock(user, 'team'),
      })));
    }
    if (system.includes('YOUR ROLE: Scope Definition Agent')) {
      return reply(res, 200, completion(scopeFor({
        project: readBlock(user, 'project'),
        team: readBlock(user, 'team'),
        timeBudget: readBlock(user, 'time_budget'),
        feasibility: readBlock(user, 'feasibility_assessment'),
      })));
    }
    if (system.includes('YOUR ROLE: Technology Stack Recommendation Agent')) {
      return reply(res, 200, completion(techStackFor({
        project: readBlock(user, 'project'),
        skillInventory: readBlock(user, 'skill_inventory'),
        planningConstraints: readBlock(user, 'planning_constraints'),
        feasibility: readBlock(user, 'feasibility_assessment'),
        scope: readBlock(user, 'defined_scope'),
      })));
    }
    if (system.includes('YOUR ROLE: Milestone and Timeline Planning Agent')) {
      return reply(res, 200, completion(timelineFor({
        timelineConstraints: readBlock(user, 'timeline_constraints'),
      })));
    }
    return reply(res, 400, { error: { message: 'Unrecognized test agent prompt' } });
  };

  test.before(async () => {
    provider = await startFakeProvider(handler);
    app = await startApp();
    Object.assign(process.env, {
      LLM_PROVIDER: 'openai', LLM_API_KEY: 'integration-test-key',
      LLM_MODEL: 'pathpilot-integration-stand-in', LLM_BASE_URL: provider.url,
    });
    Blueprint = (await import('../../models/Blueprint.js')).default;
    Task = (await import('../../models/Task.js')).default;
    await Promise.all([Blueprint.init(), Task.init()]);
    A.c = client(app.base);
    B.c = client(app.base);
    const a = await A.c.post('/auth/register', studentA);
    const b = await B.c.post('/auth/register', studentB);
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    A.id = a.data.student.id;
    B.id = b.data.student.id;
    await A.c.put('/profile/skills', {
      skills: [{ name: 'React', level: 'Intermediate' }, { name: 'Node.js', level: 'Beginner' }],
      programmingLanguages: [{ name: 'Python', level: 'Advanced' }],
      interests: ['AI/ML'], projectExperience: 'Built a to-do app.',
    });
    A.pid = (await A.c.post('/projects', { ...projectBody, ...planning, submit: true })).data.project.id;
    assert.ok(A.pid);
  });

  test.after(async () => {
    provider?.close();
    await app?.close();
  });

  test('authenticated endpoint runs all four agents, persists Blueprint and Tasks, and read API returns saved results', async () => {
    const generated = await A.c.post(`/projects/${A.pid}/blueprints/run`, {});
    assert.equal(generated.status, 200, JSON.stringify(generated.data));
    assert.equal(generated.data.blueprint.status, 'completed');
    assert.deepEqual(generated.data.blueprint.steps.map((step) => step.agent), ['feasibility', 'scope', 'techStack', 'timeline']);
    assert.ok(generated.data.blueprint.steps.every((step) => step.status === 'completed'));
    assert.equal(provider.calls.length, 4, 'one stand-in provider call per agent, without corrective retries');
    assert.equal(generated.data.blueprint.outputs.feasibility.verdict, 'feasible');
    assert.equal(generated.data.blueprint.outputs.scope.scopeStatus, 'defined');
    assert.equal(generated.data.blueprint.outputs.techStack.stackStatus, 'recommended');
    assert.ok(generated.data.blueprint.outputs.timeline.weeks.length > 0);
    assert.ok(generated.data.tasks.length > 0);

    const blueprintId = generated.data.blueprint.id;
    const storedBlueprint = await Blueprint.findById(blueprintId).lean();
    const storedTasks = await Task.find({ blueprintId }).sort({ week: 1, taskKey: 1 }).lean();
    assert.equal(storedBlueprint.status, 'completed');
    assert.equal(storedTasks.length, generated.data.tasks.length);
    assert.ok(storedTasks.every((task) => String(task.studentId) === A.id && String(task.projectId) === A.pid));

    const readBack = await A.c.get(`/projects/${A.pid}/blueprints/${blueprintId}`);
    assert.equal(readBack.status, 200);
    assert.equal(readBack.data.blueprint.status, 'completed');
    assert.equal(readBack.data.tasks.length, storedTasks.length);
    assert.deepEqual(readBack.data.tasks.map((task) => task.taskKey), storedTasks.map((task) => task.taskKey));

    const forbidden = await B.c.get(`/projects/${A.pid}/blueprints/${blueprintId}`);
    assert.equal(forbidden.status, 404);
    assert.equal('inputSnapshot' in generated.data.blueprint, false);
  });
}
