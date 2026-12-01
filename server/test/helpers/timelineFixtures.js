// ┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ STAND-IN FIXTURE FOR LOGIC TESTS ONLY.                                                           │
// │ A code-generated Timeline "model answer". It is NOT AI output and must never be reported as one.  │
// └───────────────────────────────────────────────────────────────────────────────────────────────────┘
import { TIMELINE_LIMITS } from '../../agents/timelineAgent.js';

// Spreads feature development, then integration, testing and documentation, over every week without exceeding any
// member's weekly hours. Each task depends on the one before it.
export function timelineFor(input, over = {}) {
  const plan = input.timelineConstraints;
  const half = (n) => Math.ceil(n * 2) / 2;
  const items = plan.mvpFeatures.map((f) => ({ category: 'development', features: [f.id], hours: half(f.estimatedHours * 0.6) }));
  const each = half(plan.minIntegrationTestingDocsHours / 3);
  items.push({ category: 'integration', features: [plan.mvpFeatures[0].id], hours: each }, { category: 'testing', features: [plan.mvpFeatures[0].id], hours: each }, { category: 'documentation', features: [], hours: each });

  let left = items.reduce((s, i) => s + i.hours, 0);
  let n = 0;
  const weeks = [];
  for (let week = 1; week <= plan.totalWeeks; week++) {
    let budget = Math.min(half(left / (plan.totalWeeks - week + 1)), plan.weeklyCapacityHours);
    const free = plan.members.map((m) => ({ ...m, free: m.hoursPerWeek }));
    const tasks = [];
    while (budget >= 0.5 && items.length) {
      const item = items[0];
      const who = free.reduce((a, b) => (b.free > a.free ? b : a));
      const hours = Math.min(item.hours, budget, who.free, TIMELINE_LIMITS.maxTaskHours);
      if (hours < 0.5) break;
      n += 1;
      const taskKey = `T${String(n).padStart(2, '0')}`;
      tasks.push({
        taskKey, title: `Stand-in ${item.category} task ${n}`, description: `Stand-in description of ${item.category} work for this project.`,
        phase: 'Stand-in phase', category: item.category, assigneeMemberId: who.memberId, estimatedHours: hours,
        dependsOn: n > 1 ? [`T${String(n - 1).padStart(2, '0')}`] : [], relatedFeatureIds: [...item.features], deliverable: 'A stand-in deliverable.',
      });
      item.hours -= hours; who.free -= hours; budget -= hours; left -= hours;
      if (item.hours <= 0) items.shift();
    }
    weeks.push({ week, objective: `Stand-in objective for week ${week}.`, tasks });
  }
  const keys = weeks.flatMap((w) => w.tasks.map((t) => t.taskKey));
  return {
    summary: 'Stand-in summary: the MVP is built first, then integrated, tested and documented.',
    weeks,
    milestones: [{ id: 'MS1', name: 'Working MVP delivered', week: plan.totalWeeks, taskKeys: keys.slice(-3), completionCriteria: ['Every MVP feature works from start to finish.'] }],
    completionCriteria: ['All MVP features pass their tests.', 'The project documentation is complete.'],
    ...over,
  };
}
