// ┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ STAND-IN FIXTURE FOR LOGIC TESTS ONLY.                                                           │
// │ A hand-written Technology Stack "model answer". It is NOT genuine AI output and must never be     │
// │ reported as an AI result. (Genuine Gemini testing arrives in a later Phase 3 stage.)             │
// └───────────────────────────────────────────────────────────────────────────────────────────────────┘

import { learningAllowanceHours } from '../../agents/techStackAgent.js';

// A tech-stack answer that satisfies the REAL validator for the given input. It adapts to the input's skillInventory
// exactly as the real rules require: a technology is "team_has_skill" / "partial" / "skill_gap" depending on what the
// team really declared, so the same fixture is valid for teams with strong, weak or unknown skills.
export function techStackFor(input, over = {}, { ai = true } = {}) {
  const inv = new Map(input.skillInventory.map((e) => [e.skill.toLowerCase(), e]));
  const fit = (wanted) => {
    const matchedSkills = [];
    for (const w of wanted) {
      const e = inv.get(w.toLowerCase());
      if (e) matchedSkills.push({ skill: e.skill, memberIds: e.holders.map((h) => h.memberId) });
    }
    const strong = matchedSkills.some((m) => inv.get(m.skill.toLowerCase()).holders.some((h) => h.level !== 'Beginner'));
    return { skillFit: strong ? 'team_has_skill' : matchedSkills.length ? 'partial' : 'skill_gap', matchedSkills };
  };
  const choice = (technology, purpose, wanted) => {
    const f = fit(wanted);
    return {
      technology, purpose,
      reasons: [`Stand-in reason: ${technology} suits the ${input.project.domain} project and the team's declared skills.`],
      ...f,
      learning: {
        difficulty: { team_has_skill: 'low', partial: 'medium', skill_gap: 'medium' }[f.skillFit],
        estimatedHours: { team_has_skill: 0, partial: 8, skill_gap: 16 }[f.skillFit],
        note: 'Stand-in learning note for this technology.',
      },
    };
  };
  // Learning hours must fit the team's time (Stage 3.3B): if they do not, shrink the stand-in hours (never below 2).
  const fitHours = (layers) => {
    const primaries = layers.filter(Boolean).map((l) => l.primary);
    const total = primaries.reduce((s, p) => s + p.learning.estimatedHours, 0);
    const { capacityKnown, totalCapacityHours } = input.planningConstraints;
    const allowed = capacityKnown ? learningAllowanceHours(totalCapacityHours) : Infinity;
    if (total > allowed) for (const p of primaries) if (p.learning.estimatedHours > 0) p.learning.estimatedHours = Math.max(2, Math.floor((p.learning.estimatedHours * allowed) / total));
  };
  const alt = (technology) => ({ technology, whyNotChosen: 'Stand-in reason this alternative was not chosen.', preferWhen: 'Stand-in condition under which this alternative would be better.' });
  const layer = (primary, supporting, alternatives) => ({
    primary, supportingTools: supporting.map(([name, purpose]) => ({ name, purpose })), alternatives: alternatives.map(alt),
  });
  const firstFeature = input.scope.mvpFeatures[0].id;

  const base = {
    summary: `Stand-in summary: a ${input.project.domain} stack chosen for the declared team skills and the defined scope.`,
    frontend: layer(choice('React', 'Builds the user interface of the main workflow.', ['React']), [['Tailwind CSS', 'Styles the interface quickly.']], ['Vue']),
    backend: layer(choice('Node.js', 'Runs the API behind the main workflow.', ['Node.js']), [['Express', 'Routes API requests.']], ['Django', 'Spring Boot']),
    database: layer(choice('MongoDB', 'Stores the records the workflow creates.', ['MongoDB']), [], ['PostgreSQL']),
    aiMl: ai ? layer(choice('Python', 'Runs the model code for the AI part of the project.', ['Python']), [['OpenCV', 'Handles image processing.']], ['JavaScript']) : null,
    deployment: layer(choice('Render', 'Hosts the web application for the demonstration.', []), [], ['Railway']),
    aiMlRelevance: ai
      ? { relevant: true, reason: 'The project domain needs a model, so an AI/ML layer is recommended.' }
      : { relevant: false, reason: 'The project does not need machine learning, so no AI/ML layer is recommended.' },
    compatibility: {
      overall: 'compatible_with_caveats',
      summary: 'The parts work together; the Python model needs a small HTTP bridge to the Node.js API.',
      checks: [
        { technologies: ['React', 'Express'], status: 'works_well', note: 'A React front end calls an Express API over JSON without special setup.' },
        { technologies: ['Node.js', 'MongoDB'], status: 'works_well', note: 'The MongoDB driver and Mongoose are mature on Node.js.' },
        ...(ai ? [{ technologies: ['Python', 'Node.js'], status: 'works_with_setup', note: 'The model runs as a separate Python service that the API calls over HTTP.' }] : []),
      ],
    },
    implementationConsiderations: [
      { area: 'setup', consideration: 'Agree on one repository layout and run the stack locally before building features.', relatedFeatureIds: [] },
      { area: 'integration', consideration: 'Define the API contract between the interface and the server early to avoid rework.', relatedFeatureIds: [firstFeature] },
    ],
  };
  fitHours([base.frontend, base.backend, base.database, base.aiMl, base.deployment]);
  return { ...base, ...over };
}
