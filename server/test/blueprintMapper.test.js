import test from 'node:test';
import assert from 'node:assert/strict';
import { mapAgentResultsToBlueprintOutputs, BLUEPRINT_OUTPUT_KEYS } from '../services/blueprintMapper.js';

const results = () => ({
  feasibility: { agent: 'feasibility', output: { verdict: 'feasible', feasibilityScore: 82, summary: 'A sufficiently detailed feasibility summary.' }, gated: false },
  scope: { agent: 'scope', output: { scopeStatus: 'defined', mvpFeatures: [{ id: 'F1', name: 'Login' }] }, gated: false },
  techStack: { agent: 'techStack', output: { stackStatus: 'recommended', summary: 'A compatible stack.' }, gated: false },
  timeline: { agent: 'timeline', output: { weeks: [{ week: 1, tasks: [] }] }, gated: false },
});

test('maps all four completed agent outputs to the existing Blueprint output keys', () => {
  const mapped = mapAgentResultsToBlueprintOutputs(results());
  assert.deepEqual(Object.keys(mapped), BLUEPRINT_OUTPUT_KEYS);
  assert.equal(mapped.feasibility.verdict, 'feasible');
  assert.equal(mapped.scope.mvpFeatures[0].id, 'F1');
  assert.equal(mapped.techStack.stackStatus, 'recommended');
  assert.equal(mapped.timeline.weeks[0].week, 1);
});

test('returns cloned output data without mutating or sharing agent result objects', () => {
  const source = results();
  const mapped = mapAgentResultsToBlueprintOutputs(source);
  mapped.scope.mvpFeatures[0].name = 'Changed';
  assert.equal(source.scope.output.mvpFeatures[0].name, 'Login');
});

test('rejects missing agent results', () => {
  const source = results();
  delete source.timeline;
  assert.throws(() => mapAgentResultsToBlueprintOutputs(source), /timeline agent result is required/);
});

test('rejects a mismatched agent identifier', () => {
  const source = results();
  source.scope.agent = 'feasibility';
  assert.throws(() => mapAgentResultsToBlueprintOutputs(source), /unexpected agent identifier/);
});

test('rejects gated upstream results', () => {
  const source = results();
  source.scope.gated = true;
  assert.throws(() => mapAgentResultsToBlueprintOutputs(source), /scope agent result is gated/);
});

test('rejects a feasibility result that is not eligible for planning', () => {
  const source = results();
  source.feasibility.output.verdict = 'not_feasible';
  assert.throws(() => mapAgentResultsToBlueprintOutputs(source), /planning-eligible verdict/);
});

test('rejects a scope result that still needs clarification', () => {
  const source = results();
  source.scope.output.scopeStatus = 'not_defined';
  assert.throws(() => mapAgentResultsToBlueprintOutputs(source), /scopeStatus "defined"/);
});

test('rejects a Tech Stack that is not recommended', () => {
  const source = results();
  source.techStack.output.stackStatus = 'not_recommended';
  assert.throws(() => mapAgentResultsToBlueprintOutputs(source), /stackStatus "recommended"/);
});

test('rejects missing MVP feature coverage or timeline weeks', () => {
  const noMvp = results();
  noMvp.scope.output.mvpFeatures = [];
  assert.throws(() => mapAgentResultsToBlueprintOutputs(noMvp), /at least one MVP feature/);
  const noWeeks = results();
  noWeeks.timeline.output.weeks = [];
  assert.throws(() => mapAgentResultsToBlueprintOutputs(noWeeks), /at least one planned week/);
});
