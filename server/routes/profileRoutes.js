import { Router } from 'express';
import { getProfile, updateProfile, updateSkills } from '../controllers/profileController.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();
router.use(requireAuth);
router.get('/', getProfile);
router.put('/', asyncHandler(updateProfile));
router.put('/skills', asyncHandler(updateSkills));
export default router;
