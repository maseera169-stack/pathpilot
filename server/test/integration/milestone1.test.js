// Milestone 1: faculty portal, role separation, assessments and persistence across logout/login.
import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { BANK } from '../../data/assessmentBank.js';
import { TEST_URI, startApp, client, studentA, studentB, projectBody } from './helpers.js';

if (!TEST_URI) {
  test('milestone 1 integration', { skip: 'Set MONGODB_TEST_URI to run' }, () => {});
} else {
  let app;
  const A = {}, B = {}, F = {};
  const FAC = { name: 'Dr. Meera Iyer', email: 'Meera@vvce.ac.in', employeeId: 'fac001', department: 'MCA', password: 'Faculty#2026' };
  const answers = (skill, wrongCount = 0) => Object.fromEntries(BANK[skill].questions.map((q, i) => [q.id, i < wrongCount ? (q.a + 1) % 4 : q.a]));

  test.before(async () => {
    app = await startApp();
    A.c = client(app.base); B.c = client(app.base); F.c = client(app.base);
    A.id = (await A.c.post('/auth/register', studentA)).data.student.id;
    B.id = (await B.c.post('/auth/register', studentB)).data.student.id;
    await app.models.Faculty.create({ ...FAC, passwordHash: await bcrypt.hash(FAC.password, 10) }); // what the provisioning script does
  });
  test.after(async () => { await app.close(); });

  // ---- faculty identity ----
  test('students carry role "student" in the response and in MongoDB', async () => {
    assert.equal((await A.c.get('/auth/me')).data.student.role, 'student');
    assert.equal((await app.models.Student.findById(A.id)).role, 'student');
  });

  test('there is no public faculty registration, and register cannot set a role', async () => {
    assert.equal((await client(app.base).post('/auth/faculty/register', { ...FAC })).status, 404);
    const r = await client(app.base).post('/auth/register', { ...studentB, usn: '1VV25MC099', email: 'x@vvce.ac.in', role: 'faculty' });
    assert.equal(r.status, 201); assert.equal(r.data.student.role, 'student');
    assert.equal(await app.models.Faculty.countDocuments(), 1);
  });

  test('faculty login: bcrypt-hashed in MongoDB, unique faculty ID, safe response, httpOnly cookie', async () => {
    const doc = await app.models.Faculty.findOne({ email: 'meera@vvce.ac.in' }).select('+passwordHash');
    assert.match(doc.passwordHash, /^\$2[aby]\$/); assert.equal(doc.employeeId, 'FAC001');
    const r = await F.c.post('/auth/faculty/login', { email: 'MEERA@vvce.ac.in', password: FAC.password });
    assert.equal(r.status, 200); assert.equal(r.data.faculty.role, 'faculty'); assert.equal(r.data.faculty.passwordHash, undefined);
    assert.ok(r.cookies.some((c) => /^pp_token=/.test(c) && /HttpOnly/i.test(c)));
    const me = await F.c.get('/auth/me'); assert.equal(me.data.faculty.employeeId, 'FAC001'); assert.equal(me.data.student, undefined);
  });

  test('faculty login rejects wrong passwords, students and disabled accounts with one generic message', async () => {
    const bad = await client(app.base).post('/auth/faculty/login', { email: FAC.email, password: 'nope1234' });
    const stu = await client(app.base).post('/auth/faculty/login', { email: studentA.email, password: studentA.password });
    assert.equal(bad.status, 401); assert.equal(stu.status, 401); assert.equal(bad.data.message, stu.data.message);
    await app.models.Faculty.updateOne({ email: 'meera@vvce.ac.in' }, { active: false });
    assert.equal((await client(app.base).post('/auth/faculty/login', { email: FAC.email, password: FAC.password })).status, 401);
    assert.equal((await F.c.get('/faculty/overview')).status, 401); // existing session stops working too
    await app.models.Faculty.updateOne({ email: 'meera@vvce.ac.in' }, { active: true });
  });

  // ---- role separation ----
  test('students cannot reach any faculty endpoint, and faculty cannot reach any student endpoint', async () => {
    for (const p of ['/faculty/overview', '/faculty/students', `/faculty/students/${B.id}`, '/faculty/projects']) {
      const r = await A.c.get(p); assert.equal(r.status, 403, p); assert.equal(r.data.code, 'WRONG_ROLE');
      assert.equal((await client(app.base).get(p)).status, 401, p);
    }
    await F.c.post('/auth/faculty/login', { email: FAC.email, password: FAC.password });
    for (const p of ['/profile', '/projects', '/assessments', '/assessments/skills', '/dashboard', '/agents/executions']) {
      const r = await F.c.get(p); assert.equal(r.status, 403, p);
    }
    assert.equal((await F.c.put('/profile/skills', { skills: [] })).status, 403);
    assert.equal((await F.c.post('/projects', projectBody)).status, 403);
  });

  test('a token whose role claim is forged to "faculty" for a student id is refused', async () => {
    const { default: jwt } = await import('jsonwebtoken');
    const forged = client(app.base);
    forged.token = jwt.sign({ id: A.id, role: 'faculty' }, process.env.JWT_SECRET);
    assert.equal((await forged.get('/faculty/overview')).status, 401); // no such faculty id
  });

  // ---- assessment ----
  test('assessment questions are served without answers', async () => {
    const r = await A.c.get('/assessments/skills/python'); assert.equal(r.status, 200);
    assert.equal(r.data.questions.length, 8); assert.ok(r.data.questions.every((q) => q.a === undefined && q.answer === undefined));
    assert.equal((await A.c.get('/assessments/skills/cobol')).status, 404);
  });

  test('submitting scores on the server, saves against the student, and records the self-declared level separately', async () => {
    await A.c.put('/profile/skills', { skills: [], programmingLanguages: [{ name: 'python', level: 'Advanced' }] });
    const r = await A.c.post('/assessments/skills/Python/submit', { answers: answers('Python', 6), studentId: B.id, level: 'Advanced', percent: 100 });
    assert.equal(r.status, 201);
    const a = r.data.assessment;
    assert.equal(a.correct, 2); assert.equal(a.percent, 25); assert.equal(a.level, 'Beginner'); // client-sent level/percent ignored
    assert.equal(a.declaredLevel, 'Advanced'); assert.ok(a.recommendations.length); assert.equal(a.review.length, 8);
    const doc = await app.models.SkillAssessment.findById(a.id);
    assert.equal(String(doc.studentId), String(A.id)); // owned by the token's student, not the studentId in the body
    assert.equal(await app.models.SkillAssessment.countDocuments({ studentId: B.id }), 0);
    A.firstAssessment = a.id;
  });

  test('incomplete or invalid submissions are rejected and nothing is saved', async () => {
    const before = await app.models.SkillAssessment.countDocuments();
    for (const body of [{}, { answers: {} }, { answers: { ...answers('SQL'), sq1: 7 } }, { answers: [1, 2] }, { answers: { ...answers('SQL'), sq1: 'x' } }])
      assert.equal((await A.c.post('/assessments/skills/SQL/submit', body)).status, 400);
    assert.equal(await app.models.SkillAssessment.countDocuments(), before);
  });

  test('retaking shows improvement over time; history is newest-first and private to the student', async () => {
    assert.equal((await A.c.post('/assessments/skills/Python/submit', { answers: answers('Python', 0) })).data.assessment.level, 'Advanced');
    const h = await A.c.get('/assessments'); assert.equal(h.data.assessments.length, 2);
    assert.deepEqual(h.data.assessments.map((x) => x.percent), [100, 25]);
    assert.equal((await B.c.get('/assessments')).data.assessments.length, 0);
    assert.equal((await B.c.get(`/assessments/${A.firstAssessment}`)).status, 404);
    assert.equal((await A.c.get(`/assessments/${A.firstAssessment}`)).status, 200);
    assert.equal((await A.c.get('/assessments/not-an-id')).status, 404);
    const skills = (await A.c.get('/assessments/skills')).data.skills.find((s) => s.skill === 'Python');
    assert.equal(skills.attempts, 2); assert.equal(skills.last.percent, 100); assert.equal(skills.declaredLevel, 'Advanced');
  });

  // ---- persistence across logout / login ----
  test('everything is still there after logging out and back in', async () => {
    await A.c.post('/projects', { ...projectBody, submit: true });
    await A.c.post('/auth/logout');
    assert.equal((await A.c.get('/profile')).status, 401);
    const again = await A.c.post('/auth/login', { email: studentA.email, password: studentA.password });
    assert.equal(again.status, 200); assert.equal(again.data.student.id, A.id);
    assert.equal(await app.models.Student.countDocuments({ email: 'asha@vvce.ac.in' }), 1); // login never creates a record
    assert.equal((await A.c.get('/profile')).data.profile.programmingLanguages.length, 1);
    assert.equal((await A.c.get('/projects')).data.projects.length, 1);
    assert.equal((await A.c.get('/assessments')).data.assessments.length, 2);
  });

  test('student dashboard summary is computed from MongoDB and isolated per student', async () => {
    const a = (await A.c.get('/dashboard')).data;
    assert.equal(a.projects.total, 1); assert.equal(a.projects.submitted, 1);
    assert.equal(a.skills.recorded, 1); assert.equal(a.assessments.completed, 2); assert.equal(a.assessments.skillsAssessed, 1);
    assert.equal(a.analyses.completed, 0); assert.equal(a.assessments.latest[0].percent, 100);
    const b = (await B.c.get('/dashboard')).data;
    assert.equal(b.projects.total, 0); assert.equal(b.assessments.completed, 0); assert.equal(b.skills.recorded, 0);
  });

  // ---- faculty views ----
  test('faculty overview reflects real database counts', async () => {
    await F.c.post('/auth/faculty/login', { email: FAC.email, password: FAC.password });
    const r = (await F.c.get('/faculty/overview')).data;
    assert.equal(r.totals.students, 3); assert.equal(r.totals.projects, 1); assert.equal(r.totals.submittedProjects, 1);
    assert.equal(r.totals.assessments, 2); assert.equal(r.totals.completedAnalyses, 0);
    assert.equal(r.recentProjects[0].student.name, 'Asha Rao'); assert.equal(r.topSkills[0].name, 'python');
    assert.equal(r.departments[0].department, 'MCA');
    assert.ok(!JSON.stringify(r).includes('passwordHash'));
  });

  test('student directory: search by name/email/USN, filter by department and semester, no credentials', async () => {
    const all = (await F.c.get('/faculty/students')).data;
    assert.equal(all.students.length, 3); assert.deepEqual(all.departments, ['MCA']);
    assert.equal((await F.c.get('/faculty/students?q=asha')).data.students.length, 1);
    assert.equal((await F.c.get('/faculty/students?q=BILAL@vvce')).data.students.length, 1);
    assert.equal((await F.c.get('/faculty/students?q=1vv25mc002')).data.students.length, 1);
    assert.equal((await F.c.get('/faculty/students?department=mca&semester=3')).data.students.length, 3);
    assert.equal((await F.c.get('/faculty/students?semester=5')).data.students.length, 0);
    assert.equal((await F.c.get('/faculty/students?q=.*')).data.students.length, 0); // regex input is escaped, not executed
    assert.equal((await F.c.get('/faculty/students?q[$ne]=x')).status, 200);
    const asha = all.students.find((s) => s.name === 'Asha Rao');
    assert.equal(asha.submittedProjects, 1); assert.equal(asha.skillCount, 1);
    assert.ok(!JSON.stringify(all).includes('passwordHash'));
  });

  test('faculty student detail shows profile, skills, assessments and submitted projects only', async () => {
    await A.c.post('/projects', { title: 'Private draft idea' }); // a draft must stay private
    const r = await F.c.get(`/faculty/students/${A.id}`);
    assert.equal(r.status, 200); assert.equal(r.data.student.programmingLanguages[0].name, 'python');
    assert.equal(r.data.assessments.length, 2); assert.equal(r.data.projects.length, 1);
    assert.equal(r.data.projects[0].title, projectBody.title);
    assert.ok(!JSON.stringify(r.data).includes('Private draft idea') && !JSON.stringify(r.data).includes('passwordHash'));
    assert.equal((await F.c.get('/faculty/students/zzz')).status, 404);
    assert.equal((await F.c.get('/faculty/students/507f1f77bcf86cd799439011')).status, 404);
    const p = (await F.c.get('/faculty/projects')).data;
    assert.equal(p.projects.length, 1); assert.equal(p.projects[0].student.usn, '1VV25MC001');
  });

  test('health endpoint reports the live database connection', async () => {
    const r = await client(app.base).get('/health');
    assert.equal(r.status, 200); assert.equal(r.data.database.connected, true); assert.match(r.data.database.name, /^pathpilot_test_/);
  });
}
