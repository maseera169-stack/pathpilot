// Turns a student's real profile plus a project's planning inputs into the "team" the planning agents will see.
// Pure functions (no database access), so they are easy to test.
const RANK = { Beginner: 1, Intermediate: 2, Advanced: 3 };

// Skills and programming languages become one list for the owner; if a name appears twice, the higher level wins.
function mergeSkills(...lists) {
  const byName = new Map();
  for (const list of lists) {
    for (const s of list || []) {
      const key = String(s.name).toLowerCase();
      const have = byName.get(key);
      if (!have || RANK[s.level] > RANK[have.level]) byName.set(key, { name: s.name, level: s.level });
    }
  }
  return [...byName.values()];
}

// What is still missing before a blueprint can be generated. [] means ready.
export function planningGaps(project) {
  const gaps = [];
  if (!project.totalWeeks) gaps.push('total weeks');
  if (!project.ownerHoursPerWeek) gaps.push('your hours per week');
  if (project.projectType === 'team' && !(project.teamMembers || []).length) gaps.push('at least one teammate');
  return gaps;
}

// `members` is what goes to the AI. It deliberately has no names, USN or email: members are referred to by id
// ("owner", "m1", "m2"…). `names` maps those ids back to real names for display and for saved tasks.
export function buildTeam(student, project) {
  const mates = project.teamMembers || [];
  const members = [
    {
      memberId: 'owner',
      role: project.projectType === 'team' ? 'team lead (project owner)' : 'sole developer (project owner)',
      hoursPerWeek: Number(project.ownerHoursPerWeek) || 0,
      skills: mergeSkills(student.skills, student.programmingLanguages),
      interests: [...(student.interests || [])],
      priorExperience: student.projectExperience || '',
    },
    ...mates.map((m, i) => ({
      memberId: `m${i + 1}`,
      role: 'team member',
      hoursPerWeek: Number(m.hoursPerWeek) || 0,
      skills: (m.skills || []).map((s) => ({ name: s.name, level: s.level })),
    })),
  ];
  const names = { owner: student.name, ...Object.fromEntries(mates.map((m, i) => [`m${i + 1}`, m.name])) };
  const weeklyCapacityHours = members.reduce((sum, m) => sum + m.hoursPerWeek, 0);
  const totalWeeks = Number(project.totalWeeks) || 0;
  return { members, names, weeklyCapacityHours, totalWeeks, totalCapacityHours: weeklyCapacityHours * totalWeeks };
}
