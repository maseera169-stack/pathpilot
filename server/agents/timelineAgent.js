// Agent 4 of 4: Milestone and Timeline Planning. Independent module following the other three agents.
//
// STAGE 3.4A (foundation): input preparation, upstream verification, output schema and deterministic validation.
// STAGE 3.4B (execution): prompt (prompts/timeline.js), buildPrompt, run() through the shared agentRunner (schema validation and
//   corrective retries). The agent never calls a provider itself: the runner reaches aiService.
// NOT here yet: database persistence, Blueprint orchestration.
//
// The agent consumes the VALIDATED outputs of the Feasibility, Scope and Tech Stack agents and never modifies those agents.
import { createCheck } from '../utils/schemaCheck.js';
import { buildProjectContext } from './context.js';
import { timeBudget, scopeMode } from './scopeAgent.js';
import * as techStackAgent from './techStackAgent.js';
import { runAgent, AgentInputError } from '../services/agentRunner.js';
import { SYSTEM, buildUser } from '../prompts/timeline.js';

export const KEY = 'timeline'; // matches Blueprint.BLUEPRINT_AGENTS and the storage slot Blueprint.outputs.timeline
export const NAME = 'Milestone and Timeline Planning Agent';

// Must equal TASK_CATEGORIES in models/Task.js (a test checks it). Agents do not import database models.
export const CATEGORIES = ['planning', 'learning', 'design', 'development', 'integration', 'testing', 'documentation', 'review'];
export const ITD_CATEGORIES = ['integration', 'testing', 'documentation'];
const BUILD_CATEGORIES = ['design', 'development', 'integration']; // work that counts towards building a feature

export const TIMELINE_LIMITS = {
  maxWeeks: 52,                 // Task.week maximum
  minTaskHours: 0.5,            // Task.estimatedHours minimum
  maxTaskHours: 80,             // Task.estimatedHours maximum
  maxTasksPerWeek: 12,
  maxDependencies: 8,
  maxFeatureRefs: 4,
  minFeatureEffortShare: 0.5,   // each MVP feature gets at least this share of its scope estimate
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sum = (list) => list.reduce((s, x) => s + x, 0);
const round1 = (n) => Math.round(n * 10) / 10;
const canon = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));

// ---- input structure ----------------------------------------------------------------------------------------------
// The planning facts a timeline must respect, computed by CODE from the team, the validated scope and the validated stack.
export function timelineConstraints(team, scope, techStack) {
  const members = Array.isArray(team?.members) ? team.members : [];
  const mvp = Array.isArray(scope?.mvpFeatures) ? scope.mvpFeatures : [];
  return {
    totalWeeks: team?.totalWeeks ?? null,
    weeklyCapacityHours: team?.weeklyCapacityHours ?? null,
    totalAvailableHours: team?.totalCapacityHours ?? null,
    members: members.map((m) => ({ memberId: m.memberId, hoursPerWeek: m.hoursPerWeek })),
    mvpFeatures: mvp.map((f) => ({ id: f.id, name: f.name, estimatedHours: f.estimatedHours })),
    mvpHours: scope?.timeAllocation?.mvpHours ?? null,
    plannedIntegrationTestingDocsHours: scope?.timeAllocation?.integrationTestingDocsHours ?? null, // the scope's plan (guidance)
    minIntegrationTestingDocsHours: timeBudget(team)?.minIntegrationTestingDocsHours ?? null,      // the enforced minimum
    estimatedLearningHours: techStack?.skillSummary?.totalEstimatedLearningHours ?? null,
  };
}

// snapshot = the stored context (Blueprint.inputSnapshot); the other three = the stored, validated outputs of agents 1-3.
export const inputFromSnapshot = (snapshot, feasibility, scope, techStack) => ({
  ...techStackAgent.inputFromSnapshot(snapshot, feasibility, scope), // adds skillInventory and planningConstraints
  techStack,
  timelineConstraints: timelineConstraints(snapshot?.team, scope, techStack),
});
export function buildInput(student, project, feasibility, scope, techStack) {
  return inputFromSnapshot(buildProjectContext(student, project), feasibility, scope, techStack);
}

// ---- upstream verification ------------------------------------------------------------------------------------------
// A stored Tech Stack result is re-checked by the Tech Stack agent's own validator: turn it back into the answer shape,
// validate it, and require the result to be identical. This also catches edited summaries, levels or extra fields.
function asAnswer(stack) {
  const copy = structuredClone(stack);
  for (const l of techStackAgent.LAYERS) {
    const p = copy[l]?.primary;
    if (p && Array.isArray(p.matchedSkills)) p.matchedSkills = p.matchedSkills.map((m) => ({ skill: m?.skill, memberIds: Array.isArray(m?.holders) ? m.holders.map((h) => h?.memberId) : [] }));
  }
  return copy;
}

function teamErrors(team) {
  const errors = [];
  if (!team.capacityKnown) errors.push('team.capacityKnown: weeks and weekly hours must be known to plan a timeline');
  if (!Number.isInteger(team.totalWeeks) || team.totalWeeks < 1 || team.totalWeeks > TIMELINE_LIMITS.maxWeeks) errors.push(`team.totalWeeks: must be a whole number from 1 to ${TIMELINE_LIMITS.maxWeeks}`);
  const ids = team.members.map((m) => m.memberId);
  if (new Set(ids).size !== ids.length) errors.push('team.members: member ids must be unique');
  if (team.members.some((m) => !Number.isFinite(m.hoursPerWeek) || m.hoursPerWeek < 0)) errors.push('team.members: every member needs a number of hours per week (0 or more)');
  else if (sum(team.members.map((m) => m.hoursPerWeek)) !== team.weeklyCapacityHours) errors.push('team.weeklyCapacityHours: does not equal the sum of the members\' weekly hours');
  if (team.weeklyCapacityHours * team.totalWeeks !== team.totalCapacityHours) errors.push('team.totalCapacityHours: does not equal weekly capacity times total weeks');
  return errors;
}

// The upstream validators assume a well-formed stored context and can throw on a corrupted one (for example a member's
// skills that are not a list). That is still just an invalid input, so it is reported instead of crashing the caller.
export function checkInput(input) {
  try { return inputProblems(input); } catch { return ['input: the stored project or team data is malformed and could not be verified']; }
}

function inputProblems(input) {
  if (!isObj(input)) return ['input: must be an object'];
  const stack = input.techStack;
  if (!isObj(stack)) return ['techStack: the validated Tech Stack result is required'];
  if (stack.stackStatus === 'not_recommended') return ['techStack: stackStatus is "not_recommended": there is no technology stack, so a timeline cannot be planned'];
  if (stack.stackStatus !== 'recommended') return ['techStack: stackStatus must be "recommended"'];

  // project, team, feasibility, scope and the derived blocks: the Tech Stack agent's input check already verifies them all
  const errors = techStackAgent.checkInput(input);
  if (errors.length) return errors;
  errors.push(...teamErrors(input.team));
  if (errors.length) return errors;
  if (scopeMode({ ...input, timeBudget: timeBudget(input.team) }).mode !== 'define') return ['scope: is not a result the Scope agent can produce for this feasibility result and team (forged or stale)'];

  const checked = techStackAgent.validate(asAnswer(stack), input);
  if (checked.errors.length) return checked.errors.map((e) => `techStack.${e}`);
  if (canon(checked.value) !== canon(stack)) return ['techStack: differs from what the Tech Stack agent produces for this project (edited or stale); run that agent again'];

  if (canon(input.timelineConstraints) !== canon(timelineConstraints(input.team, input.scope, stack)))
    errors.push('timelineConstraints: must be computed from the team, scope and stack (build the input with buildInput / inputFromSnapshot)');
  return errors;
}

// ---- dependency cycles ----------------------------------------------------------------------------------------------
// Returns one cycle as a list of task keys (first = last), or null. Iterative, so a long chain cannot overflow the stack.
export function findCycle(tasks) {
  const graph = new Map(tasks.map((t) => [t.taskKey, t.dependsOn]));
  const done = new Set();
  for (const start of graph.keys()) {
    if (done.has(start)) continue;
    const path = [{ key: start, next: 0 }];
    const onPath = new Set([start]);
    while (path.length) {
      const top = path[path.length - 1];
      const dep = graph.get(top.key)[top.next++];
      if (dep === undefined) { path.pop(); onPath.delete(top.key); done.add(top.key); continue; }
      if (onPath.has(dep)) { const keys = path.map((p) => p.key); return [...keys.slice(keys.indexOf(dep)), dep]; }
      if (graph.has(dep) && !done.has(dep)) { path.push({ key: dep, next: 0 }); onPath.add(dep); }
    }
  }
  return null;
}

// ---- output schema + deterministic consistency checks ---------------------------------------------------------------
export function validate(raw, input) {
  // Never judge (or accept) a timeline against unverified information.
  const inputErrors = checkInput(input);
  if (inputErrors.length) return { value: null, errors: inputErrors.map((e) => `input.${e}`) };

  const L = TIMELINE_LIMITS;
  const c = createCheck();
  const r = c.obj('output', raw);
  const plan = input.timelineConstraints;
  const mvpIds = plan.mvpFeatures.map((f) => f.id);
  const memberIds = plan.members.map((m) => m.memberId);
  const keyList = (path, v, max, min = 0) => c.strList(path, v, { min, max, itemMin: 2, itemMax: 20 });
  const noRepeat = (path, list) => { if (new Set(list).size !== list.length) c.err(path, 'must not contain the same value twice'); };

  const summary = c.str('summary', r.summary, { min: 30, max: 800 });

  const task = (week) => (x, p) => {
    const o = c.obj(p, x);
    const taskKey = c.str(`${p}.taskKey`, o.taskKey, { max: 20 });
    const validKey = /^T\d{2,3}$/.test(taskKey);
    if (taskKey && !validKey) c.err(`${p}.taskKey`, 'must look like T01, T02, ...');
    const category = c.enumOf(`${p}.category`, o.category, CATEGORIES);
    const assigneeMemberId = c.str(`${p}.assigneeMemberId`, o.assigneeMemberId, { max: 10 });
    if (assigneeMemberId && !memberIds.includes(assigneeMemberId)) c.err(`${p}.assigneeMemberId`, `must be a real team member (${memberIds.join(', ')})`);
    let estimatedHours = o.estimatedHours;
    if (!Number.isFinite(estimatedHours) || estimatedHours < L.minTaskHours || estimatedHours > L.maxTaskHours || !Number.isInteger(estimatedHours * 2)) {
      c.err(`${p}.estimatedHours`, `must be a number from ${L.minTaskHours} to ${L.maxTaskHours} in steps of 0.5 (not a string)`);
      estimatedHours = null;
    }
    const dependsOn = keyList(`${p}.dependsOn`, o.dependsOn, L.maxDependencies);
    noRepeat(`${p}.dependsOn`, dependsOn);
    const relatedFeatureIds = c.strList(`${p}.relatedFeatureIds`, o.relatedFeatureIds, { max: L.maxFeatureRefs, itemMin: 2, itemMax: 5 });
    noRepeat(`${p}.relatedFeatureIds`, relatedFeatureIds);
    if (relatedFeatureIds.some((id) => !mvpIds.includes(id))) c.err(`${p}.relatedFeatureIds`, `may only contain MVP feature ids from the scope (${mvpIds.join(', ')})`);
    if (category === 'development' && Array.isArray(o.relatedFeatureIds) && !relatedFeatureIds.length) c.err(`${p}.relatedFeatureIds`, 'a development task must name the MVP feature it builds');
    return {
      taskKey: validKey ? taskKey : '', week,
      title: c.str(`${p}.title`, o.title, { min: 3, max: 150 }),
      description: c.str(`${p}.description`, o.description, { min: 15, max: 1000 }),
      phase: c.str(`${p}.phase`, o.phase, { min: 2, max: 80 }),
      category, assigneeMemberId, estimatedHours, dependsOn, relatedFeatureIds,
      deliverable: c.str(`${p}.deliverable`, o.deliverable, { min: 5, max: 300 }),
      path: p,
    };
  };

  // exactly one entry for every week of the project, in order, each with work in it
  const weeks = c.list('weeks', r.weeks, (x, p) => {
    const o = c.obj(p, x);
    const week = c.int(`${p}.week`, o.week, { min: 1, max: plan.totalWeeks });
    return { week, objective: c.str(`${p}.objective`, o.objective, { min: 10, max: 300 }), tasks: c.list(`${p}.tasks`, o.tasks, task(week), { min: 1, max: L.maxTasksPerWeek }) };
  }, { min: 1, max: L.maxWeeks });
  if (Array.isArray(r.weeks) && (r.weeks.length !== plan.totalWeeks || weeks.some((w, i) => w.week !== i + 1)))
    c.err('weeks', `must contain every week from 1 to ${plan.totalWeeks} exactly once, in order`);

  const tasks = weeks.flatMap((w) => w.tasks);
  const byKey = new Map();
  for (const t of tasks) {
    if (!t.taskKey) continue;
    if (byKey.has(t.taskKey)) c.err(`${t.path}.taskKey`, `duplicate task key ${t.taskKey}`); else byKey.set(t.taskKey, t);
  }

  // dependencies: they exist, are not the task itself, are not scheduled later, and never form a circle
  for (const t of tasks) {
    for (const d of t.dependsOn) {
      const dep = byKey.get(d);
      if (!dep) c.err(`${t.path}.dependsOn`, 'refers to a task key that does not exist in this timeline');
      else if (d === t.taskKey) c.err(`${t.path}.dependsOn`, 'a task cannot depend on itself');
      else if (dep.week > t.week) c.err(`${t.path}.dependsOn`, `depends on ${d}, which is scheduled in a later week`);
    }
  }
  const cycle = findCycle([...byKey.values()].map((t) => ({ taskKey: t.taskKey, dependsOn: t.dependsOn.filter((d) => d !== t.taskKey) })));
  if (cycle) c.err('dependencies', `circular dependency: ${cycle.join(' -> ')}`);

  // effort checks only make sense when every task has valid hours
  if (tasks.length && tasks.every((t) => t.estimatedHours !== null)) {
    const hours = (list) => sum(list.map((t) => t.estimatedHours));
    const total = hours(tasks);
    if (total > plan.totalAvailableHours) c.err('weeks', `the tasks add up to ${total} h, more than the ${plan.totalAvailableHours} h the team has`);
    for (const w of weeks) {
      const h = hours(w.tasks);
      if (h > plan.weeklyCapacityHours) c.err('weeks', `week ${w.week} has ${h} h of work, more than the weekly capacity of ${plan.weeklyCapacityHours} h`);
      for (const m of plan.members) {
        const mine = hours(w.tasks.filter((t) => t.assigneeMemberId === m.memberId));
        if (mine > m.hoursPerWeek) c.err('weeks', `week ${w.week}: ${m.memberId} has ${mine} h of work but only ${m.hoursPerWeek} h per week`);
      }
    }
    // every MVP feature is developed, with a believable share of its estimated effort
    for (const f of plan.mvpFeatures) {
      const refs = tasks.filter((t) => t.relatedFeatureIds.includes(f.id));
      if (!refs.some((t) => t.category === 'development')) { c.err('mvpCoverage', `MVP feature ${f.id} has no development task`); continue; }
      // a task naming several features is split equally between them, so its hours are counted only once
      const effort = sum(refs.filter((t) => BUILD_CATEGORIES.includes(t.category)).map((t) => t.estimatedHours / t.relatedFeatureIds.length));
      const needed = f.estimatedHours * L.minFeatureEffortShare;
      if (effort + 1e-9 < needed) c.err('mvpCoverage', `MVP feature ${f.id} gets ${round1(effort)} h of design, development and integration work; at least ${round1(needed)} h are needed (its estimate is ${f.estimatedHours} h)`);
    }
    const itd = hours(tasks.filter((t) => ITD_CATEGORIES.includes(t.category)));
    if (itd < plan.minIntegrationTestingDocsHours) c.err('integrationTestingDocs', `integration, testing and documentation tasks add up to ${itd} h; at least ${plan.minIntegrationTestingDocsHours} h are required`);
  }
  for (const cat of ITD_CATEGORIES) if (tasks.length && !tasks.some((t) => t.category === cat)) c.err('integrationTestingDocs', `at least one "${cat}" task is required`);
  // a feature cannot be integrated or tested before its development has started
  for (const t of tasks.filter((x) => x.category === 'integration' || x.category === 'testing')) {
    for (const id of t.relatedFeatureIds.filter((x) => mvpIds.includes(x))) {
      const starts = tasks.filter((x) => x.category === 'development' && x.relatedFeatureIds.includes(id)).map((x) => x.week);
      if (starts.length && t.week < Math.min(...starts)) c.err(`${t.path}.relatedFeatureIds`, `${t.category} of ${id} is scheduled before its development starts`);
    }
  }

  let previousWeek = 0;
  const milestoneIds = [];
  const milestones = c.list('milestones', r.milestones, (x, p) => {
    const o = c.obj(p, x);
    const id = c.str(`${p}.id`, o.id, { max: 5 });
    if (id && !/^MS\d{1,2}$/.test(id)) c.err(`${p}.id`, 'must look like MS1, MS2, ...');
    milestoneIds.push(id);
    const week = c.int(`${p}.week`, o.week, { min: 1, max: plan.totalWeeks });
    if (week !== null) { if (week < previousWeek) c.err(`${p}.week`, 'milestones must be listed in week order'); previousWeek = week; }
    const taskKeys = keyList(`${p}.taskKeys`, o.taskKeys, 40, 1);
    noRepeat(`${p}.taskKeys`, taskKeys);
    for (const k of taskKeys) {
      const t = byKey.get(k);
      if (!t) c.err(`${p}.taskKeys`, 'refers to a task key that does not exist in this timeline');
      else if (week !== null && t.week > week) c.err(`${p}.taskKeys`, `includes ${k}, which is scheduled after the milestone week`);
    }
    return { id, name: c.str(`${p}.name`, o.name, { min: 3, max: 150 }), week, taskKeys, completionCriteria: c.strList(`${p}.completionCriteria`, o.completionCriteria, { min: 1, max: 5, itemMin: 10, itemMax: 300 }) };
  }, { min: 1, max: 12 });
  noRepeat('milestones', milestoneIds.filter(Boolean));
  const completionCriteria = c.strList('completionCriteria', r.completionCriteria, { min: 2, max: 8, itemMin: 10, itemMax: 300 });

  if (c.errors.length) return { value: null, errors: c.errors };

  // ---- derived by CODE after validation ----
  const clean = weeks.map((w) => ({ week: w.week, objective: w.objective, plannedHours: sum(w.tasks.map((t) => t.estimatedHours)), tasks: w.tasks.map(({ path, ...t }) => t) }));
  const all = clean.flatMap((w) => w.tasks);
  const hoursWhere = (test) => sum(all.filter(test).map((t) => t.estimatedHours));
  return {
    value: {
      aiGenerated: true,
      basedOn: { feasibilityVerdict: input.feasibility.verdict, scopeStatus: input.scope.scopeStatus, stackStatus: input.techStack.stackStatus, mvpFeatureCount: mvpIds.length },
      summary,
      projectDurationWeeks: plan.totalWeeks,
      totalAvailableHours: plan.totalAvailableHours,
      weeks: clean,
      milestones,
      completionCriteria,
      effortSummary: {
        totalPlannedHours: hoursWhere(() => true),
        unplannedHours: plan.totalAvailableHours - hoursWhere(() => true),
        hoursByCategory: Object.fromEntries(CATEGORIES.map((k) => [k, hoursWhere((t) => t.category === k)])),
        hoursByMember: plan.members.map((m) => ({ memberId: m.memberId, plannedHours: hoursWhere((t) => t.assigneeMemberId === m.memberId), availableHours: m.hoursPerWeek * plan.totalWeeks })),
        integrationAndTestingTaskKeys: all.filter((t) => t.category === 'integration' || t.category === 'testing').map((t) => t.taskKey),
        documentationTaskKeys: all.filter((t) => t.category === 'documentation').map((t) => t.taskKey),
        featureCoverage: plan.mvpFeatures.map((f) => ({ featureId: f.id, estimatedHours: f.estimatedHours, taskKeys: all.filter((t) => t.relatedFeatureIds.includes(f.id)).map((t) => t.taskKey) })),
        computedBySystem: true,
      },
    },
    errors: [],
  };
}

// ======================================================================================================================
// STAGE 3.4B: prompt and run(). Same pattern as the Scope and Tech Stack agents, through the shared runner.
// ======================================================================================================================
export const REQUIRED_STACK_STATUS = 'recommended'; // the only Tech Stack status a timeline can be planned from

export const buildPrompt = (input) => ({ system: SYSTEM, user: buildUser(input) });

// Output gate. Unlike Scope and Tech Stack, the Timeline agent has NO "not planned" result to hand back: when an upstream agent
// produced nothing usable (Tech Stack "not_recommended", a gated scope, a missing, edited or stale result) there is nothing to
// plan, so run() refuses with an input error BEFORE any LLM call. This returns the reason, or null when planning may go ahead.
export function gateInput(input) {
  if (isObj(input?.techStack) && input.techStack.stackStatus !== REQUIRED_STACK_STATUS) {
    return input.techStack.stackStatus === 'not_recommended'
      ? 'techStack: stackStatus is "not_recommended": there is no technology stack, so a timeline cannot be planned'
      : 'techStack: stackStatus must be "recommended"';
  }
  return null;
}

/**
 * Runs the agent. Input comes from buildInput(student, project, feasibilityOutput, scopeOutput, techStackOutput).
 * Resolves with { agent, output, model, provider, attempts, invalidOutputs, gated: false }.
 * Throws AgentInputError (no LLM call) when any upstream result is missing, invalid, edited, stale or "not_recommended", and
 * an AiError with code AI_BAD_OUTPUT when the generated timeline is still invalid after the corrective retries.
 */
export async function run(input, opts = {}) {
  const reason = gateInput(input);
  const errors = reason ? [reason] : checkInput(input);
  if (errors.length) throw new AgentInputError(NAME, errors);
  const result = await runAgent({ KEY, NAME, buildPrompt, validate, checkInput }, input, opts);
  return { ...result, gated: false };
}
