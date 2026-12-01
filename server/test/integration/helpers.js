// Shared harness for integration tests: real Express app + real MongoDB-compatible database.
// A local HTTP server plays the *LLM provider* so the full agent pipeline can run without a paid key.
import http from 'node:http';
import mongoose from 'mongoose';
import { assertSafeTestMongoUri } from '../../scripts/blueprintEnvironment.js';
import { createIntegrationDatabaseName, closeIntegrationHarness } from './harnessLifecycle.js';

export const TEST_URI = process.env.MONGODB_TEST_URI;
export const ORIGIN = 'http://localhost:5173';

export async function startApp(extraEnv = {}) {
  if (!TEST_URI) throw new Error('MONGODB_TEST_URI is required for MongoDB integration tests.');
  assertSafeTestMongoUri(TEST_URI, process.env.MONGODB_URI, process.env.MONGODB_TEST_ALLOW_REMOTE === '1');
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to start integration harness in production mode.');
  Object.assign(process.env, {
    NODE_ENV: 'test', JWT_SECRET: 'integration-test-secret-integration-test-secret', CLIENT_ORIGIN: ORIGIN,
    AUTH_RATE_LIMIT_MAX: '1000', API_RATE_LIMIT_MAX: '100000', AI_RATE_LIMIT_MAX: '1000', LLM_RETRY_BASE_MS: '1', ...extraEnv,
  });

  const databaseName = createIntegrationDatabaseName();
  let connected = false;
  let server;
  try {
    await mongoose.connect(TEST_URI, { dbName: databaseName });
    connected = true;
    if (mongoose.connection.name !== databaseName) {
      throw new Error('MongoDB connected to an unexpected database; refusing to continue integration setup.');
    }

    const { createApp } = await import('../../app.js');
    const models = {
      Student: (await import('../../models/Student.js')).default,
      Project: (await import('../../models/Project.js')).default,
      AgentExecution: (await import('../../models/AgentExecution.js')).default,
      Faculty: (await import('../../models/Faculty.js')).default,
      SkillAssessment: (await import('../../models/SkillAssessment.js')).default,
      Blueprint: (await import('../../models/Blueprint.js')).default,
      Task: (await import('../../models/Task.js')).default,
    };
    await Promise.all(Object.values(models).map((model) => model.init()));
    server = await new Promise((resolve, reject) => {
      const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
      instance.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    let closed = false;
    return {
      base, models, databaseName,
      async close() {
        if (closed) return;
        closed = true;
        await closeIntegrationHarness({ server, mongoose, databaseName, connected });
        connected = false;
      },
    };
  } catch (error) {
    try {
      await closeIntegrationHarness({ server, mongoose, databaseName, connected });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Integration harness setup failed and cleanup was incomplete.');
    }
    throw error;
  }
}

// A browser stand-in: keeps the httpOnly auth cookie between requests.
export function client(base) {
  let token = null;
  const call = async (method, path, body, { headers = {}, rawBody } = {}) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { ...(body !== undefined || rawBody ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Cookie: `pp_token=${token}` } : {}), ...headers },
      body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const m = c.match(/^pp_token=([^;]*)/);
      if (m) token = m[1] || null;
    }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data, headers: res.headers, cookies: res.headers.getSetCookie?.() ?? [] };
  };
  return {
    get: (p, o) => call('GET', p, undefined, o), post: (p, b, o) => call('POST', p, b ?? {}, o),
    put: (p, b, o) => call('PUT', p, b ?? {}, o), del: (p, o) => call('DELETE', p, undefined, o),
    raw: (method, p, rawBody) => call(method, p, undefined, { rawBody }),
    get token() { return token; }, set token(v) { token = v; },
  };
}

// Fake LLM provider (OpenAI chat-completions shape). `handler(n, body, res)` decides each reply.
export function startFakeProvider(handler) {
  return new Promise((resolve) => {
    const calls = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => { const body = JSON.parse(raw || '{}'); calls.push({ url: req.url, headers: req.headers, body }); server.handler(calls.length, body, res); });
    });
    server.handler = handler;
    server.listen(0, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}`, calls,
      setHandler: (h) => { server.handler = h; },
      close: () => { server.closeAllConnections(); server.close(); },
    }));
  });
}

export const reply = (res, status, obj, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
export const completion = (obj) => ({ choices: [{ message: { content: JSON.stringify(obj) } }] });

// Builds a valid agent answer that visibly depends on the real prompt contents.
export function answerFor(body) {
  const user = body.messages.find((m) => m.role === 'user').content;
  const project = JSON.parse(user.match(/<project>\n([\s\S]*?)\n<\/project>/)[1]);
  const profile = JSON.parse(user.match(/<student_profile>\n([\s\S]*?)\n<\/student_profile>/)[1]);
  return {
    projectSummary: `Summary of "${project.title}".`, problemUnderstanding: `Addresses: ${project.problemStatement}`,
    projectClarity: { rating: 'partially_clear', explanation: 'Some details are missing.' },
    skillAlignment: { rating: 'moderate', explanation: `Declared skills: ${profile.skills.map((s) => s.name).join(', ') || 'none'}.` },
    existingStrengths: profile.skills.map((s) => `${s.name} (${s.level})`), missingSkills: [{ skill: 'Testing', reason: 'Not declared.' }],
    technicalConsiderations: ['Choose a data model.'], clarifyingQuestions: ['Who are the users?'], nextSteps: ['Write a scope statement.'],
  };
}

export async function waitForTerminal(c, id, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const { data } = await c.get(`/agents/executions/${id}`);
    if (['completed', 'failed'].includes(data.execution?.executionStatus)) return data.execution;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('execution did not finish in time');
}

export const studentA = { name: 'Asha Rao', usn: '1vv25mc001', email: 'Asha@vvce.ac.in', department: 'MCA', semester: 3, password: 'Passw0rdA1', confirmPassword: 'Passw0rdA1' };
export const studentB = { name: 'Bilal Khan', usn: '1VV25MC002', email: 'bilal@vvce.ac.in', department: 'MCA', semester: 3, password: 'Passw0rdB2', confirmPassword: 'Passw0rdB2' };
export const projectBody = {
  title: 'Smart Attendance', description: 'A system that records classroom attendance using face recognition.',
  problemStatement: 'Manual attendance wastes class time and is error-prone.', domain: 'Computer Vision',
  preferredTechnologies: ['Python', 'OpenCV'], expectedOutcomes: 'A working prototype with measured accuracy.', projectType: 'team',
};
