// Pure mapping from a validated Timeline Agent result to Task-model-compatible documents.
// No database access: callers supply persisted IDs and real member names from buildTeam(...).names.

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const TASK_CATEGORIES = ['planning', 'learning', 'design', 'development', 'integration', 'testing', 'documentation', 'review'];
const requiredId = (value, field) => {
  const id = value == null ? '' : String(value).trim();
  if (!id) throw new TypeError(`${field} is required`);
  return id;
};

/**
 * Convert a validated timeline into Task model input objects.
 *
 * @param {object} timeline Validated Timeline Agent output.
 * @param {object} context Persisted IDs and memberNames (normally buildTeam(...).names).
 * @returns {object[]} Task-compatible objects; Mongoose supplies status/timestamps defaults.
 */
export function mapTimelineToTasks(timeline, context = {}) {
  if (!isRecord(timeline) || !Array.isArray(timeline.weeks)) {
    throw new TypeError('timeline.weeks must be an array');
  }

  const studentId = requiredId(context.studentId, 'studentId');
  const projectId = requiredId(context.projectId, 'projectId');
  const blueprintId = requiredId(context.blueprintId, 'blueprintId');
  const blueprintVersion = context.blueprintVersion;
  if (!Number.isInteger(blueprintVersion) || blueprintVersion < 1) {
    throw new TypeError('blueprintVersion must be a positive integer');
  }
  if (!isRecord(context.memberNames)) throw new TypeError('memberNames must be an object keyed by memberId');

  const tasks = [];
  const seen = new Set();
  for (const [weekIndex, week] of timeline.weeks.entries()) {
    if (!isRecord(week) || !Array.isArray(week.tasks)) {
      throw new TypeError(`weeks[${weekIndex}].tasks must be an array`);
    }
    for (const [taskIndex, task] of week.tasks.entries()) {
      const path = `weeks[${weekIndex}].tasks[${taskIndex}]`;
      if (!isRecord(task)) throw new TypeError(`${path} must be an object`);
      const taskKey = requiredId(task.taskKey, `${path}.taskKey`);
      if (taskKey.length > 20) throw new TypeError(`${path}.taskKey exceeds 20 characters`);
      if (seen.has(taskKey)) throw new TypeError(`duplicate taskKey: ${taskKey}`);
      seen.add(taskKey);

      const assigneeMemberId = requiredId(task.assigneeMemberId, `${path}.assigneeMemberId`);
      const assigneeName = context.memberNames[assigneeMemberId];
      if (typeof assigneeName !== 'string' || !assigneeName.trim()) {
        throw new TypeError(`${path}.assigneeMemberId has no resolvable member name: ${assigneeMemberId}`);
      }
      const weekNumber = task.week ?? week.week;
      if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 52) {
        throw new TypeError(`${path}.week must be an integer from 1 to 52`);
      }
      if (week.week !== undefined && weekNumber !== week.week) {
        throw new TypeError(`${path}.week does not match its containing week`);
      }
      if (!Number.isFinite(task.estimatedHours) || task.estimatedHours < 0.5 || task.estimatedHours > 80) {
        throw new TypeError(`${path}.estimatedHours must be a number from 0.5 to 80`);
      }
      if (typeof task.title !== 'string' || !task.title.trim() || task.title.length > 150) {
        throw new TypeError(`${path}.title must be a non-empty string of at most 150 characters`);
      }
      if (!TASK_CATEGORIES.includes(task.category)) throw new TypeError(`${path}.category must be one of: ${TASK_CATEGORIES.join(', ')}`);
      if (task.description != null && (typeof task.description !== 'string' || task.description.length > 1000)) throw new TypeError(`${path}.description must be a string of at most 1000 characters`);
      if (task.phase != null && (typeof task.phase !== 'string' || task.phase.length > 80)) throw new TypeError(`${path}.phase must be a string of at most 80 characters`);
      if (task.deliverable != null && (typeof task.deliverable !== 'string' || task.deliverable.length > 300)) throw new TypeError(`${path}.deliverable must be a string of at most 300 characters`);
      if (!Array.isArray(task.dependsOn) || task.dependsOn.length > 8 || task.dependsOn.some((key) => typeof key !== 'string' || key.length > 20)) {
        throw new TypeError(`${path}.dependsOn must be an array of task keys`);
      }

      // relatedFeatureIds intentionally stays in Blueprint.outputs.timeline; Task has no such schema field.
      tasks.push({
        studentId,
        projectId,
        blueprintId,
        blueprintVersion,
        taskKey,
        title: task.title.trim(),
        description: task.description ?? '',
        phase: task.phase ?? '',
        category: task.category,
        week: weekNumber,
        assigneeMemberId,
        assigneeName: assigneeName.trim(),
        estimatedHours: task.estimatedHours,
        dependsOn: [...task.dependsOn],
        deliverable: task.deliverable ?? '',
      });
    }
  }
  return tasks;
}

export default mapTimelineToTasks;
