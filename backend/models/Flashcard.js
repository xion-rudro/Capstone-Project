import mongoose from 'mongoose';

const flashcardSchema = new mongoose.Schema(
  {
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
    cards: [
      {
        question: {
          type: String,
          required: true,
        },
        answer: {
          type: String,
          required: true,
        },
        difficulty: {
          type: String,
          enum: ['easy', 'medium', 'hard'],
          default: 'medium',
        },
        lastReviewed: {
          type: Date,
          default: null,
        },
        reviewCount: {
          type: Number,
          default: 0,
        },
        isStarred: {
          type: Boolean,
          default: false,
        },
        nextReviewAt: { type: Date, default: null },
        intervalDays: { type: Number, min: 0, default: 0 },
        easeFactor: { type: Number, min: 1.3, default: 2.5 },
        repetitions: { type: Number, min: 0, default: 0 },
        reviewHistory: [{
          rating: { type: String, enum: ['again', 'hard', 'good', 'easy'], required: true },
          reviewedAt: { type: Date, default: Date.now },
          intervalDays: { type: Number, min: 0, default: 0 },
          responseTimeMs: { type: Number, min: 0, default: null },
        }],
      },
    ],
  },
  {
    timestamps: true,
  }
);

flashcardSchema.index({ userId: 1, documentId: 1 });

const Flashcard = mongoose.model('Flashcard', flashcardSchema);
export default Flashcard;
