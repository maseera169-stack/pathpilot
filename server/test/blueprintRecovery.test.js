import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverStaleBlueprints } from '../services/blueprintRecovery.js';

function fixture() {
  const now = new Date('2026-11-30T12:00:00.000Z');
  const stale = [
    { _id: 'old-processing', status: 'processing', leaseExpiresAt: new Date(now - 1000), steps: [
      { agent: 'feasibility', status: 'completed' }, { agent: 'scope', status: 'processing' },
      { agent: 'techStack', status: 'pending' }, { agent: 'timeline', status: 'pending' },
    ] },
    { _id: 'old-pending', status: 'pending', leaseExpiresAt: new Date(now - 2000), steps: [
      { agent: 'feasibility', status: 'pending' }, { agent: 'scope', status: 'pending' },
    ] },
  ];
  const calls = [];
  const Model = {
    find(query) {
      calls.push({ type: 'find', query });
      return { select: async () => stale };
    },
    async findOneAndUpdate(filter, update, options) {
      calls.push({ type: 'update', filter, update, options });
      if (filter._id === 'old-processing') return { _id: filter._id };
      return null; // Simulate a heartbeat winning the race after candidate read.
    },
  };
  return { Model, now, calls };
}

test('recovers stale processing Blueprint and marks active/downstream steps terminal', async () => {
  const f = fixture();
  const result = await recoverStaleBlueprints({ BlueprintModel: f.Model, now: f.now });
  assert.deepEqual(result, { examined: 2, recovered: 1, skipped: 1 });
  const update = f.calls.find((call) => call.type === 'update');
  assert.equal(update.filter._id, 'old-processing');
  assert.equal(update.update.$set.status, 'failed');
  assert.equal(update.update.$set.failedStep, 'scope');
  assert.equal(update.update.$set.steps[1].status, 'failed');
  assert.equal(update.update.$set.steps[2].status, 'skipped');
  assert.equal(update.update.$set.leaseExpiresAt, null);
});

test('uses the observed lease in compare-and-set filter so a concurrent heartbeat is not overwritten', async () => {
  const f = fixture();
  await recoverStaleBlueprints({ BlueprintModel: f.Model, now: f.now });
  const update = f.calls.find((call) => call.type === 'update');
  assert.equal(update.filter.leaseExpiresAt.toISOString(), '2026-11-30T11:59:59.000Z');
  assert.equal(update.options.new, true);
});

test('rejects missing database model methods', async () => {
  await assert.rejects(recoverStaleBlueprints({ BlueprintModel: {} }), /find and findOneAndUpdate are required/);
});
