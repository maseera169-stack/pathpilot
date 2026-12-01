import test from 'node:test';
import assert from 'node:assert/strict';
import { persistBlueprintAgentResults } from '../services/blueprintPersistence.js';

const makeResults = () => ({
  feasibility: { agent: 'feasibility', output: { verdict: 'feasible' }, attempts: 1, invalidOutputs: 0 },
  scope: { agent: 'scope', output: { scopeStatus: 'defined', mvpFeatures: [{ id: 'F1' }] }, attempts: 1, invalidOutputs: 0 },
  techStack: { agent: 'techStack', output: { stackStatus: 'recommended' }, attempts: 2, invalidOutputs: 1 },
  timeline: { agent: 'timeline', output: { weeks: [{ week: 1, tasks: [] }] }, attempts: 1, invalidOutputs: 0 },
});

function makeBlueprint() {
  const doc = {
    steps: ['feasibility', 'scope', 'techStack', 'timeline'].map((agent) => ({ agent, status: 'pending' })),
    saveCalls: 0,
    set(key, value) { this[key] = value; },
    async save() { this.saveCalls += 1; return this; },
  };
  return doc;
}

test('persists all four mapped outputs and completes all four Blueprint steps in one save', async () => {
  const blueprint = makeBlueprint();
  const result = await persistBlueprintAgentResults(blueprint, makeResults());
  assert.equal(result, blueprint);
  assert.deepEqual(Object.keys(blueprint.outputs), ['feasibility', 'scope', 'techStack', 'timeline']);
  assert.equal(blueprint.outputs.feasibility.verdict, 'feasible');
  assert.equal(blueprint.steps.every((step) => step.status === 'completed'), true);
  assert.equal(blueprint.steps.find((step) => step.agent === 'techStack').attempts, 2);
  assert.equal(blueprint.status, 'completed');
  assert.ok(blueprint.completedAt instanceof Date);
  assert.equal(blueprint.saveCalls, 1);
});

test('rejects invalid agent results before mutating or saving the Blueprint', async () => {
  const blueprint = makeBlueprint();
  const results = makeResults();
  results.techStack.output.stackStatus = 'not_recommended';
  await assert.rejects(() => persistBlueprintAgentResults(blueprint, results), /stackStatus/);
  assert.equal(blueprint.outputs, undefined);
  assert.equal(blueprint.status, undefined);
  assert.equal(blueprint.saveCalls, 0);
  assert.equal(blueprint.steps.every((step) => step.status === 'pending'), true);
});

test('rejects a Blueprint missing one of the four agent steps before mutation', async () => {
  const blueprint = makeBlueprint();
  blueprint.steps = blueprint.steps.filter((step) => step.agent !== 'timeline');
  await assert.rejects(() => persistBlueprintAgentResults(blueprint, makeResults()), /missing the timeline step/);
  assert.equal(blueprint.outputs, undefined);
  assert.equal(blueprint.saveCalls, 0);
});

test('propagates persistence errors from the Blueprint document save', async () => {
  const blueprint = makeBlueprint();
  blueprint.save = async () => { throw new Error('database unavailable'); };
  await assert.rejects(() => persistBlueprintAgentResults(blueprint, makeResults()), /database unavailable/);
});

test('requires a hydrated Blueprint document', async () => {
  await assert.rejects(() => persistBlueprintAgentResults({}, makeResults()), /hydrated Blueprint document/);
});

test('production completion uses an atomic live-lease compare-and-set update', async () => {
  const blueprint = makeBlueprint();
  blueprint._id = 'bp-atomic';
  blueprint.status = 'processing';
  const calls = [];
  const now = new Date('2026-11-30T12:00:00.000Z');
  const BlueprintModel = {
    async updateOne(filter, update, options) {
      calls.push({ filter, update, options });
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };

  const result = await persistBlueprintAgentResults(blueprint, makeResults(), { BlueprintModel, now });
  assert.equal(result, blueprint);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].filter, {
    _id: 'bp-atomic', status: 'processing', leaseExpiresAt: { $gt: now },
  });
  assert.equal(calls[0].update.$set.status, 'completed');
  assert.equal(calls[0].update.$set.leaseExpiresAt, null);
  assert.equal(calls[0].options.runValidators, true);
  assert.equal(blueprint.saveCalls, 0);
  assert.equal(blueprint.status, 'completed');
});

test('refuses to complete when recovery or another worker has already closed the lease', async () => {
  const blueprint = makeBlueprint();
  blueprint._id = 'bp-recovered';
  blueprint.status = 'processing';
  const BlueprintModel = { async updateOne() { return { matchedCount: 0, modifiedCount: 0 }; } };

  await assert.rejects(
    persistBlueprintAgentResults(blueprint, makeResults(), { BlueprintModel }),
    (error) => error.code === 'BLUEPRINT_LEASE_LOST',
  );
  assert.equal(blueprint.status, 'processing');
  assert.equal(blueprint.outputs, undefined);
  assert.equal(blueprint.saveCalls, 0);
});
