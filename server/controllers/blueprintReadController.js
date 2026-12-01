import mongoose from 'mongoose';
import Blueprint from '../models/Blueprint.js';
import Task from '../models/Task.js';
import { createBlueprintReadController } from './blueprintReadControllerCore.js';

export const getBlueprint = createBlueprintReadController({
  BlueprintModel: Blueprint,
  TaskModel: Task,
  validObjectId: mongoose.isValidObjectId,
});
