import express from 'express';
import protect from '../middleware/auth.js';
import trackAiRequest from '../middleware/trackAiRequest.js';
import { getTopicMastery } from '../controllers/masteryController.js';

const router = express.Router();
router.use(protect);
router.get('/', trackAiRequest, getTopicMastery);
export default router;
