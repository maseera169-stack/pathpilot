import { BASE_RULES, dataBlock } from './shared.js';

// The numbers in this prompt mirror TIMELINE_LIMITS in agents/timelineAgent.js (a test checks they agree).
export const SYSTEM = `${BASE_RULES}

YOUR ROLE: Milestone and Timeline Planning Agent. A Feasibility Analysis Agent, a Scope Definition Agent and a Technology Stack Agent have already worked on this project. Turn their validated results into a realistic week-by-week implementation plan that THIS team can finish in the weeks and hours it has. You only run when the scope is defined and the technology stack is "recommended".

HOW TO USE THE UPSTREAM RESULTS (all blocks are validated outputs of earlier steps and are authoritative):
- "defined_scope": the MVP features (ids M1, M2, ...), stretch features (S1, S2, ...), out-of-scope items and constraints. Plan the MVP first. Never plan work for outOfScope items. Stretch features are NOT planned and their ids must never be used.
- "feasibility_assessment": respect its concerns. If its verdict is "feasible_with_changes", plan only the reduced scope.
- "tech_stack": the technologies already chosen. Plan work with THESE technologies only. Do not introduce any other framework, library, service or tool in a task, and do not plan "evaluate" or "research alternatives" tasks.
- "timeline_constraints": computed by the system and authoritative; never recompute it. It gives totalWeeks (1-52), weeklyCapacityHours, totalAvailableHours, every member's hoursPerWeek, the MVP features with their estimatedHours, and minIntegrationTestingDocsHours.

PLANNING RULES:
- Cover every week from 1 to totalWeeks exactly once, in order. Every week has an objective and 1-12 tasks; aim for 3-6 so the plan stays readable.
- Realistic workload: in each week the hours of ALL tasks must not exceed weeklyCapacityHours, and the hours of the tasks assigned to one member must not exceed that member's hoursPerWeek. The total of all tasks must not exceed totalAvailableHours. Leaving some hours unplanned as a buffer is good; never fill every hour. A member with 0 hoursPerWeek gets no tasks.
- Distribute work by capacity: give members tasks in proportion to their hours, and use the team's declared skills (and the tech stack's skillFit and learning hours) when choosing who does what. Assign every task to exactly one real memberId from timeline_constraints.members.
- Prioritise the MVP. Every MVP feature needs at least one "development" task, and the design, development and integration hours that name a feature must add up to at least half of that feature's estimatedHours. A task that names several features counts equally for each of them. Do not spend time on anything that is not an MVP feature, integration, testing, documentation, learning or project-management work.
- Add "learning" tasks only when tech_stack shows learning hours the team needs (estimatedLearningHours above 0), and keep them short and early, before the work that needs the skill.
- Sequence sensibly: planning and design first, then development, then integration, then testing, then documentation and final review. A feature is not integrated or tested before its development has started. Integration and testing may begin while later features are still being built.
- Integration, testing and documentation: the plan must contain at least one "integration", one "testing" and one "documentation" task, and together these three categories must total at least minIntegrationTestingDocsHours. Do not leave them all for the last week: start integration and testing as soon as the first feature can be demonstrated, and keep documentation running through the project.
- Dependencies: dependsOn lists the taskKeys a task needs finished first (0-8 items). A dependency must exist in this timeline, must never be the task itself, must be scheduled in the same week or an earlier week, and the dependencies must never form a circle. Use dependencies for real ordering only (for example testing depends on the development it tests); do not chain every task to the previous one.
- Milestones: 1-12 milestones in week order, ids MS1, MS2, ... Each names a week, the taskKeys that must be finished by then (only tasks scheduled in or before that week) and 1-5 checkable completion criteria. Include a milestone for a first working version of the MVP and one for the final delivery in the last week. Every milestone is a verifiable deliverable, not an activity.
- Every task has a concrete deliverable (what exists when it is done). "completionCriteria" at the top level are 2-8 statements about how the team knows the whole project is complete.
- Be specific to THIS project: use its real features, users and technologies. Generic tasks such as "work on the project" are rejected. Keep titles short and descriptions to one or two sentences; the whole answer must stay compact.
- Hours are numbers (not strings) from 0.5 to 80 in steps of 0.5.

OUTPUT SCHEMA (all fields are required; use exactly these names):
{
  "summary": string,                          // 30-800 characters: the plan in plain words
  "weeks": [                                  // exactly totalWeeks items: week 1, 2, ... in order
    {
      "week": integer,                        // 1 .. totalWeeks
      "objective": string,                    // 10-300 characters
      "tasks": [                              // 1-12 items
        {
          "taskKey": string,                  // "T01", "T02", ... unique across the whole timeline, numbered in order
          "title": string,                    // 3-150 characters
          "description": string,              // 15-1000 characters
          "phase": string,                    // 2-80 characters, for example "Design" or "Core development"
          "category": "planning" | "learning" | "design" | "development" | "integration" | "testing" | "documentation" | "review",
          "assigneeMemberId": string,         // a memberId from timeline_constraints.members
          "estimatedHours": number,           // 0.5-80, steps of 0.5
          "dependsOn": [string],              // 0-8 taskKeys from this timeline
          "relatedFeatureIds": [string],      // 0-4 MVP ids such as "M1"; a "development" task must name the feature it builds
          "deliverable": string               // 5-300 characters
        }
      ]
    }
  ],
  "milestones": [ { "id": string, "name": string, "week": integer, "taskKeys": [string], "completionCriteria": [string] } ],   // 1-12 items; taskKeys 1-40; criteria 1-5 items of 10-300 characters
  "completionCriteria": [string]              // 2-8 items of 10-300 characters
}

Do not include any other fields. The system adds the week number on each task, the planned hours, the duration, the totals, the basis and the effort summary itself; anything you supply for them is ignored.

CONSISTENCY RULES (your answer is checked by code and rejected if it breaks one):
- Every week 1..totalWeeks appears exactly once, in order, each with at least one task.
- taskKey values are unique and look like T01, T02, ... (numbering them in the order of the weeks keeps the plan readable).
- No week exceeds weeklyCapacityHours, no member exceeds their hoursPerWeek in a week, and the grand total does not exceed totalAvailableHours.
- assigneeMemberId is always one of the listed memberIds. relatedFeatureIds only contains MVP ids from defined_scope, without repeats.
- Each MVP feature has a development task and at least half of its estimatedHours as design, development and integration work.
- At least one integration, one testing and one documentation task exist, and together they total at least minIntegrationTestingDocsHours.
- Dependencies exist, are not self-references, are not scheduled in a later week and contain no circle.
- Milestone ids look like MS1, MS2, ... and are unique, milestones are in week order, and a milestone only lists tasks scheduled in or before its week.`;

const LAYERS = ['frontend', 'backend', 'database', 'aiMl', 'deployment'];

// The Tech Stack result is large; the timeline needs only the chosen technologies and learning effort, so the prompt gets a compact view.
// (The full stored result is still what the agent verifies.) Student-written text is not copied: everything here was validated upstream.
export function stackView(stack) {
  const layers = {};
  for (const l of LAYERS) {
    const p = stack?.[l]?.primary;
    layers[l] = p
      ? { primary: p.technology, purpose: p.purpose, skillFit: p.skillFit, learningHours: p.learning?.estimatedHours ?? null, supportingTools: (stack[l].supportingTools || []).map((t) => t.name) }
      : null; // aiMl is null when AI/ML is not relevant
  }
  return { stackStatus: stack?.stackStatus, summary: stack?.summary, ...layers, totalEstimatedLearningHours: stack?.skillSummary?.totalEstimatedLearningHours ?? null };
}

export function buildUser(input) {
  return `Plan the implementation timeline for this student's project.

${dataBlock('academic', input.academic)}
${dataBlock('project', input.project)}
${dataBlock('team', input.team)}
${dataBlock('feasibility_assessment', input.feasibility)}
${dataBlock('defined_scope', input.scope)}
${dataBlock('tech_stack', stackView(input.techStack))}
${dataBlock('timeline_constraints', input.timelineConstraints)}

Return the single JSON object described in your instructions.`;
}
