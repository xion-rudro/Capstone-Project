import mongoose from 'mongoose';
import Document from '../models/Document.js';
import StudyNote from '../models/StudyNote.js';

const noteTypes = new Set(['note', 'highlight', 'bookmark', 'ai-explanation', 'summary', 'chat']);
const colors = new Set(['yellow', 'blue', 'green', 'pink', 'purple']);
const clean = (value, maxLength) => typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

export const listNotes = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.documentId) {
      if (!mongoose.isValidObjectId(req.query.documentId)) return res.status(400).json({ success: false, error: 'Invalid document ID' });
      filter.documentId = req.query.documentId;
    }
    if (req.query.subjectId) {
      if (!mongoose.isValidObjectId(req.query.subjectId)) return res.status(400).json({ success: false, error: 'Invalid subject ID' });
      filter.subjectId = req.query.subjectId;
    }
    if (req.query.topicId) {
      if (!mongoose.isValidObjectId(req.query.topicId)) return res.status(400).json({ success: false, error: 'Invalid topic ID' });
      filter.topicId = req.query.topicId;
    }
    if (req.query.type && noteTypes.has(req.query.type)) filter.type = req.query.type;
    const query = clean(req.query.q, 120);
    if (query) {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ title: new RegExp(escaped, 'i') }, { content: new RegExp(escaped, 'i') }, { selectedText: new RegExp(escaped, 'i') }];
    }
    const notes = await StudyNote.find(filter).populate('documentId', 'title fileName').sort({ updatedAt: -1 }).limit(200);
    return res.status(200).json({ success: true, data: notes });
  } catch (error) { return next(error); }
};

export const createNote = async (req, res, next) => {
  try {
    const { documentId, pageNumber, type = 'note', title = '', content = '', selectedText = '', color = 'yellow' } = req.body;
    if (!mongoose.isValidObjectId(documentId)) 
      return res.status(400).json({ success: false, error: 'Choose a valid document' });
    if (!noteTypes.has(type)) 
      return res.status(400).json({ success: false, error: 'Invalid note type' });
    if (!colors.has(color)) 
      return res.status(400).json({ success: false, error: 'Invalid highlight color' });
    const hasPageNumber = pageNumber !== undefined && pageNumber !== null && pageNumber !== '';
    if (hasPageNumber && (!Number.isInteger(Number(pageNumber)) || Number(pageNumber) < 1)) 
      return res.status(400).json({ success: false, error: 'Page number must be at least 1' });
    if (!hasPageNumber && !['summary', 'chat', 'ai-explanation'].includes(type)) 
      return res.status(400).json({ success: false, error: 'Choose a page for this saved item' });
    const document = await Document.findOne({ _id: documentId, userId: req.user._id }).select('_id subjectId topicId numPages');
    if (!document) return res.status(404).json({ success: false, error: 'Document not found' });
    if (hasPageNumber && document.numPages && Number(pageNumber) > document.numPages)
       return res.status(400).json({ success: false, error: 'Page number is beyond this document' });
    if (type !== 'bookmark' && !clean(content, 10000) && !clean(selectedText, 5000)) 
      return res.status(400).json({ success: false, error: 'Add note text or a selected passage' });

    const noteData = {
      userId: req.user._id, documentId: document._id, subjectId: document.subjectId || null, topicId: document.topicId || null,
      pageNumber: hasPageNumber ? Number(pageNumber) : null, type, title: clean(title, 160), content: clean(content, 10000), selectedText: clean(selectedText, 5000), color,
    };
    const note = type === 'bookmark'
      ? await StudyNote.findOneAndUpdate({ userId: req.user._id, documentId: document._id, pageNumber: Number(pageNumber), type: 'bookmark' }, noteData, { new: true, upsert: true, runValidators: true })
      : await StudyNote.create(noteData);
    return res.status(201).json({ success: true, data: note });
  } catch (error) { return next(error); }
};

export const updateNote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) 
      return res.status(404).json({ success: false, error: 'Note not found' });
    const note = await StudyNote.findOne({ _id: req.params.id, userId: req.user._id });
    if (!note) return res.status(404).json({ success: false, error: 'Note not found' });
    const { title, content, selectedText, color, pageNumber } = req.body;
    if (title !== undefined) note.title = clean(title, 160);
    if (content !== undefined) note.content = clean(content, 10000);
    if (selectedText !== undefined) note.selectedText = clean(selectedText, 5000);
    if (color !== undefined) {
      if (!colors.has(color)) 
        return res.status(400).json({ success: false, error: 'Invalid highlight color' });
      note.color = color;
    }
    if (pageNumber !== undefined) {
      const page = Number(pageNumber);
      const document = await Document.findOne({ _id: note.documentId, userId: req.user._id }).select('numPages');
      if (!Number.isInteger(page) || page < 1 || (document?.numPages && page > document.numPages)) 
        return res.status(400).json({ success: false, error: 'Invalid page number' });
      note.pageNumber = page;
    }
    await note.save();
    return res.status(200).json({ success: true, data: note });
  } catch (error) { return next(error); }
};

export const deleteNote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, error: 'Note not found' });
    const note = await StudyNote.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!note)
       return res.status(404).json({ success: false, error: 'Note not found' });
    return res.status(200).json({ success: true, message: 'Saved item deleted' });
  } catch (error) { return next(error); }
};
