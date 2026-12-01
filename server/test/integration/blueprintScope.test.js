// Phase 2 integration: Feasibility -> Scope persisted in the REAL database (Blueprint.outputs), with every agent call going through
// the real aiService to a STAND-IN provider (local HTTP server returning hand-written fixtures). No genuine AI is involved:
// these tests prove wiring, persistence, ownership and failure handling. Genuine Gemini testing: `npm run scope:try`.
// Run:  MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_URI, startApp, client, startFakeProvider, reply, completion, studentA, studentB, projectBody } from './helpers.js';
import { feasibilityFor, scopeFor } from '../helpers/scopeFixtures.js';

if (!TEST_URI) {
  test('blueprint scope integration', { skip: 'Set MONGODB_TEST_URI to run' }, () => {});
} else {
  let app, provider, Blueprint, svc, feasibilityAgent;
  const A = {}, B = {};
  const mode = { verdict: 'feasible', feasHttp: 0, scopeBad: 0 };
  const mate = { name: 'Ravi K', hoursPerWeek: 8, skills: [{ name: 'React', level: 'Intermediate' }] };
  const planning = { totalWeeks: 12, ownerHoursPerWeek: 10, teamMembers: [mate] }; // 216 h in total

  // Stand-in provider: answers each agent from the REAL prompt it received (so it only works if the right data was sent).
  const handler = (_n, body, res) => {
    const system = body.messages[0].content, user = body.messages[1].content;
    const grab = (tag) => JSON.parse(user.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`))[1]);
    if (system.includes('YOUR ROLE: Scope Definition Agent')) {
      const input = { project: grab('project'), team: grab('team'), timeBudget: grab('time_budget'), feasibility: grab('feasibility_assessment') };
      const ans = scopeFor(input);
      if (mode.scopeBad > 0) { mode.scopeBad -= 1; ans.mvpFeatures[0].estimatedHours += 100; } // MVP far too big
      return reply(res, 200, completion(ans));
    }
    if (mode.feasHttp) return reply(res, mode.feasHttp, { error: { message: 'Incorrect API key sk-live-SECRET' } });
    return reply(res, 200, completion(feasibilityFor(mode.verdict, { project: grab('project'), team: grab('team') })));
  };
  const setMode = (m) => Object.assign(mode, { verdict: 'feasible', feasHttp: 0, scopeBad: 0 }, m);
  const calls = () => provider.calls.length;
  const run = async (projectId, student = A.student, opts = {}) => svc.runFeasibilityAndScope({ student, projectId, ...opts });
  const stored = (id) => Blueprint.findById(id).lean();

  test.before(async () => {
    provider = await startFakeProvider(handler);
    app = await startApp();
    Object.assign(process.env, { LLM_PROVIDER: 'openai', LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model', LLM_BASE_URL: provider.url });
    Blueprint = (await import('../../models/Blueprint.js')).default;
    await Blueprint.init();
    svc = await import('../../services/blueprintService.js');
    feasibilityAgent = await import('../../agents/feasibilityAgent.js');
    A.c = client(app.base); B.c = client(app.base);
    A.id = (await A.c.post('/auth/register', studentA)).data.student.id;
    B.id = (await B.c.post('/auth/register', studentB)).data.student.id;
    A.student = await app.models.Student.findById(A.id);
    B.student = await app.models.Student.findById(B.id);
    await A.c.put('/profile/skills', { skills: [{ name: 'React', level: 'Intermediate' }, { name: 'Node.js', level: 'Beginner' }], programmingLanguages: [{ name: 'Python', level: 'Advanced' }], interests: ['AI/ML'], projectExperience: 'Built a to-do app.' });
    A.student = await app.models.Student.findById(A.id);
    A.pid = (await A.c.post('/projects', { ...projectBody, ...planning, submit: true })).data.project.id;
  });
  test.afterEach(async () => {
    // This suite exercises the legacy Feasibility -> Scope slice, not the
    // four-agent completion pipeline. Its intentionally unstarted Tech Stack
    // and Timeline steps leave status=pending. Release only this suite's
    // project-level active-run lock after each test so later version tests
    // can proceed without weakening the production unique index.
    if (Blueprint && A.pid) {
      await Blueprint.updateMany(
        { projectId: A.pid, status: { $in: ['pending', 'processing'] } },
        { $set: { status: 'needs_input', errorCode: 'TEST_PARTIAL_RUN', errorMessage: 'Partial Feasibility/Scope test run closed.' } },
      );
    }
  });
  test.after(async () => { provider.close(); await app.close(); });

  test('feasible project: Feasibility then Scope run through aiService and both validated results are stored in Blueprint.outputs', async () => {
    setMode({ verdict: 'feasible' });
    const before = calls();
    const bp = await run(A.pid);
    const doc = await stored(bp._id);
    assert.equal(calls() - before, 2); // one call per agent, no retries needed
    assert.equal(doc.version, 1); assert.equal(String(doc.studentId), A.id); assert.equal(String(doc.projectId), A.pid);
    assert.equal(doc.status, 'pending'); // only 2 of the 4 agents exist so far: never reported as "completed"
    const st = Object.fromEntries(doc.steps.map((s) => [s.agent, s]));
    assert.equal(st.feasibility.status, 'completed'); assert.equal(st.scope.status, 'completed');
    assert.equal(st.scope.attempts, 1); assert.equal(st.scope.invalidOutputs, 0);
    assert.equal(st.techStack.status, 'pending'); assert.equal(st.timeline.status, 'pending');
    assert.equal(doc.outputs.feasibility.verdict, 'feasible');
    assert.equal(doc.outputs.scope.scopeStatus, 'defined'); assert.equal(doc.outputs.scope.aiGenerated, true);
    assert.equal(doc.outputs.scope.mvpFeatures.length, 3); assert.equal(doc.outputs.scope.timeAllocation.totalAvailableHours, 216);
    assert.ok(doc.outputs.scope.timeAllocation.mvpPercent >= 60 && doc.outputs.scope.timeAllocation.mvpPercent <= 80);
    assert.equal(doc.outputs.techStack, null); assert.equal(doc.outputs.timeline, null);
    assert.equal(doc.provider, 'openai'); assert.equal(doc.model, 'test-model');
    A.bp1 = String(bp._id);
  });

  test('Scope received the STORED feasibility result and the real project; nothing identifying was sent anywhere', async () => {
    const [feasCall, scopeCall] = provider.calls.slice(-2);
    const scopePrompt = scopeCall.body.messages[1].content;
    const doc = await stored(A.bp1);
    assert.ok(scopePrompt.includes(JSON.stringify(doc.outputs.feasibility.summary).slice(1, -1)));   // the validated feasibility text, from the database
    assert.ok(scopePrompt.includes('Smart Attendance') && scopePrompt.includes('<time_budget>') && scopePrompt.includes('"totalAvailableHours": 216'));
    const everything = JSON.stringify([feasCall.body, scopeCall.body, doc.inputSnapshot]);
    for (const secret of ['Asha', '1VV25MC001', 'asha@vvce.ac.in', 'Passw0rd', 'Ravi K']) assert.ok(!everything.includes(secret), secret);
    assert.equal(scopeCall.headers.authorization, 'Bearer test-key');
  });

  test('the stored feasibility result is genuinely valid under the Feasibility agent\'s own rules (Phase 1 contract preserved)', async () => {
    const doc = await stored(A.bp1);
    assert.deepEqual(feasibilityAgent.validate(doc.outputs.feasibility, doc.inputSnapshot).errors, []);
    assert.deepEqual(feasibilityAgent.checkInput(doc.inputSnapshot), []);
  });

  test('feasible_with_changes: the suggested changes reach the Scope prompt and are recorded as applied', async () => {
    setMode({ verdict: 'feasible_with_changes' });
    const bp = await run(A.pid);
    const doc = await stored(bp._id);
    const scopePrompt = provider.calls.at(-1).body.messages[1].content;
    assert.ok(scopePrompt.includes('Cut the first version down to one core workflow.') && scopePrompt.includes('"reducedMvp"'));
    assert.equal(doc.version, 2);
    assert.equal(doc.outputs.scope.feasibilityAlignment.verdictUsed, 'feasible_with_changes');
    assert.deepEqual(doc.outputs.scope.feasibilityAlignment.incorporatedChanges, ['Cut the first version down to one core workflow.']);
  });

  test('too_vague: the Scope step defines nothing, makes no provider call, and stores a clarification request', async () => {
    setMode({ verdict: 'too_vague' });
    const before = calls();
    const doc = await stored((await run(A.pid))._id);
    assert.equal(calls() - before, 1); // feasibility only
    assert.equal(doc.outputs.scope.scopeStatus, 'needs_clarification'); assert.equal(doc.outputs.scope.aiGenerated, false);
    assert.equal(doc.outputs.scope.mvpFeatures, null); assert.deepEqual(doc.outputs.scope.clarifyingQuestions, doc.outputs.feasibility.clarifyingQuestions);
    const scope = doc.steps.find((s) => s.agent === 'scope');
    assert.equal(scope.status, 'completed'); assert.equal(scope.attempts, 0);
  });

  test('not_feasible: no implementation scope is stored, and no provider call is made for Scope', async () => {
    setMode({ verdict: 'not_feasible' });
    const before = calls();
    const doc = await stored((await run(A.pid))._id);
    assert.equal(calls() - before, 1);
    assert.equal(doc.outputs.scope.scopeStatus, 'not_defined'); assert.equal(doc.outputs.scope.mvpFeatures, null);
    assert.equal(doc.outputs.scope.suggestedDirection, doc.outputs.feasibility.reducedMvp);
    assert.ok(doc.outputs.scope.blockingConcerns.length >= 1);
  });

  test('a project with no planning inputs gets a clarification request (no invented hours), even if feasibility allows it', async () => {
    const pid = (await A.c.post('/projects', { ...projectBody, title: 'No planning yet', submit: true })).data.project.id;
    setMode({ verdict: 'feasible_with_changes' });
    const doc = await stored((await run(pid))._id);
    assert.equal(doc.outputs.scope.scopeStatus, 'needs_clarification');
    assert.equal(doc.outputs.scope.clarifyingQuestions.length, 3); assert.match(doc.outputs.scope.explanation, /time budget is incomplete/);
  });

  test('a provider failure in Feasibility is recorded safely, Scope never runs, and no output is invented', async () => {
    setMode({ feasHttp: 401 });
    const before = calls();
    const bp = await run(A.pid);
    const doc = await stored(bp._id);
    assert.equal(calls() - before, 1);
    assert.equal(doc.status, 'failed'); assert.equal(doc.failedStep, 'feasibility'); assert.equal(doc.errorCode, 'AI_AUTH_FAILED');
    assert.equal(doc.outputs.feasibility, null); assert.equal(doc.outputs.scope, null);
    assert.equal(doc.steps.find((s) => s.agent === 'scope').status, 'pending');
    assert.ok(!JSON.stringify(doc).includes('SECRET'));
    await assert.rejects(svc.runScopeStep(bp), (e) => e.status === 409 && e.code === 'FEASIBILITY_REQUIRED');
  });

  test('an invalid Scope answer is corrected after feedback and then stored; the retry request carries the validation errors', async () => {
    setMode({ scopeBad: 1 });
    const before = calls();
    const doc = await stored((await run(A.pid))._id);
    assert.equal(calls() - before, 3); // feasibility + invalid scope + corrected scope
    const scope = doc.steps.find((s) => s.agent === 'scope');
    assert.equal(scope.status, 'completed'); assert.equal(scope.invalidOutputs, 1); assert.equal(scope.attempts, 2);
    const retry = provider.calls.at(-1).body.messages[1].content;
    assert.match(retry, /<validation_errors>[\s\S]*MVP estimates add up to/); assert.match(retry, /<previous_answer>/);
    assert.equal(doc.outputs.scope.scopeStatus, 'defined');
  });

  test('a Scope answer that stays invalid fails the step after the retry limit; feasibility is kept; nothing invalid is stored', async () => {
    setMode({ scopeBad: 99 });
    const before = calls();
    const doc = await stored((await run(A.pid))._id);
    assert.equal(calls() - before, 4); // feasibility + 3 attempts
    const scope = doc.steps.find((s) => s.agent === 'scope');
    assert.equal(scope.status, 'failed'); assert.equal(scope.errorCode, 'AI_BAD_OUTPUT'); assert.equal(scope.invalidOutputs, 3);
    assert.ok(!/mvpFeatures|estimatedHours/.test(scope.errorMessage)); // validator detail never stored
    assert.equal(doc.status, 'failed'); assert.equal(doc.failedStep, 'scope');
    assert.equal(doc.outputs.scope, null); assert.equal(doc.outputs.feasibility.verdict, 'feasible');
  });

  test('ownership and preconditions: other students, drafts, unknown ids and a missing AI configuration create no Blueprint', async () => {
    setMode({});
    const count = () => Blueprint.countDocuments();
    const before = await count(), callsBefore = calls();
    await assert.rejects(run(A.pid, B.student), (e) => e.status === 404);                       // B cannot run A's project
    await assert.rejects(run('not-an-id'), (e) => e.status === 404);
    const draft = (await A.c.post('/projects', { title: 'Only a draft' })).data.project.id;
    await assert.rejects(run(draft), (e) => e.status === 409 && e.code === 'NOT_SUBMITTED');
    const saved = { ...process.env };
    for (const k of ['LLM_PROVIDER', 'LLM_API_KEY', 'LLM_MODEL', 'GEMINI_API_KEY']) delete process.env[k];
    await assert.rejects(run(A.pid), (e) => e.status === 503 && e.code === 'AI_NOT_CONFIGURED');
    Object.assign(process.env, saved);
    assert.equal(await count(), before); assert.equal(calls(), callsBefore);
  });

  test('every run is a new version of the same project; earlier Blueprints keep their results', async () => {
    const all = await Blueprint.find({ projectId: A.pid }).sort({ version: 1 }).lean();
    assert.deepEqual(all.map((b) => b.version), all.map((_, i) => i + 1));
    assert.ok(all.length >= 6);
    assert.equal(all[0].outputs.scope.scopeStatus, 'defined');
    assert.ok(all.every((b) => String(b.studentId) === A.id));
  });
}
