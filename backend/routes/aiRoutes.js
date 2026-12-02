import express from "express";
import {
    generateFlashcards,
    generateSummary,
    explainConcept,
    assistWhiteboard

    
} from '../controllers/aiController.js';
import protect from '../middleware/auth.js';
import trackAiRequest from '../middleware/trackAiRequest.js';

const router = express.Router();

router.use(protect);
router.use(trackAiRequest);

router.post('/generate-flashcards', generateFlashcards);
router.post('/generate-summary', generateSummary);
router.post('/explain-concept', explainConcept);
router.post('/whiteboard-assist', assistWhiteboard);


export default router;

