// Agent 1 of 4: Feasibility Analysis. Independent module: own prompt, input schema, output schema and validation.
import { createCheck } from '../utils/schemaCheck.js';
import { buildProjectContext } from './context.js';
import { SYSTEM, buildUser } from '../prompts/feasibility.js';
import { runAgent } from '../services/agentRunner.js';

export const KEY = 'feasibility'; // matches Blueprint.BLUEPRINT_AGENTS
export const NAME = 'Feasibility Analysis Agent';

export const VERDICTS = ['feasible', 'feasible_with_changes', 'not_feasible', 'too_vague'];
const RATINGS = {
  complexityVsSkills: ['good_fit', 'stretch', 'poor_fit', 'insufficient_information'],
  dataAvailability: ['available', 'obtainable', 'difficult', 'not_applicable', 'unknown'],
  timeConstraints: ['comfortable', 'tight', 'unrealistic', 'insufficient_information'],
  technicalFeasibility: ['high', 'medium', 'low', 'unknown'],
};
// A "feasible" verdict cannot sit alongside any of these ratings.
const BLOCKS_FEASIBLE = { complexityVsSkills: 'poor_fit', dataAvailability: 'difficult', timeConstraints: 'unrealistic', technicalFeasibility: 'low' };
const AREAS = ['complexity', 'skills', 'data', 'time', 'technical', 'scope', 'other'];
const SEVERITIES = ['low', 'medium', 'high'];

export const buildInput = buildProjectContext;

// ---- input schema -------------------------------------------------------------------------------------------------
export function checkInput(input) {
  const c = createCheck();
  const p = c.obj('project', input?.project);
  c.str('project.title', p.title, { max: 200 });
  // Empty description/problem statement are valid intake states: the agent must classify these as too_vague
  // and ask clarifying questions instead of rejecting the request before the LLM can assess it.
  c.str('project.description', p.description, { min: 0, max: 5000 });
  c.str('project.problemStatement', p.problemStatement, { min: 0, max: 5000 });
  c.enumOf('project.projectType', p.projectType, ['individual', 'team']);
  const t = c.obj('team', input?.team);
  c.list('team.members', t.members, (m, path) => c.str(`${path}.memberId`, m?.memberId, { max: 10 }), { min: 1, max: 12 });
  for (const k of ['weeklyCapacityHours', 'totalWeeks', 'totalCapacityHours']) if (!Number.isFinite(t[k])) c.err(`team.${k}`, 'must be a number');
  if (typeof t.capacityKnown !== 'boolean') c.err('team.capacityKnown', 'must be true or false');
  if (typeof t.skillsKnown !== 'boolean') c.err('team.skillsKnown', 'must be true or false');
  c.obj('academic', input?.academic);
  return c.errors;
}

// ---- output schema + deterministic consistency checks ---------------------------------------------------------------
export function validate(raw, input) {
  const c = createCheck();
  const r = c.obj('output', raw);

  const verdict = c.enumOf('verdict', r.verdict, VERDICTS);
  const score = c.int('feasibilityScore', r.feasibilityScore, { min: 0, max: 100 });
  const value = {
    verdict,
    feasibilityScore: score,
    summary: c.str('summary', r.summary, { min: 20, max: 1000 }),
    refinedProblemStatement: c.str('refinedProblemStatement', r.refinedProblemStatement, { min: 20, max: 1000 }),
    reducedMvp: c.nullableStr('reducedMvp', r.reducedMvp, { min: 10, max: 1000 }),
    assessment: {},
    strengths: c.strList('strengths', r.strengths, { max: 6 }),
    concerns: c.list('concerns', r.concerns, (x, p) => {
      const o = c.obj(p, x);
      return {
        area: c.enumOf(`${p}.area`, o.area, AREAS),
        severity: c.enumOf(`${p}.severity`, o.severity, SEVERITIES),
        description: c.str(`${p}.description`, o.description, { min: 10, max: 500 }),
        mitigation: c.str(`${p}.mitigation`, o.mitigation, { min: 5, max: 500 }),
      };
    }, { max: 8 }),
    suggestedChanges: c.strList('suggestedChanges', r.suggestedChanges, { max: 8 }),
    clarifyingQuestions: c.strList('clarifyingQuestions', r.clarifyingQuestions, { max: 6 }),
  };
  const a = c.obj('assessment', r.assessment);
  for (const [dim, allowed] of Object.entries(RATINGS)) {
    const d = c.obj(`assessment.${dim}`, a[dim]);
    value.assessment[dim] = { rating: c.enumOf(`assessment.${dim}.rating`, d.rating, allowed), explanation: c.str(`assessment.${dim}.explanation`, d.explanation, { min: 10, max: 700 }) };
  }

  // Cross-field rules. Run only when the fields they depend on are individually valid, so the model is not shown
  // a confusing second error for a field it has already been told is wrong.
  if (verdict && score !== null) {
    const hasHigh = value.concerns.some((x) => x.severity === 'high');
    const hasText = (s) => typeof s === 'string' && s.length > 0;
    if (verdict === 'feasible') {
      if (score < 70) c.err('feasibilityScore', 'a "feasible" verdict requires a score of 70 or more');
      if (hasHigh) c.err('concerns', 'a "feasible" verdict cannot include a high-severity concern');
      for (const [dim, bad] of Object.entries(BLOCKS_FEASIBLE))
        if (value.assessment[dim]?.rating === bad) c.err(`assessment.${dim}.rating`, `"${bad}" is not compatible with a "feasible" verdict`);
      if (hasText(value.reducedMvp)) c.err('reducedMvp', 'must be null for a "feasible" verdict');
    } else if (verdict === 'feasible_with_changes') {
      if (score < 35 || score > 84) c.err('feasibilityScore', 'a "feasible_with_changes" verdict requires a score from 35 to 84');
      if (value.suggestedChanges.length < 1) c.err('suggestedChanges', 'a "feasible_with_changes" verdict requires at least 1 suggested change');
      if (!hasText(value.reducedMvp)) c.err('reducedMvp', 'a "feasible_with_changes" verdict requires a non-empty reducedMvp');
    } else if (verdict === 'not_feasible') {
      if (score > 39) c.err('feasibilityScore', 'a "not_feasible" verdict requires a score of 39 or less');
      if (!hasHigh) c.err('concerns', 'a "not_feasible" verdict requires at least 1 high-severity concern');
      if (!hasText(value.reducedMvp)) c.err('reducedMvp', 'a "not_feasible" verdict requires a non-empty reducedMvp (or an explanation of why none is viable)');
    } else if (verdict === 'too_vague') {
      if (score > 59) c.err('feasibilityScore', 'a "too_vague" verdict requires a score of 59 or less');
      if (value.clarifyingQuestions.length < 2) c.err('clarifyingQuestions', 'a "too_vague" verdict requires at least 2 clarifying questions');
      if (hasText(value.reducedMvp)) c.err('reducedMvp', 'must be null for a "too_vague" verdict');
    }
  }
  // Facts the code knows for certain, so the model cannot claim a judgement it had no data for.
  if (input?.team?.capacityKnown === false && value.assessment.timeConstraints?.rating && value.assessment.timeConstraints.rating !== 'insufficient_information')
    c.err('assessment.timeConstraints.rating', 'must be "insufficient_information" because the team capacity (weeks and hours) is not known');
  if (input?.team?.skillsKnown === false && value.assessment.complexityVsSkills?.rating && value.assessment.complexityVsSkills.rating !== 'insufficient_information')
    c.err('assessment.complexityVsSkills.rating', 'must be "insufficient_information" because no team skills are known');

  return { value: c.errors.length ? null : value, errors: c.errors };
}

export const buildPrompt = (input) => ({ system: SYSTEM, user: buildUser(input) });

export const run = (input, opts) => runAgent({ KEY, NAME, buildPrompt, validate, checkInput }, input, opts);
