// LOGIC TESTS (no database, no AI): the pure helpers of the Blueprint step runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveStatus, safeStepError } from '../services/blueprintStatus.js';
import { AiError } from '../services/aiService.js';
import { AgentInputError } from '../services/agentRunner.js';

const steps = (...s) => ['feasibility', 'scope', 'techStack', 'timeline'].map((agent, i) => ({ agent, status: s[i] || 'pending' }));

test('Blueprint status is derived from its steps; "completed" only when all four agents have finished', () => {
  assert.equal(deriveStatus(steps()), 'pending');
  assert.equal(deriveStatus(steps('completed', 'completed')), 'pending');           // Phase 2 slice: two of four done is not "completed"
  assert.equal(deriveStatus(steps('completed', 'processing')), 'processing');
  assert.equal(deriveStatus(steps('completed', 'failed')), 'failed');
  assert.equal(deriveStatus(steps('completed', 'completed', 'completed', 'completed')), 'completed');
  assert.equal(deriveStatus(steps('failed', 'processing')), 'failed');
  assert.equal(deriveStatus([]), 'pending');
});

test('stored step errors are safe: provider code + message only, no validator or internal detail', () => {
  const ai = new AiError('AI_BAD_OUTPUT', 'The Scope Definition Agent could not produce a valid result. Please try again.');
  ai.validationErrors = ['mvpFeatures: secret detail'];
  assert.deepEqual(safeStepError(ai), { code: 'AI_BAD_OUTPUT', message: 'The Scope Definition Agent could not produce a valid result. Please try again.' });
  const input = safeStepError(new AgentInputError('Scope Definition Agent', ['project.title: must not be empty']));
  assert.equal(input.code, 'AGENT_INPUT_INVALID'); assert.ok(!input.message.includes('project.title'));
  assert.deepEqual(safeStepError(new Error('boom: mongodb://user:pass@host')), { code: 'INTERNAL', message: 'This step failed unexpectedly. Please try again.' });
});
