import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Flashcard from '../models/Flashcard.js';
import * as geminiService from '../utils/geminiService.js';
import { findRelevantChunks, chunkPages } from '../utils/textChunker.js';
import { extractTextFromPDF } from '../utils/pdfParser.js';
import { getGridFSBucket } from '../config/gridfs.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const streamToBuffer = (stream) => new Promise((resolve, reject) => {
  const chunks = [];
  stream.on('data', (chunk) => chunks.push(chunk));
  stream.once('error', reject);
  stream.once('end', () => resolve(Buffer.concat(chunks)));
});

const ensurePageAwareDocument = async (document, userId) => {
  if (document.chunks?.some((chunk) => Number(chunk.pageNumber) > 0) || (!document.fileId && !document.filePath)) return document;
  try {
    let pdfBuffer;
    if (document.fileId) {
      const bucket = getGridFSBucket();
      const [storedFile] = await bucket.find({ _id: document.fileId, 'metadata.userId': userId }).limit(1).toArray();
      if (!storedFile) return document;
      pdfBuffer = await streamToBuffer(bucket.openDownloadStream(document.fileId));
    } else {
      const legacyPath = path.join(__dirname, '../uploads/documents', path.basename(document.filePath));
      pdfBuffer = await fs.readFile(legacyPath);
    }
    const parsed = await extractTextFromPDF(pdfBuffer);
    const chunks = chunkPages(parsed.pages, 500, 50);
    if (!chunks.length) return document;
    document.extractedText = parsed.text;
    document.numPages = parsed.numPages;
    document.pages = parsed.pages.map((page) => ({ pageNumber: page.num, text: page.text }));
    document.chunks = chunks;
    await document.save();
  } catch (error) {
    console.warn('Could not upgrade this PDF to page-aware search:', error.message);
  }
  return document;
};

export const generateFlashcards = async (req, res, next) => {
  try {
    const { documentId, count = 10 } = req.body;

    if (!documentId) {
      return res.status(400).json({
        success: false,
        error: 'Please provide documentId',
        statusCode: 400,
      });
    }

    const requestedCount = Number(count);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 30) {
      return res.status(400).json({
        success: false,
        error: 'Flashcard count must be an integer between 1 and 30',
        statusCode: 400,
      });
    }

    let document = await Document.findOne({
      _id: documentId,
      userId: req.user._id,
      status: 'ready',
    });

    if (!document) {
      return res.status(404).json({
        success: false,
        error: 'Document not found or not ready',
        statusCode: 404,
      });
    }

    // Generate flashcards using Gemini
    const cards = await geminiService.generateFlashcards(
      document.extractedText,
      requestedCount
    );

    if (!cards.length) {
      return res.status(502).json({
        success: false,
        error: 'The AI could not create flashcards from this document. Try again.',
        statusCode: 502,
      });
    }

    // Save to database
    const flashcardSet = await Flashcard.create({
      userId: req.user._id,
      documentId: document._id,
      cards: cards.map((card) => ({
        question: card.question,
        answer: card.answer,
        difficulty: card.difficulty,
        reviewCount: 0,
        isStarred: false,
      })),
    });

    res.status(201).json({
      success: true,
      data: flashcardSet,
      message: 'Flashcards generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Generate summary from document
// @route   POST /api/ai/generate-summary
// @access  Private
export const generateSummary = async (req, res, next) => {
  try {
    const { documentId } = req.body;

    if (!documentId) {
      return res.status(400).json({
        success: false,
        error: 'Please provide documentId',
        statusCode: 400,
      });
    }

    const document = await Document.findOne({
      _id: documentId,
      userId: req.user._id,
      status: 'ready',
    });

    if (!document) {
      return res.status(404).json({
        success: false,
        error: 'Document not found or not ready',
        statusCode: 404,
      });
    }

    const summary = await geminiService.generateSummary(document.extractedText);

    res.status(200).json({
      success: true,
      data: {
        documentId: document._id,
        title: document.title,
        summary,
      },
      message: 'Summary generated successfully',
    });
  } catch (error) {
    next(error);
  }
};
// @desc    Explain concept from document
// @route   POST /api/ai/explain-concept
// @access  Private
export const explainConcept = async (req, res, next) => {
  try {
    const { documentId, concept } = req.body;

    if (!documentId || !concept) {
      return res.status(400).json({
        success: false,
        error: 'Please provide documentId and concept',
        statusCode: 400,
      });
    }

    const document = await Document.findOne({
      _id: documentId,
      userId: req.user._id,
      status: 'ready',
    });

    if (!document) {
      return res.status(404).json({
        success: false,
        error: 'Document not found or not ready',
        statusCode: 404,
      });
    }

    // Find relevant chunks for the concept
    const relevantChunks = findRelevantChunks(document.chunks, concept, 3);
    const context = relevantChunks.map((c) => c.content).join('\n\n');

    // Generate explanation using Gemini
    const explanation = await geminiService.explainConcept(concept, context);

    res.status(200).json({
      success: true,
      data: {
        concept,
        explanation,
        relevantChunks: relevantChunks.map((c) => c.chunkIndex),
      },
      message: 'Explanation generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const assistWhiteboard = async (req, res, next) => {
  try {
    const { action = 'explain', documentId, elements = [] } = req.body;
    if (!['explain', 'improve'].includes(action)) return res.status(400).json({ success: false, error: 'Choose explain or improve' });
    if (!Array.isArray(elements) || elements.length > 100) return res.status(400).json({ success: false, error: 'Provide up to 100 diagram elements' });
    if (documentId && !mongoose.isValidObjectId(documentId)) return res.status(400).json({ success: false, error: 'Invalid document ID' });
    const boardText = elements.map((element) => `${element.type || 'item'}: ${String(element.text || element.title || '').slice(0, 300)}`).join('\n');
    if (!boardText.trim()) return res.status(400).json({ success: false, error: 'Add a diagram or some whiteboard text first' });
    let sourceText = '';
    let citations = [];
    if (documentId) {
      const document = await Document.findOne({ _id: documentId, userId: req.user._id, status: 'ready' });
      if (!document) return res.status(404).json({ success: false, error: 'Document not found or not ready' });
      await ensurePageAwareDocument(document, req.user._id);
      const chunks = findRelevantChunks(document.chunks, boardText.split('\n').slice(0, 8).join(' '), 5);
      sourceText = chunks.map((chunk) => chunk.content).join('\n\n');
      citations = [...new Map(chunks.filter((chunk) => Number(chunk.pageNumber) > 0).map((chunk) => [chunk.pageNumber, { fileName: document.fileName, pageNumber: chunk.pageNumber }])).values()];
    }
    const result = await geminiService.assistWhiteboard(action, boardText, sourceText);
    return res.status(200).json({ success: true, data: { result, citations } });
  } catch (error) { return next(error); }
};

