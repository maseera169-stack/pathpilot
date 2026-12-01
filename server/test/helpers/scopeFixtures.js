// ┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ STAND-IN FIXTURES FOR LOGIC TESTS ONLY.                                                          │
// │ These are hand-written Feasibility / Scope "model answers". They are NOT genuine AI output and    │
// │ must never be reported as an AI result. Genuine Gemini testing: `npm run scope:try`.              │
// └───────────────────────────────────────────────────────────────────────────────────────────────────┘

// A feasibility answer that satisfies the REAL Feasibility validator for the given scope-agent input
// (it adapts to team.capacityKnown / team.skillsKnown exactly as the real rules require).
export function feasibilityFor(verdict, input, over = {}) {
  const t = input.team;
  const timeFixed = t.capacityKnown ? null : 'insufficient_information';
  const skillsFixed = t.skillsKnown ? null : 'insufficient_information';
  const rate = (o) => ({
    complexityVsSkills: { rating: skillsFixed || o.complexityVsSkills, explanation: 'Stand-in explanation of skill fit.' },
    dataAvailability: { rating: o.dataAvailability, explanation: 'Stand-in explanation of data availability.' },
    timeConstraints: { rating: timeFixed || o.timeConstraints, explanation: 'Stand-in explanation of the time budget.' },
    technicalFeasibility: { rating: o.technicalFeasibility, explanation: 'Stand-in explanation of technical risk.' },
  });
  const title = input.project.title;
  const common = {
    verdict,
    refinedProblemStatement: `Refined: ${input.project.problemStatement}`.slice(0, 900).padEnd(25, '.'),
    strengths: ['Stand-in strength of the team.'],
    concerns: [{ area: 'scope', severity: 'low', description: 'Stand-in minor concern about scope.', mitigation: 'Keep the first version small.' }],
    suggestedChanges: [], clarifyingQuestions: [], reducedMvp: null,
  };
  const byVerdict = {
    feasible: { feasibilityScore: 78, summary: `Stand-in summary: the team can deliver "${title}" in the time available.`, assessment: rate({ complexityVsSkills: 'good_fit', dataAvailability: 'obtainable', timeConstraints: 'comfortable', technicalFeasibility: 'high' }) },
    feasible_with_changes: {
      feasibilityScore: 55, summary: `Stand-in summary: "${title}" is achievable only with a reduced first version.`,
      reducedMvp: 'A smaller first version with only the single most important workflow.',
      suggestedChanges: ['Cut the first version down to one core workflow.', 'Postpone integrations with external systems.'],
      assessment: rate({ complexityVsSkills: 'stretch', dataAvailability: 'obtainable', timeConstraints: 'tight', technicalFeasibility: 'medium' }),
    },
    not_feasible: {
      feasibilityScore: 20, summary: `Stand-in summary: "${title}" cannot be delivered by this team in the available time.`,
      reducedMvp: 'No viable reduced version exists for this team and time budget.',
      concerns: [{ area: 'time', severity: 'high', description: 'The work needs far more hours than the team has.', mitigation: 'Choose a much smaller problem.' }],
      assessment: rate({ complexityVsSkills: 'poor_fit', dataAvailability: 'difficult', timeConstraints: 'unrealistic', technicalFeasibility: 'low' }),
    },
    too_vague: {
      feasibilityScore: 30, summary: `Stand-in summary: "${title}" is not described clearly enough to judge.`,
      refinedProblemStatement: 'Provisional: a system that helps people somehow, with unclear users and goals.',
      clarifyingQuestions: ['Who exactly will use this system?', 'What concrete problem does it solve first?'],
      assessment: rate({ complexityVsSkills: 'insufficient_information', dataAvailability: 'unknown', timeConstraints: 'insufficient_information', technicalFeasibility: 'unknown' }),
    },
  };
  return { ...common, ...byVerdict[verdict], ...over };
}

// A scope answer that satisfies the Scope validator for the given input: MVP ~70% of the real budget, 15% integration/testing/docs.
export function scopeFor(input, over = {}) {
  const b = input.timeBudget;
  const total = b.totalAvailableHours, mvp = b.targetMvpHours, itd = b.minIntegrationTestingDocsHours;
  const a = Math.max(1, Math.floor(mvp / 3));
  const hours = [a, a, mvp - 2 * a];
  const stretch = Math.max(1, Math.min(8, total - mvp - itd));
  const { title, problemStatement, domain } = input.project;
  const fwc = input.feasibility.verdict === 'feasible_with_changes';
  return {
    projectObjective: `Deliver a working version of "${title}" that addresses: ${problemStatement}`.slice(0, 480),
    problemStatement: `${problemStatement} (${domain})`.slice(0, 900).padEnd(25, '.'),
    targetUsers: [{ role: 'Primary user of the system', needs: `Needs ${title} to solve the problem described above.` }],
    mvpFeatures: ['core workflow', 'data entry and storage', 'results view'].map((n, i) => ({
      id: `M${i + 1}`, name: `${title}: ${n}`, description: `Implements the ${n} of ${title} in the ${domain} domain.`,
      rationale: `Without the ${n} the project cannot demonstrate its purpose.`, estimatedHours: hours[i],
    })),
    stretchFeatures: [{ id: 'S1', name: `${title}: reporting export`, description: `Export the results of ${title} as a report.`, estimatedHours: stretch }],
    outOfScope: [
      { item: 'Native mobile application', reason: 'The time budget only allows a single platform.' },
      { item: 'Integration with external institutional systems', reason: 'Requires access and approvals the team does not have.' },
    ],
    successCriteria: [
      { criterion: 'The core workflow works end to end', metric: 'Test scenarios completed without errors', target: 'at least 9 of 10 scenarios' },
      { criterion: 'The system responds quickly', metric: 'Time to complete the main action', target: 'under 5 seconds' },
      { criterion: 'Users can complete the task unaided', metric: 'Pilot users finishing the task without help', target: 'at least 5 users' },
    ],
    assumptions: ['The team has access to the data needed for testing.'],
    constraints: [`Total available effort is ${total} hours across the whole team.`],
    timeAllocation: { integrationTestingDocsHours: itd, notes: 'MVP about 70% of the time; the rest for integration, testing and documentation.' },
    feasibilityAlignment: {
      verdictUsed: input.feasibility.verdict,
      howApplied: fwc ? 'The scope is limited to the reduced first version recommended by the feasibility analysis.' : 'The scope follows the project as described in the feasibility analysis.',
      incorporatedChanges: fwc ? [input.feasibility.suggestedChanges[0]] : [],
    },
    ...over,
  };
}
