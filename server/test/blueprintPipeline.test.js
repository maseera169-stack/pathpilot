import test from 'node:test';
import assert from 'node:assert/strict';
import { executeFourAgentBlueprint } from '../services/blueprintPipeline.js';

function fixture() {
  const calls = [];
  const blueprint = {
    _id: 'bp-1', studentId: 'stu-1', projectId: 'prj-1', version: 2,
    inputSnapshot: { project: { title: 'PathPilot' }, team: { members: [] } },
    steps: ['feasibility', 'scope', 'techStack', 'timeline'].map((agent) => ({ agent, status: 'pending' })),
    outputs: {}, saves: 0,
    set(path, value) {
      const parts = path.split('.');
      if (parts.length === 1) { this[parts[0]] = value; return; }
      this[parts[0]] ??= {};
      this[parts[0]][parts[1]] = value;
    },
    async save() { this.saves += 1; },
  };
  const student = { _id: 'stu-1', name: 'Owner' };
  const project = { _id: 'prj-1', teamMembers: [] };
  const makeAgent = (key, gated = false, shouldFail = false) => ({
    inputFromSnapshot: (...args) => ({ key, args }),
    async run(input) {
      calls.push({ key, input });
      if (shouldFail) throw new Error('private internal detail');
      return { agent: key, output: { result: key }, attempts: 1, invalidOutputs: 0, gated };
    },
  });
  const agents = {
    feasibility: makeAgent('feasibility'),
    scope: makeAgent('scope'),
    techStack: makeAgent('techStack'),
    timeline: makeAgent('timeline'),
  };
  return { blueprint, student, project, agents, calls };
}

const taskMapper = (_timeline, context) => [{ taskKey: 'T01', ...context }];
const teamBuilder = () => ({ names: { owner: 'Owner' } });
const taskPersister = async ({ tasks }) => ({ created: tasks.length, existing: 0, taskKeys: tasks.map((task) => task.taskKey), createdTaskKeys: tasks.map((task) => task.taskKey) });
const blueprintPersister = async (blueprint, results) => {
  blueprint.set('outputs', Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value.output])));
  blueprint.status = 'completed';
  await blueprint.save();
  return blueprint;
};

test('runs all four agents in dependency order and persists tasks plus complete Blueprint outputs', async () => {
  const f = fixture();
  const result = await executeFourAgentBlueprint({
    ...f, TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister,
  });
  assert.deepEqual(f.calls.map((call) => call.key), ['feasibility', 'scope', 'techStack', 'timeline']);
  assert.equal(result.needsInput, false);
  assert.deepEqual(result.tasks[0].memberNames, { owner: 'Owner' });
  assert.equal(result.taskPersistence.created, 1);
  assert.equal(f.blueprint.status, 'completed');
  assert.deepEqual(Object.keys(f.blueprint.outputs), ['feasibility', 'scope', 'techStack', 'timeline']);
});



test('passes each validated upstream output only to the next dependent agent', async () => {
  const f = fixture();
  const snapshot = structuredClone(f.blueprint.inputSnapshot);
  const inputs = {};
  for (const key of ['scope', 'techStack', 'timeline']) {
    const original = f.agents[key].inputFromSnapshot;
    f.agents[key].inputFromSnapshot = (...args) => {
      inputs[key] = args;
      return original(...args);
    };
  }

  await executeFourAgentBlueprint({
    ...f, TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister,
  });

  assert.deepEqual(inputs.scope, [snapshot, { result: 'feasibility' }]);
  assert.deepEqual(inputs.techStack, [snapshot, { result: 'feasibility' }, { result: 'scope' }]);
  assert.deepEqual(inputs.timeline, [
    snapshot, { result: 'feasibility' }, { result: 'scope' }, { result: 'techStack' },
  ]);
  assert.deepEqual(f.blueprint.inputSnapshot, snapshot);
});

test('a Feasibility failure stops the pipeline before any downstream agent runs', async () => {
  const f = fixture();
  f.agents.feasibility = {
    inputFromSnapshot: (value) => value,
    async run() {
      f.calls.push({ key: 'feasibility' });
      throw new Error('private provider detail');
    },
  };

  const result = await executeFourAgentBlueprint({
    ...f, TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister,
  });

  assert.deepEqual(f.calls.map((call) => call.key), ['feasibility']);
  assert.equal(result.blueprint.status, 'failed');
  assert.equal(result.blueprint.failedStep, 'feasibility');
  assert.deepEqual(f.blueprint.steps.map((step) => step.status), ['failed', 'skipped', 'skipped', 'skipped']);
  assert.equal(result.tasks.length, 0);
});

test('stops after a gated upstream result and marks later steps skipped with needs_input status', async () => {
  const f = fixture();
  f.agents.scope = {
    inputFromSnapshot: (...args) => ({ args }),
    async run() { f.calls.push({ key: 'scope' }); return { agent: 'scope', output: { scopeStatus: 'needs_clarification' }, gated: true, attempts: 0, invalidOutputs: 0 }; },
  };
  const result = await executeFourAgentBlueprint({ ...f, TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister });
  assert.deepEqual(f.calls.map((call) => call.key), ['feasibility', 'scope']);
  assert.equal(result.needsInput, true);
  assert.equal(f.blueprint.status, 'needs_input');
  assert.deepEqual(f.blueprint.steps.map((step) => step.status), ['completed', 'completed', 'skipped', 'skipped']);
});

test('records a safe failure and skips downstream agents without creating tasks', async () => {
  const f = fixture();
  f.agents.techStack = {
    inputFromSnapshot: () => ({}),
    async run() { f.calls.push({ key: 'techStack' }); throw new Error('mongodb://secret'); },
  };
  const result = await executeFourAgentBlueprint({ ...f, TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister });
  assert.deepEqual(f.calls.map((call) => call.key), ['feasibility', 'scope', 'techStack']);
  assert.equal(result.blueprint.status, 'failed');
  assert.equal(result.blueprint.failedStep, 'techStack');
  assert.equal(result.blueprint.errorMessage, 'This step failed unexpectedly. Please try again.');
  assert.deepEqual(f.blueprint.steps.map((step) => step.status), ['completed', 'completed', 'failed', 'skipped']);
  assert.equal(result.tasks.length, 0);
});

test('rejects mismatched student/project ownership before running agents', async () => {
  const f = fixture();
  await assert.rejects(
    executeFourAgentBlueprint({ ...f, student: { _id: 'other' }, TaskModel: {}, taskMapper, taskPersister, blueprintPersister }),
    /ownership must match/,
  );
  assert.equal(f.calls.length, 0);
});

test('cleans up newly-created Tasks and records a safe failure if final Blueprint persistence fails', async () => {
  const f = fixture();
  const cleanupCalls = [];
  const result = await executeFourAgentBlueprint({
    ...f,
    TaskModel: { async deleteMany(query) { cleanupCalls.push(query); } },
    taskMapper,
    teamBuilder,
    taskPersister,
    blueprintPersister: async () => { throw new Error('database secret'); },
  });
  assert.equal(cleanupCalls.length, 1);
  assert.deepEqual(cleanupCalls[0], { blueprintId: 'bp-1', taskKey: { $in: ['T01'] } });
  assert.equal(result.blueprint.status, 'failed');
  assert.equal(result.blueprint.errorCode, 'PERSISTENCE_FAILED');
  assert.equal(result.blueprint.errorMessage, 'The planning results could not be saved completely. Please try again.');
});

test('compensating cleanup deletes only tasks created by this invocation', async () => {
  const f = fixture();
  const cleanupCalls = [];
  const result = await executeFourAgentBlueprint({
    ...f,
    TaskModel: { async deleteMany(query) { cleanupCalls.push(query); } },
    taskMapper,
    teamBuilder,
    taskPersister: async () => ({ created: 1, existing: 1, taskKeys: ['T00', 'T01'], createdTaskKeys: ['T01'] }),
    blueprintPersister: async () => { throw new Error('final Blueprint save failed'); },
  });
  assert.equal(result.blueprint.status, 'failed');
  assert.deepEqual(cleanupCalls, [{ blueprintId: 'bp-1', taskKey: { $in: ['T01'] } }]);
});

test('releases the processing lease in the same final Blueprint save', async () => {
  const f = fixture();
  let savesBeforeFinal = 0;
  const result = await executeFourAgentBlueprint({
    ...f,
    TaskModel: {}, taskMapper, teamBuilder, taskPersister,
    blueprintPersister: async (blueprint) => {
      savesBeforeFinal = blueprint.saves;
      assert.equal(blueprint.leaseExpiresAt, null);
      blueprint.status = 'completed';
      await blueprint.save();
    },
  });
  assert.equal(result.blueprint.status, 'completed');
  assert.equal(result.blueprint.leaseExpiresAt, null);
  assert.equal(result.blueprint.saves, savesBeforeFinal + 1);
});

test('renews the Blueprint lease while a long-running agent is executing', async () => {
  const { withBlueprintHeartbeat } = await import('../services/blueprintPipeline.js');
  const f = fixture();
  const before = f.blueprint.saves;
  const result = await withBlueprintHeartbeat(f.blueprint, async () => {
    await new Promise((resolve) => setTimeout(resolve, 18));
    return 'done';
  }, { intervalMs: 3, leaseMs: 100 });
  assert.equal(result, 'done');
  assert.ok(f.blueprint.saves > before);
  assert.ok(f.blueprint.leaseExpiresAt instanceof Date);
});

test('reports heartbeat persistence failure after the active operation returns', async () => {
  const { withBlueprintHeartbeat } = await import('../services/blueprintPipeline.js');
  const f = fixture();
  let saves = 0;
  f.blueprint.save = async () => {
    saves += 1;
    if (saves > 1) throw new Error('database unavailable');
  };
  await assert.rejects(
    withBlueprintHeartbeat(f.blueprint, async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return 'done';
    }, { intervalMs: 2, leaseMs: 100 }),
    /heartbeat could not be persisted/,
  );
});

test('heartbeat renews a lease with an atomic active-run compare-and-set update', async () => {
  const { withBlueprintHeartbeat } = await import('../services/blueprintPipeline.js');
  const f = fixture();
  const updates = [];
  const BlueprintModel = {
    async updateOne(filter, update) {
      updates.push({ filter, update });
      return { matchedCount: 1 };
    },
  };
  await withBlueprintHeartbeat(f.blueprint, async () => {
    await new Promise((resolve) => setTimeout(resolve, 15));
  }, { intervalMs: 2, leaseMs: 100, BlueprintModel });
  assert.ok(updates.length >= 1);
  assert.deepEqual(updates[0].filter, {
    _id: 'bp-1', status: 'processing', leaseExpiresAt: { $gt: updates[0].update.$set.heartbeatAt },
  });
  assert.ok(updates[0].update.$set.leaseExpiresAt > updates[0].update.$set.heartbeatAt);
});

test('heartbeat refuses to revive a Blueprint after recovery has closed its lease', async () => {
  const { withBlueprintHeartbeat, BlueprintLeaseLostError } = await import('../services/blueprintPipeline.js');
  const f = fixture();
  const BlueprintModel = { async updateOne() { return { matchedCount: 0 }; } };
  await assert.rejects(
    withBlueprintHeartbeat(f.blueprint, async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }, { intervalMs: 2, leaseMs: 100, BlueprintModel }),
    (error) => error instanceof BlueprintLeaseLostError && error.code === 'BLUEPRINT_LEASE_LOST',
  );
});

test('pipeline does not overwrite recovered state after losing its processing lease', async () => {
  const f = fixture();
  f.agents.feasibility = {
    inputFromSnapshot: () => ({}),
    async run() {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return { agent: 'feasibility', output: { result: 'late result' } };
    },
  };
  const savesBeforeRun = f.blueprint.saves;
  await assert.rejects(
    executeFourAgentBlueprint({
      ...f,
      TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister,
      BlueprintModel: {
        calls: 0,
        async updateOne() { this.calls += 1; return { matchedCount: this.calls === 1 ? 1 : 0 }; },
      },
      heartbeatOptions: { intervalMs: 2, leaseMs: 100 },
    }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  // Only the initial transition uses document.save(); guarded step-start and later writes use atomic updates.
  assert.equal(f.blueprint.saves, savesBeforeRun + 1);
  assert.equal(f.blueprint.steps[0].status, 'processing');
});

test('guards agent-result progress writes against recovery racing after a successful heartbeat', async () => {
  const f = fixture();
  let updates = 0;
  const BlueprintModel = {
    async updateOne() {
      updates += 1;
      // Step-start write and final heartbeat succeed; recovery closes the lease
      // before the subsequent agent-output/step-completion write.
      return { matchedCount: updates <= 2 ? 1 : 0 };
    },
  };
  await assert.rejects(
    executeFourAgentBlueprint({
      ...f,
      TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister,
      BlueprintModel,
      heartbeatOptions: { intervalMs: 60_000, leaseMs: 100 },
    }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.equal(updates, 3);
  assert.equal(f.blueprint.steps[0].status, 'completed', 'local result is not persisted after lease loss');
  assert.equal(f.blueprint.saves, 1, 'only the initial processing transition uses an unguarded document save');
});

test('performs a final lease ownership check when agent work returns before the next timer', async () => {
  const { withBlueprintHeartbeat } = await import('../services/blueprintPipeline.js');
  const f = fixture();
  let updates = 0;
  const BlueprintModel = {
    async updateOne() {
      updates += 1;
      return { matchedCount: 0 };
    },
  };
  await assert.rejects(
    withBlueprintHeartbeat(f.blueprint, async () => 'late completion', {
      intervalMs: 60_000, leaseMs: 100, BlueprintModel,
    }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.equal(updates, 1);
});


test('renews the processing lease while Timeline Tasks are being persisted', async () => {
  const f = fixture();
  const updates = [];
  const BlueprintModel = {
    async updateOne(filter, update) {
      updates.push({ filter, update });
      return { matchedCount: 1 };
    },
  };
  const result = await executeFourAgentBlueprint({
    ...f,
    BlueprintModel,
    heartbeatOptions: { intervalMs: 2, leaseMs: 100 },
    TaskModel: {},
    taskMapper,
    teamBuilder,
    taskPersister: async ({ tasks }) => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return {
        created: tasks.length,
        existing: 0,
        taskKeys: tasks.map((task) => task.taskKey),
        createdTaskKeys: tasks.map((task) => task.taskKey),
      };
    },
    blueprintPersister,
  });
  assert.equal(result.blueprint.status, 'completed');
  assert.ok(updates.length >= 2, 'expected periodic and final lease checks during task persistence');
});

test('cleans up newly-created Tasks and never saves stale Blueprint state after lease loss during task persistence', async () => {
  const f = fixture();
  let leaseChecks = 0;
  let finalBlueprintSaveCalls = 0;
  const cleanupCalls = [];
  const resultPersister = async () => { finalBlueprintSaveCalls += 1; };
  await assert.rejects(
    executeFourAgentBlueprint({
      ...f,
      BlueprintModel: {
        async updateOne() {
          leaseChecks += 1;
          return { matchedCount: leaseChecks <= 12 ? 1 : 0 };
        },
      },
      heartbeatOptions: { intervalMs: 60_000, leaseMs: 100 },
      TaskModel: { async deleteMany(filter) { cleanupCalls.push(filter); } },
      taskMapper,
      teamBuilder,
      taskPersister: async ({ tasks }) => ({
        created: tasks.length,
        existing: 0,
        taskKeys: tasks.map((task) => task.taskKey),
        createdTaskKeys: tasks.map((task) => task.taskKey),
      }),
      blueprintPersister: resultPersister,
    }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.equal(leaseChecks, 13, 'eight guarded step-progress writes, four agent lease checks, and the Task-persistence lease check');
  assert.deepEqual(cleanupCalls, [{ blueprintId: 'bp-1', taskKey: { $in: ['T01'] } }]);
  assert.equal(finalBlueprintSaveCalls, 0);
  // Initial processing transition only; all later progress writes are atomic and lease-guarded.
  assert.equal(f.blueprint.saves, 1);
  assert.equal(f.blueprint.status, 'processing');
});

test('aborts the active operation when an atomic heartbeat detects lease loss', async () => {
  const { withBlueprintHeartbeat, BlueprintLeaseLostError } = await import('../services/blueprintPipeline.js');
  const f = fixture();
  let receivedSignal;
  await assert.rejects(
    withBlueprintHeartbeat(f.blueprint, async ({ signal }) => {
      receivedSignal = signal;
      await new Promise((resolve) => setTimeout(resolve, 12));
    }, {
      intervalMs: 2,
      leaseMs: 100,
      BlueprintModel: { async updateOne() { return { matchedCount: 0 }; } },
    }),
    (error) => error instanceof BlueprintLeaseLostError,
  );
  assert.ok(receivedSignal);
  assert.equal(receivedSignal.aborted, true);
  assert.equal(receivedSignal.reason.code, 'BLUEPRINT_LEASE_LOST');
});

test('does not write a stale failure state when final completion loses its lease', async () => {
  const f = fixture();
  const cleanupCalls = [];
  let savesAtFinalBoundary = 0;
  await assert.rejects(
    executeFourAgentBlueprint({
      ...f,
      TaskModel: { async deleteMany(query) { cleanupCalls.push(query); } },
      taskMapper,
      teamBuilder,
      taskPersister: async (args) => {
        const persisted = await taskPersister(args);
        savesAtFinalBoundary = f.blueprint.saves;
        return persisted;
      },
      blueprintPersister: async () => {
        const error = new Error('lease closed by recovery');
        error.code = 'BLUEPRINT_LEASE_LOST';
        throw error;
      },
    }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.deepEqual(cleanupCalls, [{ blueprintId: 'bp-1', taskKey: { $in: ['T01'] } }]);
  assert.equal(f.blueprint.saves, savesAtFinalBoundary + 1); // final heartbeat only; no stale failure save
  assert.equal(f.blueprint.status, 'processing');
});


test('forwards lease-loss cancellation to an active agent so its provider call can stop', async () => {
  const f = fixture();
  let receivedSignal;
  f.agents.feasibility = {
    inputFromSnapshot: () => ({}),
    async run(_input, { signal }) {
      receivedSignal = signal;
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const watchdog = setTimeout(() => reject(new Error('agent did not receive lease-loss cancellation')), 250);
        signal.addEventListener('abort', () => { clearTimeout(watchdog); reject(signal.reason); }, { once: true });
      });
    },
  };
  let updates = 0;
  const BlueprintModel = {
    async updateOne() {
      updates += 1;
      return { matchedCount: updates === 1 ? 1 : 0 }; // step-start succeeds; first heartbeat loses lease
    },
  };
  await assert.rejects(
    executeFourAgentBlueprint({
      ...f, TaskModel: {}, taskMapper, teamBuilder, taskPersister, blueprintPersister,
      BlueprintModel, heartbeatOptions: { intervalMs: 2, leaseMs: 100 },
    }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.ok(receivedSignal instanceof AbortSignal);
  assert.equal(receivedSignal.aborted, true);
  assert.equal(f.calls.length, 0, 'no downstream agent may start after cancellation');
});
