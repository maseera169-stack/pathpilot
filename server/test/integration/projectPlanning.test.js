// Stage 1 (Milestone 2): planning inputs on projects, the planning endpoint, and the Blueprint / Task collections.
// Runs against a real MongoDB. No AI is involved.
// Run:  MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { TEST_URI, startApp, client, studentA, studentB, projectBody } from './helpers.js';

if (!TEST_URI) {
  test('project planning integration', { skip: 'Set MONGODB_TEST_URI to run' }, () => {});
} else {
  let app, Blueprint, Task;
  const A = {}, B = {};
  const mate = (over = {}) => ({ name: 'Ravi K', hoursPerWeek: 8, skills: [{ name: 'React', level: 'Intermediate' }], ...over });
  const planning = { totalWeeks: 12, ownerHoursPerWeek: 10, teamMembers: [mate()] };

  test.before(async () => {
    app = await startApp();
    Blueprint = (await import('../../models/Blueprint.js')).default;
    Task = (await import('../../models/Task.js')).default;
    await Promise.all([Blueprint.init(), Task.init()]);
    A.c = client(app.base); B.c = client(app.base);
    A.id = (await A.c.post('/auth/register', studentA)).data.student.id;
    B.id = (await B.c.post('/auth/register', studentB)).data.student.id;
  });
  test.after(async () => { await app.close(); });

  // ---------- backward compatibility ----------
  test('a project created and submitted WITHOUT planning fields still works', async () => {
    const r = await A.c.post('/projects', { ...projectBody, title: 'Legacy style project', submit: true });
    assert.equal(r.status, 201);
    assert.equal(r.data.project.status, 'submitted');
    assert.equal(r.data.project.totalWeeks, null);
    assert.deepEqual(r.data.project.teamMembers, []);
    assert.deepEqual(r.data.project.planningGaps, ['total weeks', 'your hours per week', 'at least one teammate']);
    A.legacyId = r.data.project.id;
  });

  test('a project document saved before Milestone 2 (no planning fields at all) loads and reports gaps', async () => {
    const raw = await app.models.Project.collection.insertOne({
      studentId: new mongoose.Types.ObjectId(A.id), title: 'Pre-M2 raw document', description: 'x'.repeat(40), problemStatement: 'y'.repeat(30),
      domain: 'Web Development', preferredTechnologies: ['React'], expectedOutcomes: 'z'.repeat(30), projectType: 'individual',
      status: 'submitted', analysisStatus: 'not_started', submittedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
    });
    const r = await A.c.get(`/projects/${raw.insertedId}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.project.totalWeeks, null);
    assert.deepEqual(r.data.project.teamMembers, []);
    assert.ok(r.data.project.planningGaps.includes('total weeks'));
    A.rawId = String(raw.insertedId);
  });

  // ---------- saving planning inputs with the project ----------
  test('planning fields are stored on the existing project record, owned by the authenticated student', async () => {
    const r = await A.c.post('/projects', { ...projectBody, ...planning, submit: true, studentId: B.id });
    assert.equal(r.status, 201);
    const doc = await app.models.Project.findById(r.data.project.id).lean();
    assert.equal(String(doc.studentId), A.id);            // never the id sent in the body
    assert.equal(doc.totalWeeks, 12);
    assert.equal(doc.ownerHoursPerWeek, 10);
    assert.deepEqual(doc.teamMembers, [{ name: 'Ravi K', hoursPerWeek: 8, skills: [{ name: 'React', level: 'Intermediate' }] }]);
    assert.deepEqual(r.data.project.planningGaps, []);
    A.teamId = r.data.project.id;
  });

  test('invalid planning input is rejected with 400 and nothing is saved', async () => {
    const before = await app.models.Project.countDocuments({ studentId: A.id });
    for (const bad of [{ totalWeeks: 0 }, { totalWeeks: { $gt: 0 } }, { ownerHoursPerWeek: 99 }, { teamMembers: [mate({ hoursPerWeek: 0 })] }, { teamMembers: [mate(), mate()] }, { projectType: 'individual', teamMembers: [mate()] }]) {
      const r = await A.c.post('/projects', { ...projectBody, ...bad });
      assert.equal(r.status, 400, JSON.stringify(bad));
    }
    assert.equal(await app.models.Project.countDocuments({ studentId: A.id }), before);
  });

  test('editing a draft with an old-style body (no planning keys) keeps the saved planning data', async () => {
    const d = await A.c.post('/projects', { ...projectBody, title: 'Draft with planning', ...planning });
    const upd = await A.c.put(`/projects/${d.data.project.id}`, { ...projectBody, title: 'Draft renamed' });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.project.title, 'Draft renamed');
    assert.equal(upd.data.project.totalWeeks, 12);
    assert.equal(upd.data.project.teamMembers.length, 1);
  });

  // ---------- planning endpoint (works for submitted projects) ----------
  test('planning can be completed on an already-submitted legacy project', async () => {
    const r = await A.c.put(`/projects/${A.legacyId}/planning`, planning);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.project.planningGaps, []);
    const doc = await app.models.Project.findById(A.legacyId).lean();
    assert.equal(doc.totalWeeks, 12); assert.equal(doc.teamMembers.length, 1);
    assert.equal(doc.status, 'submitted');                 // still locked as a project
    assert.equal(doc.title, 'Legacy style project');       // and nothing else changed
  });

  test('planning on a pre-Milestone-2 raw document can also be completed', async () => {
    const r = await A.c.put(`/projects/${A.rawId}/planning`, { totalWeeks: 8, ownerHoursPerWeek: 6, teamMembers: [] });
    assert.equal(r.status, 200);
    assert.equal((await app.models.Project.findById(A.rawId).lean()).totalWeeks, 8);
  });

  test('the planning endpoint demands complete, valid input and changes nothing otherwise', async () => {
    const before = await app.models.Project.findById(A.legacyId).lean();
    for (const bad of [{}, { totalWeeks: 12 }, { ...planning, totalWeeks: 100 }, { ...planning, teamMembers: [] }]) {
      assert.equal((await A.c.put(`/projects/${A.legacyId}/planning`, bad)).status, 400, JSON.stringify(bad));
    }
    const after = await app.models.Project.findById(A.legacyId).lean();
    assert.deepEqual(after.teamMembers, before.teamMembers); assert.equal(after.totalWeeks, before.totalWeeks);
  });

  test("another student cannot read or change someone else's planning (404, data untouched)", async () => {
    const r = await B.c.put(`/projects/${A.legacyId}/planning`, { totalWeeks: 3, ownerHoursPerWeek: 3, teamMembers: [mate({ name: 'Intruder' })] });
    assert.equal(r.status, 404);
    assert.equal((await B.c.put('/projects/not-an-id/planning', planning)).status, 404);
    const doc = await app.models.Project.findById(A.legacyId).lean();
    assert.equal(doc.totalWeeks, 12); assert.equal(doc.teamMembers[0].name, 'Ravi K');
    assert.equal((await B.c.get(`/projects/${A.legacyId}`)).status, 404);
  });

  test('the planning endpoint requires login', async () => {
    assert.equal((await client(app.base).put(`/projects/${A.legacyId}/planning`, planning)).status, 401);
  });

  // ---------- Blueprint model ----------
  const bpBase = () => ({ studentId: A.id, projectId: A.teamId, projectTitle: 'T', version: 1, inputSnapshot: { any: 'thing' } });

  test('Blueprint stores the four outputs, status and version, and starts empty and pending', async () => {
    const bp = await Blueprint.create({ ...bpBase(), steps: ['feasibility', 'scope', 'techStack', 'timeline'].map((agent) => ({ agent })) });
    assert.equal(bp.status, 'pending');
    assert.deepEqual(bp.toObject().outputs, { feasibility: null, scope: null, techStack: null, timeline: null });
    bp.outputs.feasibility = { verdict: 'achievable' }; bp.status = 'processing'; await bp.save();
    const back = await Blueprint.findById(bp._id).lean();
    assert.deepEqual(back.outputs.feasibility, { verdict: 'achievable' });
    assert.equal(back.steps.length, 4); assert.equal(back.steps[0].status, 'pending');
    A.bpId = bp._id;
    // This is a model fixture, not a live generation. Release its active
    // project lock after verifying the pending/processing defaults.
    bp.status = 'failed';
    await bp.save();
  });
  test('Blueprint rejects an unknown status, an unknown agent, a missing project and a duplicate version', async () => {
    await assert.rejects(Blueprint.create({ ...bpBase(), version: 2, status: 'done' }));
    await assert.rejects(Blueprint.create({ ...bpBase(), version: 2, steps: [{ agent: 'risk' }] }));
    await assert.rejects(Blueprint.create({ ...bpBase(), version: 2, projectId: undefined }));
    await assert.rejects(Blueprint.create({ ...bpBase(), version: 1 }), /duplicate key|E11000/i);
    const next = await Blueprint.create({ ...bpBase(), version: 2 }); // next version is fine
    next.status = 'failed'; // release the active-run lock for the next model fixture
    await next.save();
  });

  // ---------- Task model ----------
  const taskBase = (over = {}) => ({
    studentId: A.id, projectId: A.teamId, blueprintId: A.bpId, blueprintVersion: 1, taskKey: 'T01', title: 'Learn React basics',
    category: 'learning', week: 1, assigneeMemberId: 'owner', assigneeName: 'Asha Rao', estimatedHours: 6, dependsOn: [], ...over,
  });

  test('Task stores week, assignee, hours, dependencies and a default progress status', async () => {
    const t = await Task.create(taskBase());
    assert.equal(t.status, 'not_started');
    await Task.create(taskBase({ taskKey: 'T02', title: 'Set up repo', category: 'planning', dependsOn: ['T01'] }));
    const rows = await Task.find({ blueprintId: A.bpId }).sort({ taskKey: 1 }).lean();
    assert.deepEqual(rows.map((r) => r.taskKey), ['T01', 'T02']);
    assert.deepEqual(rows[1].dependsOn, ['T01']);
    assert.equal(rows[0].assigneeName, 'Asha Rao');
  });
  test('Task rejects bad category, week, hours, status, and a duplicate taskKey within one blueprint', async () => {
    await assert.rejects(Task.create(taskBase({ taskKey: 'T09', category: 'risk' })));
    await assert.rejects(Task.create(taskBase({ taskKey: 'T09', week: 0 })));
    await assert.rejects(Task.create(taskBase({ taskKey: 'T09', estimatedHours: 0 })));
    await assert.rejects(Task.create(taskBase({ taskKey: 'T09', status: 'maybe' })));
    await assert.rejects(Task.create(taskBase({ taskKey: 'T09', assigneeName: undefined })));
    await assert.rejects(Task.create(taskBase()), /duplicate key|E11000/i);
  });
  test('the same taskKey is allowed in a different blueprint version', async () => {
    const bp2 = await Blueprint.create({ ...bpBase(), version: 3 });
    assert.ok(await Task.create(taskBase({ blueprintId: bp2._id, blueprintVersion: 3 })));
  });

  test('existing collections are untouched: AgentExecution still works', async () => {
    assert.equal(typeof app.models.AgentExecution.countDocuments, 'function');
    assert.equal(await app.models.AgentExecution.countDocuments({}), 0);
  });
}
