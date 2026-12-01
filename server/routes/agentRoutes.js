import { Router } from 'express';
import { aiStatus, runProjectIntake, listExecutions, getExecution } from '../controllers/agentController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiRunLimiter } from '../middleware/rateLimiters.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();
router.use(requireAuth);
router.get('/status', aiStatus);
router.post('/project-intake/run', aiRunLimiter, asyncHandler(runProjectIntake));
router.get('/executions', asyncHandler(listExecutions));
router.get('/executions/:id', asyncHandler(getExecution));
export default router;
