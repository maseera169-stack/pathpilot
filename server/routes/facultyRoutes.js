import { Router } from 'express';
import { requireFaculty } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { overview, listStudents, getStudent, listProjects } from '../controllers/facultyController.js';

const router = Router();
router.use(requireFaculty); // every faculty route: verified token + role === 'faculty'
router.get('/overview', asyncHandler(overview));
router.get('/students', asyncHandler(listStudents));
router.get('/students/:id', asyncHandler(getStudent));
router.get('/projects', asyncHandler(listProjects));
export default router;
