import { HttpError } from '../utils/HttpError.js';

const notFound = () => new HttpError(404, 'Blueprint not found.', 'NOT_FOUND');
const hasSort = (query) => query && typeof query.sort === 'function';

async function resolveQuery(query, sort) {
  let current = query;
  if (sort && hasSort(current)) current = current.sort(sort);
  if (current && typeof current.lean === 'function') current = current.lean();
  return await current;
}

function safeBlueprint(blueprint) {
  return {
    id: blueprint._id,
    projectId: blueprint.projectId,
    projectTitle: blueprint.projectTitle,
    version: blueprint.version,
    status: blueprint.status,
    steps: blueprint.steps,
    outputs: blueprint.outputs,
    failedStep: blueprint.failedStep,
    errorCode: blueprint.errorCode,
    errorMessage: blueprint.errorMessage,
    createdAt: blueprint.createdAt,
    updatedAt: blueprint.updatedAt,
    startedAt: blueprint.startedAt,
    completedAt: blueprint.completedAt,
  };
}

function safeTask(task) {
  return {
    id: task._id,
    taskKey: task.taskKey,
    title: task.title,
    description: task.description,
    phase: task.phase,
    category: task.category,
    week: task.week,
    assigneeMemberId: task.assigneeMemberId,
    assigneeName: task.assigneeName,
    estimatedHours: task.estimatedHours,
    dependsOn: task.dependsOn,
    deliverable: task.deliverable,
    status: task.status,
    completedAt: task.completedAt,
  };
}

// Read-only status endpoint. Ownership is enforced in both database queries.
export function createBlueprintReadController({ BlueprintModel, TaskModel, validObjectId } = {}) {
  return async function getBlueprint(req, res) {
    const projectId = req.params.id;
    if (!validObjectId(projectId)) throw notFound();

    const blueprintId = req.params.blueprintId;
    if (blueprintId && !validObjectId(blueprintId)) throw notFound();

    const blueprintQuery = {
      projectId,
      studentId: req.student._id,
      ...(blueprintId ? { _id: blueprintId } : {}),
    };
    const blueprint = await resolveQuery(
      BlueprintModel.findOne(blueprintQuery),
      blueprintId ? null : { version: -1, createdAt: -1 },
    );
    if (!blueprint) throw notFound();

    const tasksQuery = TaskModel.find({
      blueprintId: blueprint._id,
      projectId,
      studentId: req.student._id,
    });
    const tasks = await resolveQuery(tasksQuery, { week: 1, taskKey: 1 });

    res.status(200).json({
      blueprint: safeBlueprint(blueprint),
      tasks: (tasks || []).map(safeTask),
    });
  };
}
