import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { summary } from '../controllers/dashboardController.js';

const router = Router();
router.get('/', requireAuth, asyncHandler(summary));
export default router;
