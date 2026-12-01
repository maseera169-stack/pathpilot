// Real MongoDB integration tests for stale Blueprint lease recovery.
// Run only against the dedicated disposable database configured by MONGODB_TEST_URI.
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { TEST_URI, startApp } from './helpers.js';
import { recoverStaleBlueprints } from '../../services/blueprintRecovery.js';

if (!TEST_URI) {
  test('MongoDB-backed stale Blueprint recovery', {
    skip: 'Set MONGODB_TEST_URI to run against a dedicated disposable MongoDB server',
  }, () => {});
} else {
  let app;
  let Blueprint;
  const now = new Date('2026-11-30T12:00:00.000Z');

  function blueprintRecord({ status = 'processing', leaseExpiresAt, steps } = {}) {
    return {
      studentId: new mongoose.Types.ObjectId(),
      projectId: new mongoose.Types.ObjectId(),
      projectTitle: 'Recovery integration fixture',
      version: 1,
      status,
      inputSnapshot: { project: { title: 'Recovery integration fixture' } },
      steps: steps ?? [
        { agent: 'feasibility', status: 'completed', attempts: 1 },
        { agent: 'scope', status: 'processing', attempts: 1 },
        { agent: 'techStack', status: 'pending', attempts: 0 },
        { agent: 'timeline', status: 'pending', attempts: 0 },
      ],
      leaseExpiresAt,
      startedAt: new Date(now.getTime() - 60_000),
    };
  }

  test.before(async () => {
    app = await startApp();
    Blueprint = (await import('../../models/Blueprint.js')).default;
    await Blueprint.init();
  });

  test.after(async () => {
    await app?.close();
  });

  test('real MongoDB recovery marks expired run failed and skips unstarted agents', async () => {
    const record = await Blueprint.create(blueprintRecord({
      leaseExpiresAt: new Date(now.getTime() - 1_000),
    }));

    const result = await recoverStaleBlueprints({ BlueprintModel: Blueprint, now });
    assert.equal(result.recovered, 1);

    const saved = await Blueprint.findById(record._id).lean();
    assert.equal(saved.status, 'failed');
    assert.equal(saved.errorCode, 'STALE_RUN');
    assert.equal(saved.failedStep, 'scope');
    assert.equal(saved.steps.find((step) => step.agent === 'scope').status, 'failed');
    assert.equal(saved.steps.find((step) => step.agent === 'techStack').status, 'skipped');
    assert.equal(saved.steps.find((step) => step.agent === 'timeline').status, 'skipped');
    assert.equal(saved.leaseExpiresAt, null);
    assert.equal(saved.outputs.feasibility, null);
  });

  test('real MongoDB recovery leaves a run with a renewed future lease untouched', async () => {
    const futureLease = new Date(now.getTime() + 60_000);
    const record = await Blueprint.create(blueprintRecord({ leaseExpiresAt: futureLease }));

    const result = await recoverStaleBlueprints({ BlueprintModel: Blueprint, now });
    assert.equal(result.recovered, 0);
    const saved = await Blueprint.findById(record._id).lean();
    assert.equal(saved.status, 'processing');
    assert.equal(saved.leaseExpiresAt.toISOString(), futureLease.toISOString());
    assert.equal(saved.steps.find((step) => step.agent === 'scope').status, 'processing');
  });

  test('concurrent real MongoDB recovery calls recover an expired run at most once', async () => {
    const record = await Blueprint.create(blueprintRecord({
      leaseExpiresAt: new Date(now.getTime() - 5_000),
    }));

    const results = await Promise.all([
      recoverStaleBlueprints({ BlueprintModel: Blueprint, now }),
      recoverStaleBlueprints({ BlueprintModel: Blueprint, now }),
    ]);
    const saved = await Blueprint.findById(record._id).lean();
    assert.equal(saved.status, 'failed');
    assert.equal(results.reduce((sum, item) => sum + item.recovered, 0), 1);
  });
}
