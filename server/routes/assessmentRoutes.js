import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { listSkills, getQuestions, submit, history, getOne } from '../controllers/assessmentController.js';

const router = Router();
router.use(requireAuth);
router.get('/skills', asyncHandler(listSkills));
router.get('/skills/:skill', asyncHandler(getQuestions));
router.post('/skills/:skill/submit', asyncHandler(submit));
router.get('/', asyncHandler(history));
router.get('/:id', asyncHandler(getOne));
export default router;
