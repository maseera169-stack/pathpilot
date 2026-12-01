import test from 'node:test';
import assert from 'node:assert/strict';
import { activeAgentExecutionConflict, isActiveAgentExecutionDuplicate } from '../utils/agentExecutionDuplicateError.js';

test('classifies the active execution partial-index collision as an already-running conflict', () => {
  const error = { code: 11000, keyPattern: { projectId: 1 }, keyValue: { projectId: 'p1' } };
  assert.equal(isActiveAgentExecutionDuplicate(error), true);
  const conflict = activeAgentExecutionConflict(error);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.code, 'ALREADY_RUNNING');
});

test('does not misclassify unrelated unique-index errors', () => {
  for (const error of [
    { code: 11000, keyPattern: { version: 1 } },
    { code: 11000, keyPattern: { projectId: 1, version: 1 } },
    { code: 11000, keyPattern: { studentId: 1 } },
    { code: 11001, keyPattern: { projectId: 1 } },
    new Error('not a Mongo duplicate'),
  ]) {
    assert.equal(isActiveAgentExecutionDuplicate(error), false);
    assert.equal(activeAgentExecutionConflict(error), null);
  }
});
