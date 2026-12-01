// Persist mapped Timeline tasks for an existing Blueprint.
// The caller may supply a MongoDB session (preferably inside a transaction).
// Without a session, writes are idempotent and newly-created rows are cleaned up
// if a later write fails. Existing matching rows are preserved.

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const TASK_FIELDS = [
  'studentId', 'projectId', 'blueprintId', 'blueprintVersion', 'taskKey', 'title',
  'description', 'phase', 'category', 'week', 'assigneeMemberId', 'assigneeName',
  'estimatedHours', 'dependsOn', 'deliverable',
];

function comparable(task) {
  const result = {};
  for (const field of TASK_FIELDS) result[field] = task[field] ?? (field === 'dependsOn' ? [] : '');
  return JSON.stringify(result);
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = signal.reason instanceof Error ? signal.reason : new Error('Task persistence was cancelled.');
    error.code ??= 'TASK_PERSISTENCE_ABORTED';
    throw error;
  }
}

function validateTasks(tasks, blueprintId) {
  if (!Array.isArray(tasks)) throw new TypeError('tasks must be an array');
  if (tasks.length === 0) throw new TypeError('at least one task is required');
  const byKey = new Map();
  const batchOwner = tasks[0];
  for (const [index, task] of tasks.entries()) {
    if (!isRecord(task)) throw new TypeError(`tasks[${index}] must be an object`);
    if (!task.taskKey || typeof task.taskKey !== 'string' || task.taskKey.length > 20) {
      throw new TypeError(`tasks[${index}].taskKey must be a non-empty string of at most 20 characters`);
    }
    if (byKey.has(task.taskKey)) throw new TypeError(`duplicate taskKey: ${task.taskKey}`);
    byKey.set(task.taskKey, task);
    if (String(task.blueprintId) !== String(blueprintId)) {
      throw new TypeError(`tasks[${index}].blueprintId does not match the target Blueprint`);
    }
    for (const field of ['studentId', 'projectId', 'assigneeMemberId', 'assigneeName']) {
      if (task[field] == null || !String(task[field]).trim()) throw new TypeError(`tasks[${index}].${field} is required`);
    }
    // A single Blueprint task batch must never mix records from different
    // students/projects/versions, even when every row references the same Blueprint ID.
    for (const field of ['studentId', 'projectId', 'blueprintVersion']) {
      if (String(task[field]) !== String(batchOwner[field])) {
        throw new TypeError(`tasks[${index}].${field} does not match the task batch owner`);
      }
    }
    if (!Number.isInteger(task.blueprintVersion) || task.blueprintVersion < 1) {
      throw new TypeError(`tasks[${index}].blueprintVersion must be a positive integer`);
    }
    if (typeof task.title !== 'string' || !task.title.trim() || task.title.length > 150) {
      throw new TypeError(`tasks[${index}].title must be a non-empty string of at most 150 characters`);
    }
    if (!['planning', 'learning', 'design', 'development', 'integration', 'testing', 'documentation', 'review'].includes(task.category)) {
      throw new TypeError(`tasks[${index}].category is invalid`);
    }
    if (!Number.isInteger(task.week) || task.week < 1 || task.week > 52) {
      throw new TypeError(`tasks[${index}].week must be an integer from 1 to 52`);
    }
    if (!Number.isFinite(task.estimatedHours) || task.estimatedHours < 0.5 || task.estimatedHours > 80) {
      throw new TypeError(`tasks[${index}].estimatedHours must be between 0.5 and 80`);
    }
    if (!Array.isArray(task.dependsOn) || task.dependsOn.length > 8 || task.dependsOn.some((key) => typeof key !== 'string' || key.length > 20)) {
      throw new TypeError(`tasks[${index}].dependsOn must be an array of at most 8 task keys`);
    }
    if (new Set(task.dependsOn).size !== task.dependsOn.length) {
      throw new TypeError(`tasks[${index}].dependsOn contains duplicate task keys`);
    }
  }

  // Every dependency must be part of this Blueprint's task set. Reject self-links
  // and cycles before any database reads or writes can occur.
  for (const [taskKey, task] of byKey) {
    for (const dependency of task.dependsOn) {
      if (dependency === taskKey) throw new TypeError(`task ${taskKey} cannot depend on itself`);
      if (!byKey.has(dependency)) throw new TypeError(`task ${taskKey} references unknown dependency: ${dependency}`);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(taskKey) {
    if (visiting.has(taskKey)) throw new TypeError(`task dependency cycle detected at: ${taskKey}`);
    if (visited.has(taskKey)) return;
    visiting.add(taskKey);
    for (const dependency of byKey.get(taskKey).dependsOn) visit(dependency);
    visiting.delete(taskKey);
    visited.add(taskKey);
  }
  for (const taskKey of byKey.keys()) visit(taskKey);
}

/**
 * Persist Task-model-compatible objects for one Blueprint.
 * @param {{TaskModel: object, tasks: object[], blueprintId: string, session?: object}} options
 * @returns {{created: number, existing: number, taskKeys: string[], createdTaskKeys: string[]}}
 */
export async function persistBlueprintTasks({ TaskModel, tasks, blueprintId, session, signal } = {}) {
  if (!TaskModel || typeof TaskModel.findOne !== 'function' || typeof TaskModel.create !== 'function') {
    throw new TypeError('TaskModel with findOne() and create() is required');
  }
  if (blueprintId == null || !String(blueprintId).trim()) throw new TypeError('blueprintId is required');
  validateTasks(tasks, blueprintId);

  const createdKeys = [];
  let existing = 0;
  try {
    for (const task of tasks) {
      throwIfAborted(signal);
      let query = TaskModel.findOne({ blueprintId, taskKey: task.taskKey });
      if (session && query && typeof query.session === 'function') query = query.session(session);
      const found = await query;
      throwIfAborted(signal);
      if (found) {
        if (comparable(found) !== comparable(task)) {
          throw new Error(`existing task conflicts with requested data: ${task.taskKey}`);
        }
        existing += 1;
        continue;
      }
      throwIfAborted(signal);
      if (session) await TaskModel.create([task], { session });
      else await TaskModel.create(task);
      // Record ownership before checking cancellation so an in-flight write that
      // completed as the lease was lost can still be compensated safely.
      createdKeys.push(task.taskKey);
      throwIfAborted(signal);
    }
  } catch (error) {
    if (!session && createdKeys.length && typeof TaskModel.deleteMany === 'function') {
      try {
        await TaskModel.deleteMany({ blueprintId, taskKey: { $in: createdKeys } });
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Task persistence failed and compensating cleanup also failed');
      }
    }
    throw error;
  }

  return {
    created: createdKeys.length,
    existing,
    taskKeys: tasks.map((task) => task.taskKey),
    // Callers performing a later compensating action must never delete rows
    // that pre-dated this invocation and were merely confirmed as idempotent.
    createdTaskKeys: [...createdKeys],
  };
}

export default persistBlueprintTasks;
