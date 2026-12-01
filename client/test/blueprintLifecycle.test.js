import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blueprintPollDelay,
  canGenerateBlueprint,
  isBlueprintInProgress,
  shouldRetryBlueprintRead,
} from '../src/services/blueprintLifecycle.js';

test('only pending and processing Blueprints are considered in progress', () => {
  assert.equal(isBlueprintInProgress('pending'), true);
  assert.equal(isBlueprintInProgress('processing'), true);
  assert.equal(isBlueprintInProgress('completed'), false);
  assert.equal(isBlueprintInProgress('needs_input'), false);
  assert.equal(isBlueprintInProgress('failed'), false);
});

test('poll delay backs off and is capped', () => {
  assert.equal(blueprintPollDelay(0), 2000);
  assert.equal(blueprintPollDelay(1), 3000);
  assert.equal(blueprintPollDelay(2), 5000);
  assert.equal(blueprintPollDelay(3), 8000);
  assert.equal(blueprintPollDelay(4), 10000);
  assert.equal(blueprintPollDelay(99), 10000);
});

test('read retry is limited to network, rate-limit and server errors', () => {
  assert.equal(shouldRetryBlueprintRead({ status: 0 }, 0), true);
  assert.equal(shouldRetryBlueprintRead({ status: 429 }, 1), true);
  assert.equal(shouldRetryBlueprintRead({ status: 503 }, 0), true);
  assert.equal(shouldRetryBlueprintRead({ status: 404 }, 0), false);
  assert.equal(shouldRetryBlueprintRead({ status: 401 }, 0), false);
  assert.equal(shouldRetryBlueprintRead({ status: 503 }, 2), false);
});

test('generation is blocked for drafts, planning gaps and active runs', () => {
  const project = { status: 'submitted', planningGaps: [] };
  assert.equal(canGenerateBlueprint(project, null), true);
  assert.equal(canGenerateBlueprint({ ...project, status: 'draft' }, null), false);
  assert.equal(canGenerateBlueprint({ ...project, planningGaps: ['team size'] }, null), false);
  assert.equal(canGenerateBlueprint(project, { status: 'processing' }), false);
  assert.equal(canGenerateBlueprint(project, null, true), false);
  assert.equal(canGenerateBlueprint(project, null, false, true), false);
});
