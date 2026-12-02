import express from "express";
import {
    generateFlashcards,
    generateSummary,
    explainConcept
    
} from '../controllers/aiController.js';
import protect from '../middleware/auth.js';

const router = express.Router();

router.use(protect);

router.post('/generate-flashcards', generateFlashcards);
router.post('/generate-summary', generateSummary);
router.post('/explain-concept', explainConcept);

export default router;
