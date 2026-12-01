import express from "express";
import {
    generateFlashcards,
    generateQuiz,
    generateSummary,
    chat,
    explainConcept,
    getChatHistory,
    createMindMap,
    assistWhiteboard
} from '../controllers/aiController.js';
import protect from '../middleware/auth.js';
import trackAiRequest from '../middleware/trackAiRequest.js';

const router = express.Router();

router.use(protect);
router.use(trackAiRequest);

router.post('/generate-flashcards', generateFlashcards);
router.post('/generate-quiz', generateQuiz);
router.post('/generate-summary', generateSummary);
router.post('/chat', chat);
router.post('/explain-concept', explainConcept);
router.post('/mind-map', createMindMap);
router.post('/whiteboard-assist', assistWhiteboard);
router.get('/chat-history/:documentId', getChatHistory);

export default router;
