// Agent 2 of 4: Scope Definition. Independent module: own prompt, input schema, output schema, validation and run().
// It consumes the VALIDATED output of the Feasibility Analysis Agent and never modifies that agent.
import { createCheck } from '../utils/schemaCheck.js';
import { buildProjectContext } from './context.js';
import { validate as validateFeasibility } from './feasibilityAgent.js';
import { SYSTEM, buildUser } from '../prompts/scope.js';
import { runAgent, AgentInputError } from '../services/agentRunner.js';

export const KEY = 'scope'; // matches Blueprint.BLUEPRINT_AGENTS and Blueprint.outputs.scope
export const NAME = 'Scope Definition Agent';
export const SCOPE_STATUSES = ['defined', 'needs_clarification', 'not_defined'];

// "The MVP should consume approximately 70% of the available time, leaving time for integration, testing and documentation."
export const MVP_TARGET_PERCENT = 70;
export const MVP_MIN_PERCENT = 60;
export const MVP_MAX_PERCENT = 80;
export const ITD_MIN_PERCENT = 15; // integration + testing + documentation
export const MIN_TOTAL_HOURS = 10; // below this no meaningful scope can be planned

// Hours the code computes from the real team capacity; the model is told these are authoritative.
export function timeBudget(team) {
  const total = team?.totalCapacityHours;
  if (!(total > 0)) return null;
  return {
    totalAvailableHours: total,
    targetMvpHours: Math.round((total * MVP_TARGET_PERCENT) / 100),
    mvpHoursMin: Math.ceil((total * MVP_MIN_PERCENT) / 100),
    mvpHoursMax: Math.floor((total * MVP_MAX_PERCENT) / 100),
    minIntegrationTestingDocsHours: Math.ceil((total * ITD_MIN_PERCENT) / 100),
  };
}

// Real student + project (the same context the Feasibility agent saw) + the validated feasibility result.
export const inputFromSnapshot = (snapshot, feasibility) => ({ ...snapshot, timeBudget: timeBudget(snapshot.team), feasibility });
export function buildInput(student, project, feasibility) {
  return inputFromSnapshot(buildProjectContext(student, project), feasibility);
}

// ---- input schema -------------------------------------------------------------------------------------------------
export function checkInput(input) {
  const c = createCheck();
  const p = c.obj('project', input?.project);
  c.str('project.title', p.title, { max: 200 });
  c.str('project.description', p.description, { max: 5000 });
  c.str('project.problemStatement', p.problemStatement, { max: 5000 });
  c.enumOf('project.projectType', p.projectType, ['individual', 'team']);
  const t = c.obj('team', input?.team);
  c.list('team.members', t.members, (m, path) => c.str(`${path}.memberId`, m?.memberId, { max: 10 }), { min: 1, max: 12 });
  for (const k of ['weeklyCapacityHours', 'totalWeeks', 'totalCapacityHours']) {
    if (!Number.isFinite(t[k])) c.err(`team.${k}`, 'must be a number');
    else if (t[k] < 0) c.err(`team.${k}`, 'must not be negative');
  }
  if (typeof t.capacityKnown !== 'boolean') c.err('team.capacityKnown', 'must be true or false');
  if (!Array.isArray(t.planningGaps)) c.err('team.planningGaps', 'must be an array');

  // Do not trust a caller-supplied capacity or budget. Both must agree with the Stage 1 team figures;
  // otherwise the model could be given an inflated budget and return a scope the real team cannot finish.
  if (Number.isFinite(t.weeklyCapacityHours) && Number.isFinite(t.totalWeeks) && Number.isFinite(t.totalCapacityHours)) {
    const expectedTotal = t.weeklyCapacityHours * t.totalWeeks;
    if (t.totalCapacityHours !== expectedTotal)
      c.err('team.totalCapacityHours', `must equal weeklyCapacityHours × totalWeeks (${expectedTotal})`);
    const expectedKnown = t.totalWeeks > 0 && t.weeklyCapacityHours > 0;
    if (typeof t.capacityKnown === 'boolean' && t.capacityKnown !== expectedKnown)
      c.err('team.capacityKnown', `must be ${expectedKnown} based on the available weeks and weekly capacity`);
    const expectedBudget = timeBudget({ totalCapacityHours: expectedTotal });
    if (JSON.stringify(input?.timeBudget ?? null) !== JSON.stringify(expectedBudget))
      c.err('timeBudget', 'must exactly match the budget calculated from the Stage 1 team capacity');
  }
  c.obj('academic', input?.academic);

  // The Scope agent must receive a genuinely VALID feasibility result: re-validate it with the Feasibility agent's own rules.
  if (!input?.feasibility || typeof input.feasibility !== 'object') c.err('feasibility', 'the validated feasibility result is required');
  else for (const e of validateFeasibility(input.feasibility, input).errors) c.errors.push(`feasibility.${e}`);
  return c.errors;
}

// ---- what the Scope agent does for each feasibility verdict --------------------------------------------------------
// define  : call the LLM and produce a scope (feasible, feasible_with_changes)
// clarify : do NOT define a scope - it would mean inventing requirements (too_vague, or the time budget is unknown/too small)
// decline : do NOT define a scope - it would mislead the student (not_feasible)
export function scopeMode(input) {
  const verdict = input.feasibility.verdict;
  if (verdict === 'not_feasible') return { mode: 'decline' };
  if (verdict === 'too_vague') return { mode: 'clarify', cause: 'vague' };
  if (!input.team.capacityKnown) return { mode: 'clarify', cause: 'capacity' };
  if (input.team.totalCapacityHours < MIN_TOTAL_HOURS) return { mode: 'clarify', cause: 'tiny' };
  return { mode: 'define' };
}

const GAP_QUESTIONS = {
  'total weeks': 'How many weeks do you have to complete this project?',
  'your hours per week': 'How many hours per week can you personally work on it?',
  'at least one teammate': 'Who else is on the team, and how many hours per week can each teammate contribute?',
};

const SECTIONS = ['projectObjective', 'problemStatement', 'targetUsers', 'mvpFeatures', 'stretchFeatures', 'outOfScope', 'successCriteria', 'assumptions', 'constraints', 'timeAllocation', 'feasibilityAlignment'];
const basedOn = (f) => ({ feasibilityVerdict: f.verdict, feasibilityScore: f.feasibilityScore });
const sectionsNull = () => Object.fromEntries(SECTIONS.map((k) => [k, null]));

// Deterministic result for the "do not define a scope" cases. Built by code from the validated feasibility result
// and the team's real planning gaps. No LLM is called, so nothing here can be an invented requirement.
export function gateOutput(input, { mode, cause }) {
  const f = input.feasibility;
  const out = { scopeStatus: null, aiGenerated: false, basedOn: basedOn(f), explanation: '', clarifyingQuestions: [], suggestedDirection: null, blockingConcerns: [], ...sectionsNull() };
  if (mode === 'decline') {
    out.scopeStatus = 'not_defined';
    out.explanation = `The feasibility analysis concluded that this project is not feasible as described, so no implementation scope was defined (a scope would mislead you into planning work the team cannot finish). Feasibility summary: ${f.summary}`;
    out.suggestedDirection = f.reducedMvp; // quoted from the feasibility analysis; it is NOT a defined scope
    out.blockingConcerns = f.concerns.filter((x) => x.severity === 'high').map((x) => ({ area: x.area, description: x.description }));
    return out;
  }
  out.scopeStatus = 'needs_clarification';
  if (cause === 'vague') {
    out.explanation = 'The feasibility analysis found the idea too vague to judge, so no scope was defined: doing so now would mean inventing requirements. Answer the questions below, update the project, and run the analysis again.';
    out.clarifyingQuestions = [...f.clarifyingQuestions];
  } else if (cause === 'capacity') {
    out.explanation = 'The project\'s time budget is incomplete, so a scope with hour estimates cannot be defined yet. Fill in the missing planning details and run the analysis again.';
    out.clarifyingQuestions = input.team.planningGaps.map((g) => GAP_QUESTIONS[g] || `Please provide: ${g}.`);
  } else {
    out.explanation = `Your team has only ${input.team.totalCapacityHours} working hours in total, which is too little to define a meaningful scope (at least ${MIN_TOTAL_HOURS} hours are needed).`;
    out.clarifyingQuestions = ['Can you increase the number of weeks or the weekly hours for this project?'];
  }
  return out;
}

// ---- output schema + deterministic consistency checks -----------------------------------------------------------
const STOP = new Set(['that', 'with', 'from', 'this', 'will', 'into', 'have', 'been', 'their', 'there', 'which', 'would', 'about', 'using', 'based', 'system', 'application', 'platform', 'student', 'students', 'users', 'user', 'project', 'build', 'create', 'provide', 'allow', 'allows', 'where', 'while', 'every', 'each', 'also', 'more', 'than', 'they', 'them', 'well', 'such', 'only', 'help', 'helps', 'make', 'makes', 'working', 'working', 'prototype', 'demonstrable']);
const words = (s) => (String(s || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 4 && !STOP.has(w));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function validate(raw, input) {
  const c = createCheck();
  const r = c.obj('output', raw);
  const budget = input?.timeBudget;
  const f = input?.feasibility;

  const targetUsers = c.list('targetUsers', r.targetUsers, (x, p) => {
    const o = c.obj(p, x);
    return { role: c.str(`${p}.role`, o.role, { min: 3, max: 100 }), needs: c.str(`${p}.needs`, o.needs, { min: 10, max: 400 }) };
  }, { min: 1, max: 5 });

  const feature = (prefix, withRationale) => (x, p) => {
    const o = c.obj(p, x);
    const id = c.str(`${p}.id`, o.id, { max: 5 });
    if (id && !new RegExp(`^${prefix}\\d{1,2}$`).test(id)) c.err(`${p}.id`, `must look like ${prefix}1, ${prefix}2, ...`);
    const item = { id, name: c.str(`${p}.name`, o.name, { min: 3, max: 100 }), description: c.str(`${p}.description`, o.description, { min: 15, max: 500 }) };
    if (withRationale) item.rationale = c.str(`${p}.rationale`, o.rationale, { min: 10, max: 300 });
    item.estimatedHours = c.int(`${p}.estimatedHours`, o.estimatedHours, { min: 1, max: 200 });
    return item;
  };
  const mvpFeatures = c.list('mvpFeatures', r.mvpFeatures, feature('M', true), { min: 3, max: 8 });
  const stretchFeatures = c.list('stretchFeatures', r.stretchFeatures, feature('S', false), { min: 1, max: 5 });

  const outOfScope = c.list('outOfScope', r.outOfScope, (x, p) => {
    const o = c.obj(p, x);
    return { item: c.str(`${p}.item`, o.item, { min: 3, max: 150 }), reason: c.str(`${p}.reason`, o.reason, { min: 10, max: 300 }) };
  }, { min: 2, max: 8 });

  const successCriteria = c.list('successCriteria', r.successCriteria, (x, p) => {
    const o = c.obj(p, x);
    const target = c.str(`${p}.target`, o.target, { min: 2, max: 200 });
    if (target && !/\d/.test(target)) c.err(`${p}.target`, 'must be measurable: include a concrete number or threshold');
    return { criterion: c.str(`${p}.criterion`, o.criterion, { min: 10, max: 300 }), metric: c.str(`${p}.metric`, o.metric, { min: 5, max: 300 }), target };
  }, { min: 3, max: 8 });

  const value = {
    scopeStatus: 'defined', aiGenerated: true, basedOn: f ? basedOn(f) : null, explanation: null, clarifyingQuestions: [], suggestedDirection: null, blockingConcerns: [],
    projectObjective: c.str('projectObjective', r.projectObjective, { min: 20, max: 500 }),
    problemStatement: c.str('problemStatement', r.problemStatement, { min: 20, max: 1000 }),
    targetUsers, mvpFeatures, stretchFeatures, outOfScope, successCriteria,
    assumptions: c.strList('assumptions', r.assumptions, { min: 1, max: 8, itemMin: 10, itemMax: 300 }),
    constraints: c.strList('constraints', r.constraints, { min: 1, max: 8, itemMin: 10, itemMax: 300 }),
  };

  // time allocation: the model supplies only integration/testing/docs hours; MVP and stretch hours are SUMMED BY CODE
  const ta = c.obj('timeAllocation', r.timeAllocation);
  const itd = c.int('timeAllocation.integrationTestingDocsHours', ta.integrationTestingDocsHours, { min: 1, max: 5000 });
  const notes = c.str('timeAllocation.notes', ta.notes, { min: 10, max: 500 });

  const fa = c.obj('feasibilityAlignment', r.feasibilityAlignment);
  const verdictUsed = c.enumOf('feasibilityAlignment.verdictUsed', fa.verdictUsed, ['feasible', 'feasible_with_changes']);
  const howApplied = c.str('feasibilityAlignment.howApplied', fa.howApplied, { min: 20, max: 600 });
  const incorporatedChanges = c.strList('feasibilityAlignment.incorporatedChanges', fa.incorporatedChanges, { max: 8, itemMin: 5 });
  value.feasibilityAlignment = { verdictUsed, howApplied, incorporatedChanges };

  // ---- cross-field rules (run only when the fields they depend on are individually valid) ----
  if (f && verdictUsed && verdictUsed !== f.verdict) c.err('feasibilityAlignment.verdictUsed', `must equal the verdict of the feasibility assessment ("${f.verdict}")`);
  if (f?.verdict === 'feasible_with_changes' && Array.isArray(fa.incorporatedChanges) && incorporatedChanges.length < 1)
    c.err('feasibilityAlignment.incorporatedChanges', 'the feasibility verdict was "feasible_with_changes": list at least 1 suggested change that you applied to the scope');

  const hours = (list) => (list.length && list.every((x) => Number.isInteger(x.estimatedHours)) ? list.reduce((s, x) => s + x.estimatedHours, 0) : null);
  const mvpHours = hours(mvpFeatures), stretchHours = hours(stretchFeatures);
  if (budget && mvpHours !== null) {
    const total = budget.totalAvailableHours;
    const pct = Math.round((mvpHours / total) * 1000) / 10;
    if (mvpHours < budget.mvpHoursMin || mvpHours > budget.mvpHoursMax)
      c.err('mvpFeatures', `the MVP estimates add up to ${mvpHours} h (${pct}% of the ${total} h available); they must total between ${budget.mvpHoursMin} and ${budget.mvpHoursMax} h (about ${MVP_TARGET_PERCENT}%, target ${budget.targetMvpHours} h): adjust the features or their estimates`);
    if (itd !== null && itd < budget.minIntegrationTestingDocsHours)
      c.err('timeAllocation.integrationTestingDocsHours', `must be at least ${budget.minIntegrationTestingDocsHours} h (${ITD_MIN_PERCENT}% of the available time) for integration, testing and documentation`);
    if (itd !== null && stretchHours !== null && mvpHours + itd + stretchHours > total)
      c.err('timeAllocation', `MVP (${mvpHours} h) + integration/testing/docs (${itd} h) + stretch (${stretchHours} h) = ${mvpHours + itd + stretchHours} h, which exceeds the ${total} h available: reduce the stretch estimates`);
    if (itd !== null && stretchHours !== null) {
      value.timeAllocation = { totalAvailableHours: total, mvpHours, mvpPercent: pct, integrationTestingDocsHours: itd, integrationTestingDocsPercent: Math.round((itd / total) * 1000) / 10, stretchHours, reserveHours: total - mvpHours - itd, notes, computedBySystem: true };
    }
  }
  if (!value.timeAllocation) value.timeAllocation = { notes, integrationTestingDocsHours: itd };

  // a feature belongs to exactly one list
  const seen = new Map();
  const note = (bucket, label) => { const k = norm(label); if (!k) return; if (seen.has(k) && seen.get(k) !== bucket) c.err(bucket, `"${label}" also appears in ${seen.get(k)}; each feature belongs to exactly one list`); else seen.set(k, bucket); };
  mvpFeatures.forEach((x) => note('mvpFeatures', x.name));
  stretchFeatures.forEach((x) => note('stretchFeatures', x.name));
  outOfScope.forEach((x) => note('outOfScope', x.item));
  for (const [path, list] of [['mvpFeatures', mvpFeatures], ['stretchFeatures', stretchFeatures]]) {
    const ids = new Set();
    for (const x of list) { if (x.id && ids.has(x.id)) c.err(path, `duplicate id ${x.id}`); ids.add(x.id); }
  }

  // reject generic scope text: it must share vocabulary with the project's own title, domain, problem and technologies
  const terms = new Set([...words(input?.project?.title), ...words(input?.project?.domain), ...words(input?.project?.description), ...words(input?.project?.problemStatement), ...(input?.project?.preferredTechnologies || []).flatMap(words)]);
  if (terms.size >= 4 && mvpFeatures.length && value.projectObjective) {
    const scopeWords = new Set([value.projectObjective, value.problemStatement, ...mvpFeatures.flatMap((x) => [x.name, x.description]), ...successCriteria.flatMap((x) => [x.criterion, x.metric])].flatMap(words));
    const overlap = [...terms].filter((t) => scopeWords.has(t)).length;
    if (overlap < Math.min(3, Math.floor(terms.size / 2)))
      c.err('mvpFeatures', 'the scope is too generic: it must refer to this project\'s own subject (its title, domain, problem and technologies) instead of advice that could fit any project');
  }

  return { value: c.errors.length ? null : value, errors: c.errors };
}

export const buildPrompt = (input) => ({ system: SYSTEM, user: buildUser(input) });

/**
 * Runs the agent. Input comes from buildInput(student, project, feasibilityOutput).
 * Resolves with { agent, output, model, provider, attempts, invalidOutputs, gated }.
 * - gated:false -> the LLM defined the scope (genuine provider call, validated, with corrective retries)
 * - gated:true  -> code declined to define a scope (too vague / not feasible / unknown budget): no LLM call was made
 */
export async function run(input, opts = {}) {
  const errors = checkInput(input);
  if (errors.length) throw new AgentInputError(NAME, errors);
  const decision = scopeMode(input);
  if (decision.mode !== 'define') {
    return { agent: KEY, output: gateOutput(input, decision), model: null, provider: null, attempts: 0, invalidOutputs: 0, gated: true };
  }
  const result = await runAgent({ KEY, NAME, buildPrompt, validate, checkInput }, input, opts);
  return { ...result, gated: false };
}
