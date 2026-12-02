import express from 'express';
import { getDashboard } from '../controllers/progressController.js';
import { createStudyPlan, deleteStudyPlan, getStudyPlan, rescheduleStudyTask, updateStudyTask } from '../controllers/studyPlanController.js';
import protect from '../middleware/auth.js';
import trackAiRequest from '../middleware/trackAiRequest.js';

const router = express.Router();

router.use(protect);

router.get('/dashboard', getDashboard);
router.get('/study-plan', getStudyPlan);
router.post('/study-plan', trackAiRequest, createStudyPlan);
router.delete('/study-plan', deleteStudyPlan);
router.patch('/study-plan/tasks/:dayNumber/:taskIndex', updateStudyTask);
router.post('/study-plan/reschedule', rescheduleStudyTask);

export default router;
