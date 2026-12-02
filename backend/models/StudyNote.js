import mongoose from 'mongoose';

const studyNoteSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
  topicId: { type: mongoose.Schema.Types.ObjectId, default: null },
  type: { type: String, enum: ['note', 'highlight', 'bookmark', 'ai-explanation', 'summary', 'chat'], default: 'note' },
  title: { type: String, trim: true, maxlength: 160, default: '' },
  content: { type: String, trim: true, maxlength: 10000, default: '' },
  selectedText: { type: String, trim: true, maxlength: 5000, default: '' },
  // AI summaries and chat answers may describe the full document rather than one page.
  pageNumber: { type: Number, min: 1, default: null },
  color: { type: String, enum: ['yellow', 'blue', 'green', 'pink', 'purple'], default: 'yellow' },
}, { timestamps: true });

studyNoteSchema.index({ userId: 1, documentId: 1, pageNumber: 1 });
studyNoteSchema.index({ userId: 1, updatedAt: -1 });

export default mongoose.model('StudyNote', studyNoteSchema);
