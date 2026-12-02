import mongoose from 'mongoose';

const whiteboardSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
  topicId: { type: mongoose.Schema.Types.ObjectId, default: null },
  contextKey: { type: String, enum: ['personal', 'flashcards', 'ai-chat', 'ai-actions'], default: 'personal' },
  scopeId: { type: String, required: true },
  title: { type: String, trim: true, maxlength: 100, default: 'Untitled whiteboard' },
  elements: { type: [mongoose.Schema.Types.Mixed], default: [] },
  strokes: { type: [mongoose.Schema.Types.Mixed], default: [] },
  noteHtml: { type: String, default: '' },
  zoom: { type: Number, min: 0.5, max: 2.5, default: 1 },
}, { timestamps: true });

whiteboardSchema.index({ userId: 1, scopeId: 1 }, { unique: true });
whiteboardSchema.index({ userId: 1, updatedAt: -1 });

export default mongoose.model('Whiteboard', whiteboardSchema);
