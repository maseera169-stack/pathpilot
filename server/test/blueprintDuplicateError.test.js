import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyBlueprintDuplicate } from '../utils/blueprintDuplicateError.js';

test('classifies the active Blueprint partial unique index separately', () => {
  assert.equal(classifyBlueprintDuplicate({ code: 11000, keyPattern: { projectId: 1 } }), 'active-run');
});

test('classifies the project/version unique index as a version collision', () => {
  assert.equal(classifyBlueprintDuplicate({ code: 11000, keyPattern: { projectId: 1, version: 1 } }), 'version');
});

test('classifies named indexes when a MongoDB driver omits keyPattern', () => {
  assert.equal(classifyBlueprintDuplicate({ code: 11000, message: 'E11000 index: one_active_blueprint_per_project dup key' }), 'active-run');
  assert.equal(classifyBlueprintDuplicate({ code: 11000, message: 'E11000 index: unique_blueprint_project_version dup key' }), 'version');
});

test('supports legacy duplicate errors without index metadata as bounded retries', () => {
  assert.equal(classifyBlueprintDuplicate({ code: 11000 }), 'unknown-duplicate');
});

test('does not classify unrelated duplicate indexes as Blueprint version collisions', () => {
  assert.equal(classifyBlueprintDuplicate({ code: 11000, keyPattern: { studentId: 1 } }), null);
});

test('returns null for non-duplicate errors', () => {
  assert.equal(classifyBlueprintDuplicate({ code: 'ECONNRESET' }), null);
});
