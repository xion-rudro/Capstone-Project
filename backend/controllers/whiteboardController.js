import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Subject from '../models/Subject.js';
import Whiteboard from '../models/Whiteboard.js';

const contexts = new Set(['personal', 'flashcards', 'ai-chat', 'ai-actions']);
const makeScopeId = (contextKey, documentId) => `${contextKey}:${documentId || 'general'}`;
const elementTypes = new Set(['text', 'sticky', 'rectangle', 'ellipse', 'arrow', 'connector', 'mindmap', 'flashcard']);
const safeElement = (element) => element && typeof element === 'object'
  && typeof element.id === 'string' && element.id.length <= 120
  && elementTypes.has(element.type)
  && ['x', 'y', 'width', 'height'].every((key) => Number.isFinite(element[key]))
  && element.x >= -10 && element.x <= 110 && element.y >= -10 && element.y <= 110
  && element.width >= 1 && element.width <= 100 && element.height >= 1 && element.height <= 100
  && (element.text === undefined || (typeof element.text === 'string' && element.text.length <= 10000))
  && (element.title === undefined || (typeof element.title === 'string' && element.title.length <= 160))
  && (element.color === undefined || (typeof element.color === 'string' && /^#[0-9a-f]{6}$/i.test(element.color)))
  && (element.reverseX === undefined || typeof element.reverseX === 'boolean');
const safeStroke = (stroke) => stroke && typeof stroke === 'object'
  && ['pen', 'eraser'].includes(stroke.tool)
  && Array.isArray(stroke.points) && stroke.points.length >= 1 && stroke.points.length <= 5000
  && stroke.points.every((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)
  && Number.isFinite(stroke.width) && stroke.width >= 1 && stroke.width <= 60
  && typeof stroke.color === 'string' && /^#[0-9a-f]{6}$/i.test(stroke.color);

const validateScope = async ({ userId, documentId, subjectId, topicId, contextKey }) => {
  if (!contexts.has(contextKey)) return { error: 'Invalid whiteboard context' };
  if (documentId && !mongoose.isValidObjectId(documentId)) return { error: 'Invalid document ID' };
  if (subjectId && !mongoose.isValidObjectId(subjectId)) return { error: 'Invalid subject ID' };
  if (topicId && !mongoose.isValidObjectId(topicId)) return { error: 'Invalid topic ID' };
  let document = null;
  if (documentId) {
    document = await Document.findOne({ _id: documentId, userId }).select('_id subjectId topicId title');
    if (!document) return { notFound: true };
  }
  if (document && subjectId && String(document.subjectId || '') !== String(subjectId)) return { error: 'A document whiteboard must use that document’s subject' };
  if (document && topicId && String(document.topicId || '') !== String(topicId)) return { error: 'A document whiteboard must use that document’s topic' };
  const resolvedSubjectId = subjectId || document?.subjectId;
  const resolvedTopicId = topicId || document?.topicId;
  if (resolvedTopicId && !resolvedSubjectId) return { error: 'Choose a subject for this topic' };
  if (resolvedSubjectId) {
    const subject = await Subject.findOne({ _id: resolvedSubjectId, userId });
    if (!subject) return { error: 'Subject not found' };
    if (resolvedTopicId && !subject.topics.id(resolvedTopicId)) return { error: 'Topic does not belong to this subject' };
  }
  return { document };
};

export const getWhiteboard = async (req, res, next) => {
  try {
    const contextKey = req.query.contextKey || 'personal';
    const documentId = req.query.documentId || '';
    const scope = await validateScope({ userId: req.user._id, documentId, contextKey });
    if (scope.error) return res.status(400).json({ success: false, error: scope.error });
    if (scope.notFound) return res.status(404).json({ success: false, error: 'Document not found' });
    const board = await Whiteboard.findOne({ userId: req.user._id, scopeId: makeScopeId(contextKey, documentId) });
    return res.status(200).json({ success: true, data: board });
  } catch (error) { return next(error); }
};

export const saveWhiteboard = async (req, res, next) => {
  try {
    const { contextKey = 'personal', documentId = '', subjectId = '', topicId = '', title = '', elements = [], strokes = [], noteHtml = '', zoom = 1 } = req.body;
    const scope = await validateScope({ userId: req.user._id, documentId, subjectId, topicId, contextKey });
    if (scope.error) return res.status(400).json({ success: false, error: scope.error });
    if (scope.notFound) return res.status(404).json({ success: false, error: 'Document not found' });
    if (typeof title !== 'string' || title.trim().length > 100) return res.status(400).json({ success: false, error: 'Title must be 100 characters or fewer' });
    if (!Array.isArray(elements) || elements.length > 100 || !elements.every(safeElement)) return res.status(400).json({ success: false, error: 'Whiteboard must contain up to 100 supported elements' });
    if (!Array.isArray(strokes) || strokes.length > 500 || !strokes.every(safeStroke)) return res.status(400).json({ success: false, error: 'Whiteboard contains invalid or too many drawing strokes' });
    if (typeof noteHtml !== 'string' || noteHtml.length > 50000) return res.status(400).json({ success: false, error: 'Text notes are too large' });
    const nextZoom = Number(zoom);
    if (!Number.isFinite(nextZoom) || nextZoom < 0.5 || nextZoom > 2.5) return res.status(400).json({ success: false, error: 'Zoom must be between 50% and 250%' });
    const inheritedSubject = scope.document?.subjectId;
    const inheritedTopic = scope.document?.topicId;
    const board = await Whiteboard.findOneAndUpdate(
      { userId: req.user._id, scopeId: makeScopeId(contextKey, documentId) },
      { userId: req.user._id, documentId: scope.document?._id || null, contextKey, scopeId: makeScopeId(contextKey, documentId), subjectId: subjectId || inheritedSubject || null, topicId: topicId || inheritedTopic || null, title: title.trim() || 'Untitled whiteboard', elements, strokes, noteHtml, zoom: nextZoom },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.status(200).json({ success: true, data: board });
  } catch (error) { return next(error); }
};

export const importWhiteboardContent = async (req, res, next) => {
  try {
    const { contextKey = 'personal', documentId = '', title = '', content = '', elements = [] } = req.body;
    const scope = await validateScope({ userId: req.user._id, documentId, contextKey });
    if (scope.error) return res.status(400).json({ success: false, error: scope.error });
    if (scope.notFound) return res.status(404).json({ success: false, error: 'Document not found' });
    if (typeof title !== 'string' || title.length > 160) return res.status(400).json({ success: false, error: 'Whiteboard import title is invalid' });
    const additions = Array.isArray(elements) ? elements : [];
    if (elements !== undefined && !Array.isArray(elements)) return res.status(400).json({ success: false, error: 'Whiteboard elements must be a list' });
    const hasContent = typeof content === 'string' && Boolean(content.trim());
    if (!hasContent && (!additions.length || additions.length > 30 || !additions.every(safeElement))) return res.status(400).json({ success: false, error: 'Provide note text or supported whiteboard elements' });
    if (typeof content !== 'string' || content.trim().length > 10000) return res.status(400).json({ success: false, error: 'Imported text must contain 10,000 characters or fewer' });
    let board = await Whiteboard.findOne({ userId: req.user._id, scopeId: makeScopeId(contextKey, documentId) });
    if (!board) board = new Whiteboard({ userId: req.user._id, documentId: scope.document?._id || null, contextKey, scopeId: makeScopeId(contextKey, documentId), subjectId: scope.document?.subjectId || null, topicId: scope.document?.topicId || null, title: title.trim().slice(0, 100) || 'Study whiteboard' });
    if (hasContent) {
      const y = board.elements.length ? Math.min(82, 12 + (board.elements.length % 5) * 14) : 12;
      board.elements.push({ id: new mongoose.Types.ObjectId().toString(), type: 'sticky', text: content.trim(), x: 8 + (board.elements.length % 3) * 27, y, width: 25, height: 18, color: '#fff2b8', title: title.trim().slice(0, 100) });
    }
    board.elements.push(...additions);
    if (board.elements.length > 100) return res.status(400).json({ success: false, error: 'This whiteboard has reached the 100-element limit' });
    await board.save();
    return res.status(200).json({ success: true, data: board });
  } catch (error) { return next(error); }
};
