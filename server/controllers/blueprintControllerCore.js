import { HttpError } from '../utils/HttpError.js';

const notFound = () => new HttpError(404, 'Project not found.', 'NOT_FOUND');

// Dependencies are injectable so the HTTP boundary can be tested without Gemini or MongoDB.
export function createBlueprintController({
  ProjectModel,
  TaskModel,
  validObjectId,
  aiConfig,
  aiConfigProblem,
  blueprintCreator,
  pipeline,
  planningGaps,
} = {}) {
  return async function runBlueprint(req, res) {
    const projectId = req.params.id;
    if (!validObjectId(projectId)) throw notFound();

    // Enforce ownership in the database query; never accept studentId from the request.
    const project = await ProjectModel.findOne({ _id: projectId, studentId: req.student._id });
    if (!project) throw notFound();
    if (project.status !== 'submitted') {
      throw new HttpError(409, 'Submit the project before generating its Blueprint.', 'NOT_SUBMITTED');
    }

    const gaps = planningGaps(project);
    if (gaps.length) {
      throw new HttpError(409, `Complete the project planning details first: ${gaps.join(', ')}.`, 'PLANNING_INCOMPLETE');
    }

    const cfg = aiConfig();
    const problem = aiConfigProblem(cfg);
    if (problem) throw new HttpError(503, problem, 'AI_NOT_CONFIGURED');

    const blueprint = await blueprintCreator({ student: req.student, project, cfg });
    let result;
    try {
      result = await pipeline({
        blueprint,
        student: req.student,
        project,
        TaskModel,
      });
    } catch (error) {
      if (error?.code === 'BLUEPRINT_LEASE_LOST') {
        throw new HttpError(409, 'This Blueprint generation was interrupted. Please refresh and start a new generation if needed.', 'BLUEPRINT_RUN_INTERRUPTED');
      }
      if (error?.code === 'BLUEPRINT_HEARTBEAT_FAILED') {
        throw new HttpError(503, 'We could not confirm that this Blueprint generation is still active. Please refresh its status before trying again.', 'BLUEPRINT_HEARTBEAT_UNAVAILABLE');
      }
      throw error;
    }

    // Do not return the private input snapshot or provider diagnostics to the browser.
    res.status(200).json({
      blueprint: {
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
        completedAt: blueprint.completedAt,
      },
      tasks: result.tasks || [],
      needsInput: result.needsInput === true,
    });
  };
}

