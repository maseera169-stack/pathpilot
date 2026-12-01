// End-to-end acceptance checks (server side) mapped to the project's acceptance list.
// Run:  MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { TEST_URI, ORIGIN, startApp, client, startFakeProvider, reply, completion, answerFor, waitForTerminal, studentA, studentB, projectBody } from './helpers.js';

if (!TEST_URI) {
  test('integration tests', { skip: 'Set MONGODB_TEST_URI to run (e.g. mongodb://127.0.0.1:27017)' }, () => {});
} else {
  let app, provider;
  const A = {}, B = {};
  const aiEnv = () => Object.assign(process.env, { LLM_PROVIDER: 'openai', LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model', LLM_BASE_URL: provider.url });
  const okHandler = (_n, body, res) => reply(res, 200, completion(answerFor(body)));

  test.before(async () => {
    provider = await startFakeProvider(okHandler);
    app = await startApp();
    A.c = client(app.base); B.c = client(app.base);
  });
  test.after(async () => { provider.close(); await app.close(); });

  // ---- 1-4: registration and login ----
  test('1. a new student can register and receives an httpOnly session cookie', async () => {
    const r = await A.c.post('/auth/register', studentA);
    assert.equal(r.status, 201);
    assert.equal(r.data.student.email, 'asha@vvce.ac.in');
    assert.equal(r.data.student.usn, '1VV25MC001');
    assert.equal(r.data.student.passwordHash, undefined);
    assert.ok(r.cookies.some((c) => /^pp_token=/.test(c) && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c)));
    A.id = r.data.student.id;
  });

  test('2. the record is really in MongoDB and the password is bcrypt-hashed', async () => {
    const doc = await app.models.Student.findById(A.id).select('+passwordHash');
    assert.ok(doc); assert.equal(doc.name, 'Asha Rao');
    assert.notEqual(doc.passwordHash, studentA.password);
    assert.match(doc.passwordHash, /^\$2[aby]\$/);
    assert.ok(await bcrypt.compare(studentA.password, doc.passwordHash));
  });

  test('2b. duplicate email / USN and invalid input are rejected with field messages', async () => {
    const c = client(app.base);
    const dupEmail = await c.post('/auth/register', { ...studentB, email: 'ASHA@vvce.ac.in' });
    assert.equal(dupEmail.status, 409); assert.ok(dupEmail.data.errors.email);
    const dupUsn = await c.post('/auth/register', { ...studentB, usn: '1vv25mc001' });
    assert.equal(dupUsn.status, 409); assert.ok(dupUsn.data.errors.usn);
    const bad = await c.post('/auth/register', { name: '', usn: '', email: 'nope', department: '', semester: 99, password: 'short', confirmPassword: 'x' });
    assert.equal(bad.status, 400);
    for (const f of ['name', 'usn', 'email', 'department', 'semester', 'password', 'confirmPassword']) assert.ok(bad.data.errors[f], f);
    assert.equal((await c.post('/auth/register', { ...studentB, password: 'longpassword', confirmPassword: 'longpassword' })).status, 400); // no digit
    assert.equal(await app.models.Student.countDocuments(), 1);
  });

  test('2c. injection-style and malformed payloads give 400, never 500', async () => {
    const c = client(app.base);
    const inj = await c.post('/auth/register', { ...studentB, email: { $gt: '' }, usn: ['x'], name: { a: 1 } });
    assert.equal(inj.status, 400);
    const login = await c.post('/auth/login', { email: { $ne: null }, password: { $ne: null } });
    assert.equal(login.status, 400);
    assert.equal((await c.raw('POST', '/auth/login', '{not json')).status, 400);
    assert.equal((await c.post('/auth/register', { ...studentB, password: `a1${'x'.repeat(80)}`, confirmPassword: `a1${'x'.repeat(80)}` })).status, 400);
  });

  test('3. login works with correct credentials (case-insensitive email)', async () => {
    const c = client(app.base);
    const r = await c.post('/auth/login', { email: 'ASHA@VVCE.AC.IN', password: studentA.password });
    assert.equal(r.status, 200); assert.equal(r.data.student.id, A.id);
  });

  test('4. invalid credentials are rejected with one indistinguishable message', async () => {
    const c = client(app.base);
    const wrong = await c.post('/auth/login', { email: studentA.email, password: 'WrongPass1' });
    const unknown = await c.post('/auth/login', { email: 'ghost@vvce.ac.in', password: 'WrongPass1' });
    assert.equal(wrong.status, 401); assert.equal(unknown.status, 401);
    assert.equal(wrong.data.message, unknown.data.message);
    assert.equal(c.token, null);
  });

  // ---- 5: protection ----
  test('5. protected endpoints reject anonymous, tampered and expired sessions', async () => {
    const anon = client(app.base);
    const eps = [['get', '/auth/me'], ['get', '/profile'], ['put', '/profile'], ['put', '/profile/skills'], ['get', '/projects'], ['post', '/projects'],
      ['get', '/projects/abc'], ['get', '/agents/status'], ['post', '/agents/project-intake/run'], ['get', '/agents/executions'], ['get', '/agents/executions/abc']];
    for (const [m, p] of eps) assert.equal((await anon[m](p)).status, 401, `${m} ${p}`);
    const forged = client(app.base); forged.token = jwt.sign({ id: A.id }, 'wrong-secret');
    assert.equal((await forged.get('/auth/me')).status, 401);
    const expired = client(app.base); expired.token = jwt.sign({ id: A.id }, process.env.JWT_SECRET, { expiresIn: -10 });
    assert.equal((await expired.get('/auth/me')).status, 401);
    const noneAlg = client(app.base); noneAlg.token = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ id: A.id })).toString('base64url')}.`;
    assert.equal((await noneAlg.get('/auth/me')).status, 401);
  });

  test('5b. logout clears the cookie and the session stops working', async () => {
    const c = client(app.base);
    await c.post('/auth/login', { email: studentA.email, password: studentA.password });
    assert.equal((await c.get('/auth/me')).status, 200);
    const out = await c.post('/auth/logout');
    assert.equal(out.status, 200); assert.equal(c.token, null);
    assert.equal((await c.get('/auth/me')).status, 401);
  });

  // ---- 6-8: profile & skills ----
  test('6. profile can be retrieved and updated; USN/email cannot be changed', async () => {
    const got = await A.c.get('/profile');
    assert.equal(got.status, 200); assert.equal(got.data.profile.completion.percent, 20);
    const upd = await A.c.put('/profile', { name: ' Asha  R ', department: 'MCA (AI)', semester: '4', usn: 'HACK', email: 'hack@x.com' });
    assert.equal(upd.status, 200); assert.equal(upd.data.profile.name, 'Asha R'); assert.equal(upd.data.profile.semester, 4);
    assert.equal(upd.data.profile.usn, '1VV25MC001'); assert.equal(upd.data.profile.email, 'asha@vvce.ac.in');
    assert.equal((await A.c.put('/profile', { name: 'A', department: 'MCA', semester: 0 })).status, 400);
  });

  test('7. skills, languages, interests and experience persist across sessions', async () => {
    const body = {
      skills: [{ name: 'React', level: 'Intermediate' }, { name: 'react', level: 'Beginner' }, { name: 'Docker', level: 'Beginner' }],
      programmingLanguages: [{ name: 'Python', level: 'Advanced' }], interests: ['AI/ML', 'Robotics'], projectExperience: 'Built a to-do app.',
    };
    const r = await A.c.put('/profile/skills', body);
    assert.equal(r.status, 200); assert.equal(r.data.profile.skills.length, 2); assert.equal(r.data.profile.completion.percent, 100);
    assert.equal((await A.c.put('/profile/skills', { skills: [{ name: 'Git', level: 'Expert' }] })).status, 400);
    assert.equal((await A.c.put('/profile/skills', { skills: [{ name: 'Git' }] })).status, 400);
    const fresh = client(app.base); // "refresh": brand-new browser session
    await fresh.post('/auth/login', { email: studentA.email, password: studentA.password });
    const p = (await fresh.get('/profile')).data.profile;
    assert.deepEqual(p.skills.map((s) => s.name), ['React', 'Docker']); assert.equal(p.programmingLanguages[0].level, 'Advanced');
    assert.deepEqual(p.interests, ['AI/ML', 'Robotics']); assert.equal(p.projectExperience, 'Built a to-do app.'); assert.ok(p.assessmentSavedAt);
  });

  // ---- 8-9: projects ----
  test('8. drafts and submissions are saved against the authenticated student only', async () => {
    assert.equal((await A.c.post('/projects', { title: 'ab' })).status, 400);
    const draft = await A.c.post('/projects', { title: 'My draft idea', studentId: 'someoneElse', status: 'submitted', analysisStatus: 'completed' });
    assert.equal(draft.status, 201); assert.equal(draft.data.project.status, 'draft'); assert.equal(draft.data.project.analysisStatus, 'not_started');
    const row = await app.models.Project.findById(draft.data.project.id);
    assert.equal(String(row.studentId), A.id);
    A.draftId = draft.data.project.id;

    const incomplete = await A.c.put(`/projects/${A.draftId}`, { title: 'My draft idea', submit: true });
    assert.equal(incomplete.status, 400); assert.ok(incomplete.data.errors.description);
    const saved = await A.c.put(`/projects/${A.draftId}`, { ...projectBody, submit: true });
    assert.equal(saved.status, 200); assert.equal(saved.data.project.status, 'submitted'); assert.ok(saved.data.project.submittedAt);
    A.projectId = A.draftId;

    assert.equal((await A.c.put(`/projects/${A.projectId}`, { ...projectBody, title: 'Changed' })).status, 409);
    assert.equal((await A.c.del(`/projects/${A.projectId}`)).status, 409);
    const d2 = await A.c.post('/projects', { title: 'Throwaway draft' });
    assert.equal((await A.c.del(`/projects/${d2.data.project.id}`)).status, 200);
    assert.equal(await app.models.Project.countDocuments({ _id: d2.data.project.id }), 0);
  });

  test('9. only the student’s own projects are returned, newest first', async () => {
    await B.c.post('/auth/register', studentB);
    B.id = (await B.c.get('/auth/me')).data.student.id;
    const bp = await B.c.post('/projects', { ...projectBody, title: 'Bilal project', submit: true });
    B.projectId = bp.data.project.id;
    const a = (await A.c.get('/projects')).data, b = (await B.c.get('/projects')).data;
    assert.deepEqual(a.projects.map((p) => p.id), [A.projectId]); assert.deepEqual(b.projects.map((p) => p.id), [B.projectId]);
    assert.deepEqual(a.counts, { total: 1, drafts: 0, submitted: 1 });
  });

  // ---- 15: isolation ----
  test('15. one student cannot read or change another student’s data', async () => {
    assert.equal((await B.c.get(`/projects/${A.projectId}`)).status, 404);
    assert.equal((await B.c.put(`/projects/${A.projectId}`, { ...projectBody })).status, 404);
    assert.equal((await B.c.del(`/projects/${A.projectId}`)).status, 404);
    assert.equal((await B.c.get('/projects/not-an-id')).status, 404);
    assert.equal((await B.c.post('/agents/project-intake/run', { projectId: A.projectId })).status, 404);
    assert.equal((await B.c.get('/profile')).data.profile.email, 'bilal@vvce.ac.in');
    const stillA = await A.c.get(`/projects/${A.projectId}`);
    assert.equal(stillA.data.project.title, 'Smart Attendance');
  });

  // ---- 17 (part): errors instead of fake success ----
  test('17a. with no AI configuration the run is refused clearly and nothing is recorded', async () => {
    for (const k of ['LLM_PROVIDER', 'LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL']) delete process.env[k];
    const st = await A.c.get('/agents/status');
    assert.equal(st.data.configured, false); assert.match(st.data.message, /LLM_PROVIDER, LLM_API_KEY, LLM_MODEL/);
    const r = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    assert.equal(r.status, 503); assert.equal(r.data.code, 'AI_NOT_CONFIGURED');
    assert.equal(await app.models.AgentExecution.countDocuments(), 0);
    assert.equal(provider.calls.length, 0);
  });

  test('17b. drafts cannot be analysed', async () => {
    aiEnv();
    const d = await A.c.post('/projects', { title: 'Only a draft' });
    const r = await A.c.post('/agents/project-intake/run', { projectId: d.data.project.id });
    assert.equal(r.status, 409); assert.equal(r.data.code, 'NOT_SUBMITTED');
  });

  // ---- 10-14: the real agent pipeline ----
  test('10-13. the agent gets the real data, the LLM answers, the result is saved and shown', async () => {
    aiEnv();
    const run = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    assert.equal(run.status, 202); assert.ok(['pending', 'processing'].includes(run.data.execution.executionStatus)); assert.equal(run.data.execution.version, 1);
    const ex = await waitForTerminal(A.c, run.data.execution.id);
    assert.equal(ex.executionStatus, 'completed');
    // 10: the provider received the student's real profile + project (and no identity data)
    assert.equal(provider.calls.length, 1);
    const sent = provider.calls[0];
    assert.equal(sent.headers.authorization, 'Bearer test-key'); assert.equal(sent.body.model, 'test-model');
    const prompt = JSON.stringify(sent.body.messages);
    for (const real of ['Smart Attendance', 'OpenCV', 'React', 'Docker', 'Python', 'Built a to-do app.', 'Manual attendance wastes class time']) assert.ok(prompt.includes(real), real);
    for (const secret of ['Asha', '1VV25MC001', 'asha@vvce.ac.in', studentA.password]) assert.ok(!prompt.includes(secret), `leaked ${secret}`);
    // 11/13: the answer was generated from that input and is returned by the API
    assert.equal(ex.output.projectSummary, 'Summary of "Smart Attendance".');
    assert.match(ex.output.skillAlignment.explanation, /React, Docker/);
    assert.equal(ex.inputSnapshot, undefined);
    // 12: saved in MongoDB, with status bookkeeping
    const row = await app.models.AgentExecution.findById(ex.id);
    assert.equal(row.executionStatus, 'completed'); assert.equal(row.output.projectSummary, ex.output.projectSummary);
    assert.equal(String(row.studentId), A.id); assert.ok(row.completedAt); assert.equal(row.attempts, 1);
    const snap = JSON.stringify(row.inputSnapshot);
    for (const secret of ['Asha', '1VV25MC001', 'asha@vvce.ac.in']) assert.ok(!snap.includes(secret));
    assert.equal((await app.models.Project.findById(A.projectId)).analysisStatus, 'completed');
    A.exec1 = ex.id;
  });

  test('14. results survive a refresh/new session, and re-running creates v2 without overwriting v1', async () => {
    const run = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    assert.equal(run.data.execution.version, 2);
    await waitForTerminal(A.c, run.data.execution.id);
    const fresh = client(app.base);
    await fresh.post('/auth/login', { email: studentA.email, password: studentA.password });
    const { executions } = (await fresh.get(`/agents/executions?projectId=${A.projectId}`)).data;
    assert.deepEqual(executions.map((e) => e.version), [2, 1]);
    assert.equal(executions[0].output, undefined);
    const v1 = (await fresh.get(`/agents/executions/${A.exec1}`)).data.execution;
    assert.equal(v1.output.projectSummary, 'Summary of "Smart Attendance".');
    assert.equal(provider.calls.length, 2);
    assert.equal((await fresh.get('/agents/executions?limit=1')).data.executions[0].version, 2);
  });

  test('15b. other students cannot see executions, even by guessing ids or injecting query operators', async () => {
    assert.equal((await B.c.get(`/agents/executions/${A.exec1}`)).status, 404);
    assert.deepEqual((await B.c.get(`/agents/executions?projectId=${A.projectId}`)).data.executions, []);
    assert.deepEqual((await B.c.get('/agents/executions')).data.executions, []);
    const inj = await B.c.get('/agents/executions?projectId[$ne]=x');
    assert.equal(inj.status, 200); assert.deepEqual(inj.data.executions, []);
    const injA = await A.c.get('/agents/executions?projectId[$ne]=x');
    assert.deepEqual(injA.data.executions, []);
  });

  test('17c. simultaneous run requests are serialized by the MongoDB active-execution index', async () => {
    provider.setHandler((_n, body, res) => setTimeout(() => reply(res, 200, completion(answerFor(body))), 300));
    const before = provider.calls.length;
    const [first, second] = await Promise.all([
      A.c.post('/agents/project-intake/run', { projectId: A.projectId }),
      A.c.post('/agents/project-intake/run', { projectId: A.projectId }),
    ]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [202, 409]);
    const accepted = first.status === 202 ? first : second;
    const rejected = first.status === 409 ? first : second;
    assert.equal(rejected.data.code, 'ALREADY_RUNNING');
    assert.equal((await waitForTerminal(A.c, accepted.data.execution.id)).executionStatus, 'completed');
    assert.equal(provider.calls.length - before, 1);
    provider.setHandler(okHandler);
  });

  test('17d. a second run while one is active is refused (no duplicate cost)', async () => {
    provider.setHandler((_n, body, res) => setTimeout(() => reply(res, 200, completion(answerFor(body))), 300));
    const first = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    assert.equal(first.status, 202);
    const second = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    assert.equal(second.status, 409); assert.equal(second.data.code, 'ALREADY_RUNNING');
    assert.equal((await waitForTerminal(A.c, first.data.execution.id)).executionStatus, 'completed');
    provider.setHandler(okHandler);
  });

  test('17e. provider failures end as "failed" with a safe message and no fake output', async () => {
    provider.setHandler((_n, _b, res) => reply(res, 401, { error: { message: 'Incorrect API key sk-live-SECRET123' } }));
    const run = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    const ex = await waitForTerminal(A.c, run.data.execution.id);
    assert.equal(ex.executionStatus, 'failed'); assert.equal(ex.errorCode, 'AI_AUTH_FAILED');
    assert.ok(!JSON.stringify(ex).includes('SECRET123')); assert.equal(ex.output, null);
    const row = await app.models.AgentExecution.findById(ex.id).lean();
    assert.ok(!JSON.stringify(row).includes('SECRET123')); assert.equal(row.output, null);
    assert.equal((await app.models.Project.findById(A.projectId)).analysisStatus, 'failed');
    const calls = provider.calls.length;

    provider.setHandler((_n, _b, res) => reply(res, 200, completion({ projectSummary: 'only this' })));
    const r2 = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    const ex2 = await waitForTerminal(A.c, r2.data.execution.id);
    assert.equal(ex2.executionStatus, 'failed'); assert.equal(ex2.errorCode, 'AI_BAD_OUTPUT'); assert.equal(ex2.output, null);
    assert.ok(provider.calls.length > calls);
  });

  test('17f. a transient 429 is retried and the run then succeeds', async () => {
    let n = 0;
    provider.setHandler((_i, body, res) => (++n === 1 ? reply(res, 429, {}, { 'retry-after': '0' }) : reply(res, 200, completion(answerFor(body)))));
    const run = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    const ex = await waitForTerminal(A.c, run.data.execution.id);
    assert.equal(ex.executionStatus, 'completed'); assert.equal(ex.attempts, 2);
    assert.equal((await app.models.Project.findById(A.projectId)).analysisStatus, 'completed');
    provider.setHandler(okHandler);
  });

  test('17g. an execution orphaned by a crash is reported as failed, not "running" forever', async () => {
    const orphan = await app.models.AgentExecution.create({
      studentId: A.id, projectId: A.projectId, projectTitle: 'Smart Attendance', agentName: 'x', version: 99, executionStatus: 'processing', inputSnapshot: { project: { title: 'Smart Attendance' } },
    });
    // Recovery uses the actual worker start time for processing rows.
    await app.models.AgentExecution.collection.updateOne({ _id: orphan._id }, { $set: { startedAt: new Date(Date.now() - 10 * 60 * 1000) } });
    const ex = (await A.c.get(`/agents/executions/${orphan._id}`)).data.execution;
    assert.equal(ex.executionStatus, 'failed'); assert.equal(ex.errorCode, 'AI_INTERRUPTED');
    const restarted = await A.c.post('/agents/project-intake/run', { projectId: A.projectId });
    assert.equal(restarted.status, 202); // not blocked by the orphan
    // Do not leave this background execution active for test 17h: the unique
    // active-execution index correctly permits only one run per project.
    const restartedFinal = await waitForTerminal(A.c, restarted.data.execution.id);
    assert.equal(restartedFinal.executionStatus, 'completed');
  });

  test('17h. duplicate worker triggers atomically claim a pending execution only once', async () => {
    const { executeProjectIntakeExecution } = await import('../../orchestrator/agentOrchestrator.js');
    provider.setHandler((_n, body, res) => setTimeout(() => reply(res, 200, completion(answerFor(body))), 250));
    const project = await app.models.Project.findById(A.projectId).lean();
    const student = await app.models.Student.findById(A.id).lean();
    const intake = await import('../../agents/projectIntakeAgent.js');
    const cfg = { provider: 'openai', model: 'test-model' };
    const row = await app.models.AgentExecution.create({
      studentId: A.id, projectId: A.projectId, projectTitle: project.title,
      agentName: intake.AGENT_NAME, version: 100, executionStatus: 'pending',
      inputSnapshot: intake.buildContext(student, project), provider: cfg.provider, model: cfg.model,
    });
    const before = provider.calls.length;
    const outcomes = await Promise.all([
      executeProjectIntakeExecution(row._id),
      executeProjectIntakeExecution(row._id),
    ]);
    assert.equal(outcomes.filter(Boolean).length, 1);
    const deadline = Date.now() + 8000;
    let finalRow;
    while (Date.now() < deadline) {
      finalRow = await app.models.AgentExecution.findById(row._id);
      if (['completed', 'failed'].includes(finalRow.executionStatus)) break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert.equal(finalRow.executionStatus, 'completed');
    assert.equal(provider.calls.length - before, 1);
    provider.setHandler(okHandler);
  });

  // ---- security headers / origin ----
  test('cross-site writes are rejected; same-origin and non-browser clients still work', async () => {
    const evil = await A.c.post('/projects', { title: 'From evil site' }, { headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    const ok = await A.c.post('/projects', { title: 'From our front-end' }, { headers: { Origin: ORIGIN } });
    assert.equal(ok.status, 201);
    assert.equal((await A.c.get('/profile', { headers: { Origin: 'https://evil.example' } })).status, 200); // reads are not state-changing
  });

  test('responses carry security headers and no secrets or hashes leak', async () => {
    const r = await A.c.get('/auth/me');
    assert.equal(r.headers.get('x-powered-by'), null); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(!JSON.stringify(r.data).includes('passwordHash'));
    assert.equal((await A.c.get('/nope')).status, 404);
  });
}
