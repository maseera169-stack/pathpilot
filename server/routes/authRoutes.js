import { Router } from 'express';
import { register, login, facultyLogin, logout, me } from '../controllers/authController.js';
import { requireAnyAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();
router.post('/register', authLimiter, asyncHandler(register));
router.post('/login', authLimiter, asyncHandler(login));
router.post('/faculty/login', authLimiter, asyncHandler(facultyLogin));
router.post('/logout', logout);
router.get('/me', requireAnyAuth, asyncHandler(me));
export default router;
