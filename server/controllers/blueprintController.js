import mongoose from 'mongoose';
import Project from '../models/Project.js';
import Task from '../models/Task.js';
import { getAiConfig, configProblem } from '../services/aiService.js';
import { createBlueprint } from '../services/blueprintService.js';
import { executeFourAgentBlueprint } from '../services/blueprintPipeline.js';
import { planningGaps } from '../utils/planning.js';
import { createBlueprintController } from './blueprintControllerCore.js';

export const runBlueprint = createBlueprintController({
  ProjectModel: Project,
  TaskModel: Task,
  validObjectId: mongoose.isValidObjectId,
  aiConfig: getAiConfig,
  aiConfigProblem: configProblem,
  blueprintCreator: createBlueprint,
  pipeline: executeFourAgentBlueprint,
  planningGaps,
});
