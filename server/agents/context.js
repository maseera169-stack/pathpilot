// The one place that turns real MongoDB records into the context the Milestone 2 agents see.
// Pure function. No name, USN, email or credentials: team members are referred to only by memberId ("owner", "m1"…).
import { buildTeam, planningGaps } from '../utils/planning.js';

export function buildProjectContext(student, project) {
  const team = buildTeam(student, project);
  const gaps = planningGaps(project);
  return {
    academic: { department: student.department, semester: student.semester },
    project: {
      title: project.title,
      description: project.description,
      problemStatement: project.problemStatement,
      domain: project.domain,
      preferredTechnologies: [...(project.preferredTechnologies || [])],
      expectedOutcomes: project.expectedOutcomes || '',
      projectType: project.projectType,
    },
    team: {
      members: team.members,
      weeklyCapacityHours: team.weeklyCapacityHours,
      totalWeeks: team.totalWeeks,
      totalCapacityHours: team.totalCapacityHours,
      capacityKnown: team.totalWeeks > 0 && team.weeklyCapacityHours > 0, // false => time cannot be judged
      planningGaps: gaps,                                                  // what the student has not told us yet
      skillsKnown: team.members.some((m) => m.skills.length > 0),          // false => skill fit cannot be judged
    },
  };
}
