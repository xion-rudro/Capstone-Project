import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Flashcard from '../models/Flashcard.js';
import Quiz from '../models/Quiz.js';
import ChatHistory from '../models/ChatHistory.js';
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

// @desc    Generate flashcards from document
// @route   POST /api/ai/generate-flashcards
// @access  Private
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

// @desc    Generate quiz from document
// @route   POST /api/ai/generate-quiz
// @access  Private
export const generateQuiz = async (req, res, next) => {
  try {
    const { documentId, numQuestions = 5, title } = req.body;

    if (!documentId) {
      return res.status(400).json({
        success: false,
        error: 'Please provide documentId',
        statusCode: 400,
      });
    }

    const requestedCount = Number(numQuestions);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 20) {
      return res.status(400).json({
        success: false,
        error: 'Question count must be an integer between 1 and 20',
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

    document = await ensurePageAwareDocument(document, req.user._id);
    const pagesByNumber = new Map();
    (document.pages || []).forEach((page) => {
      if (Number.isInteger(Number(page.pageNumber)) && Number(page.pageNumber) > 0 && page.text?.trim()) {
        pagesByNumber.set(Number(page.pageNumber), page.text);
      }
    });
    if (!pagesByNumber.size) {
      (document.chunks || []).forEach((chunk) => {
        const pageNumber = Number(chunk.pageNumber);
        if (Number.isInteger(pageNumber) && pageNumber > 0 && chunk.content?.trim()) {
          pagesByNumber.set(pageNumber, `${pagesByNumber.get(pageNumber) || ''}\n${chunk.content}`.trim());
        }
      });
    }
    const sourcePages = pagesByNumber.size
      ? [...pagesByNumber.entries()].map(([pageNumber, text]) => ({ pageNumber, text }))
      : [{ pageNumber: null, text: document.extractedText || '' }];

    // Generate questions with page-level source evidence for the result links.
    const questions = await geminiService.generateQuiz(sourcePages, requestedCount);

    if (!questions.length) {
      return res.status(502).json({
        success: false,
        error: 'The AI could not create quiz questions from this document. Try again.',
        statusCode: 502,
      });
    }

    // Save to database
    const quiz = await Quiz.create({
      userId: req.user._id,
      documentId: document._id,
      title: title || `${document.title} - Quiz`,
      questions: questions,
      totalQuestions: questions.length,
      userAnswers: [],
      score: 0,
    });
    const safeQuiz = quiz.toObject();
    safeQuiz.questions.forEach((question) => delete question.correctAnswer);

    res.status(201).json({
      success: true,
      data: safeQuiz,
      message: 'Quiz generated successfully',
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

    await ensurePageAwareDocument(document, req.user._id);
    const summary = await geminiService.generateSummary(document.extractedText);
    const summarySources = findRelevantChunks(document.chunks, summary, 5);
    const citations = [...new Map(summarySources.filter((chunk) => Number(chunk.pageNumber) > 0).map((chunk) => [chunk.pageNumber, { fileName: document.fileName, pageNumber: chunk.pageNumber, chunkIndex: chunk.chunkIndex }])).values()];

    res.status(200).json({
      success: true,
      data: {
        documentId: document._id,
        title: document.title,
        summary,
        sourceFileName: document.fileName,
        citations,
      },
      message: 'Summary generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Chat with document
// @route   POST /api/ai/chat
// @access  Private
export const chat = async (req, res, next) => {
  try {
    const { documentId, question } = req.body;

    if (!documentId || !question) {
      return res.status(400).json({
        success: false,
        error: 'Please provide documentId and question',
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

    await ensurePageAwareDocument(document, req.user._id);
    const relevantChunks = findRelevantChunks(document.chunks, question, 4);
    const chunkIndices = relevantChunks.map((chunk) => chunk.chunkIndex);

    // Get or create chat history
    let chatHistory = await ChatHistory.findOne({
      userId: req.user._id,
      documentId: document._id,
    });

    if (!chatHistory) {
      chatHistory = await ChatHistory.create({
        userId: req.user._id,
        documentId: document._id,
        messages: [],
      });
    }

    // Generate response using Gemini
    const grounded = await geminiService.chatWithContext(question, relevantChunks, chatHistory.messages);
    const answer = grounded.answer;
    const citations = grounded.supported ? [...new Map(relevantChunks.filter((chunk) => Number(chunk.pageNumber) > 0).map((chunk) => [chunk.pageNumber, { fileName: document.fileName, pageNumber: chunk.pageNumber, chunkIndex: chunk.chunkIndex }])).values()] : [];

    // Save conversation
    chatHistory.messages.push(
      {
        role: 'user',
        content: question,
        timestamp: new Date(),
        relevantChunks: [],
      },
      {
        role: 'assistant',
        content: answer,
        timestamp: new Date(),
        relevantChunks: chunkIndices,
        sources: citations,
        sourceBased: grounded.supported,
      }
    );

    await chatHistory.save();

    res.status(200).json({
      success: true,
      data: {
        question,
        answer,
        relevantChunks: chunkIndices,
        citations,
        sourceFileName: document.fileName,
        sourceBased: grounded.supported,
        chatHistoryId: chatHistory._id,
      },
      message: 'Response generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const createMindMap = async (req, res, next) => {
  try {
    const { documentId, topic } = req.body;
    if (!documentId || typeof topic !== 'string' || !topic.trim() || topic.trim().length > 160) return res.status(400).json({ success: false, error: 'Provide a document and a topic of 160 characters or fewer' });
    const document = await Document.findOne({ _id: documentId, userId: req.user._id, status: 'ready' });
    if (!document) return res.status(404).json({ success: false, error: 'Document not found or not ready' });
    await ensurePageAwareDocument(document, req.user._id);
    const sourceChunks = findRelevantChunks(document.chunks, topic, 6);
    if (!sourceChunks.length) return res.status(422).json({ success: false, error: 'No relevant passage was found in this PDF for that topic' });
    const nodes = await geminiService.generateMindMap(topic.trim(), sourceChunks.map((chunk) => chunk.content).join('\n\n'));
    const rootId = nodes[0]?.id || 'root';
    const leaves = nodes.slice(1);
    const elements = [{ id: `mind-${Date.now()}-root`, type: 'sticky', title: 'Mind map', text: nodes[0]?.label || topic.trim(), x: 39, y: 8, width: 22, height: 12, color: '#d9f2e9' }];
    leaves.forEach((node, index) => {
      const column = index % 4;
      const row = Math.floor(index / 4);
      const x = 3 + column * 24;
      const y = 42 + row * 23;
      elements.push({ id: `mind-${Date.now()}-${index}`, type: 'sticky', title: 'Mind map idea', text: node.label, x, y, width: 20, height: 14, color: ['#fff2b8', '#e8e2ff', '#d9efff', '#ffe4df'][index % 4] });
      const nodeCenterX = x + 10;
      elements.push({ id: `mind-link-${Date.now()}-${index}`, type: 'connector', x: Math.min(50, nodeCenterX), y: 20, width: Math.max(3, Math.abs(nodeCenterX - 50)), height: y + 7 - 20, reverseX: nodeCenterX < 50, color: '#94a3b8', from: rootId, to: node.id });
    });
    const citations = [...new Map(sourceChunks.filter((chunk) => Number(chunk.pageNumber) > 0).map((chunk) => [chunk.pageNumber, { fileName: document.fileName, pageNumber: chunk.pageNumber }])).values()];
    return res.status(200).json({ success: true, data: { topic: topic.trim(), elements, citations } });
  } catch (error) { return next(error); }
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
    await ensurePageAwareDocument(document, req.user._id);
    const relevantChunks = findRelevantChunks(document.chunks, concept, 3);
    const context = relevantChunks.map((chunk) => chunk.content).join('\n\n');

    // Do not let an empty retrieval context turn into a general answer presented as source-based.
    const explanation = relevantChunks.length
      ? await geminiService.explainConcept(concept, context)
      : `I couldn't find a relevant passage about ${concept} in this PDF.`;

    res.status(200).json({
      success: true,
      data: {
        concept,
        explanation,
        relevantChunks: relevantChunks.map((chunk) => chunk.chunkIndex),
        citations: [...new Map(relevantChunks.filter((chunk) => Number(chunk.pageNumber) > 0).map((chunk) => [chunk.pageNumber, { fileName: document.fileName, pageNumber: chunk.pageNumber, chunkIndex: chunk.chunkIndex }])).values()],
      },
      message: 'Explanation generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get chat history for a document
// @route   GET /api/ai/chat-history/:documentId
// @access  Private
export const getChatHistory = async (req, res, next) => {
  try {
    const { documentId } = req.params;

    if (!documentId) {
      return res.status(400).json({
        success: false,
        error: 'Please provide documentId',
        statusCode: 400,
      });
    }

    const chatHistory = await ChatHistory.findOne({
      userId: req.user._id,
      documentId: documentId,
    }).select('messages'); // Only retrieve the messages array

    if (!chatHistory) {
      return res.status(200).json({
        success: true,
        data: [], // Return an empty array if no chat history found
        message: 'No chat history found for this document',
      });
    }

    res.status(200).json({
      success: true,
      data: chatHistory.messages,
      message: 'Chat history retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};
