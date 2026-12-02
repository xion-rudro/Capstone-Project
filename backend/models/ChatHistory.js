import mongoose from 'mongoose';

const chatHistorySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  documentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document',
    required: true,
  },
  messages: [
    {
      role: {
        type: String,
        enum: ['user', 'assistant'],
        required: true,
      },
      content: {
        type: String,
        required: true,
      },
      relevantChunks: {
        type: [Number],
        default: [],
      },
      sources: [{
        fileName: { type: String, default: '' },
        pageNumber: { type: Number, min: 1 },
        chunkIndex: { type: Number },
      }],
      sourceBased: { type: Boolean, default: null },
      timestamp: {
        type: Date,
        default: Date.now,
      },
    },
  ],
});

chatHistorySchema.index({ userId: 1, documentId: 1 });

const ChatHistory = mongoose.model('ChatHistory', chatHistorySchema);
export default ChatHistory;
