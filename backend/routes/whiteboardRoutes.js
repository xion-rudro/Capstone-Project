import express from 'express';
import protect from '../middleware/auth.js';
import { getWhiteboard, importWhiteboardContent, saveWhiteboard } from '../controllers/whiteboardController.js';

const router = express.Router();
router.use(protect);
router.get('/', getWhiteboard);
router.put('/', saveWhiteboard);
router.post('/import', importWhiteboardContent);
export default router;
