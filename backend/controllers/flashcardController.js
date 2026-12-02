import mongoose from 'mongoose';
import Flashcard from '../models/Flashcard.js';

const reviewRatings = new Set(['again', 'hard', 'good', 'easy']);
const qualityByRating = { again: 0, hard: 3, good: 4, easy: 5 };

const scheduleReview = (card, rating, now) => {
  const quality = qualityByRating[rating];
  let easeFactor = Number.isFinite(card.easeFactor) ? card.easeFactor : 2.5;
  let repetitions = Number.isFinite(card.repetitions) ? card.repetitions : 0;
  let intervalDays = Number.isFinite(card.intervalDays) ? card.intervalDays : 0;

  easeFactor = Math.max(1.3, easeFactor + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    repetitions += 1;
    if (repetitions === 1) intervalDays = rating === 'easy' ? 4 : 1;
    else if (repetitions === 2) intervalDays = rating === 'easy' ? 10 : 6;
    else {
      const ratingMultiplier = rating === 'hard' ? 0.85 : rating === 'easy' ? 1.3 : 1;
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor * ratingMultiplier));
    }
  }

  const nextReviewAt = new Date(now);
  nextReviewAt.setDate(nextReviewAt.getDate() + intervalDays);
  card.easeFactor = easeFactor;
  card.repetitions = repetitions;
  card.intervalDays = intervalDays;
  card.nextReviewAt = nextReviewAt;
  card.lastReviewed = now;
  card.reviewCount = (card.reviewCount || 0) + 1;
  card.reviewHistory.push({ rating, reviewedAt: now, intervalDays });
};

export const getFlashcards = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.documentId)) return res.status(400).json({ success: false, error: 'Invalid document ID' });
    const flashcards = await Flashcard.find({ userId: req.user._id, documentId: req.params.documentId })
      .populate('documentId', 'title fileName subjectId topicId').sort({ createdAt: -1 });
    return res.status(200).json({ success: true, count: flashcards.length, data: flashcards });
  } catch (error) { return next(error); }
};

export const getAllFlashcardSets = async (req, res, next) => {
  try {
    const flashcards = await Flashcard.find({ userId: req.user._id })
      .populate('documentId', 'title subjectId topicId').sort({ createdAt: -1 });
    return res.status(200).json({ success: true, count: flashcards.length, data: flashcards });
  } catch (error) { return next(error); }
};

export const reviewFlashcard = async (req, res, next) => {
  try {
    const cardId = req.params.cardId;
    const rating = req.body?.rating || 'good';
    if (!mongoose.isValidObjectId(cardId)) return res.status(400).json({ success: false, error: 'Invalid card ID' });
    if (!reviewRatings.has(rating)) return res.status(400).json({ success: false, error: 'Choose Again, Hard, Good, or Easy' });
    const flashcardSet = await Flashcard.findOne({ 'cards._id': cardId, userId: req.user._id });
    if (!flashcardSet) return res.status(404).json({ success: false, error: 'Flashcard set or card not found' });
    const card = flashcardSet.cards.id(cardId);
    const now = new Date();
    scheduleReview(card, rating, now);
    await flashcardSet.save();
    return res.status(200).json({ success: true, data: { card, nextReviewAt: card.nextReviewAt, intervalDays: card.intervalDays }, message: 'Review saved and next review scheduled' });
  } catch (error) { return next(error); }
};

export const toggleStarFlashcard = async (req, res, next) => {
  try {
    const cardId = req.params.cardId;
    if (!mongoose.isValidObjectId(cardId)) return res.status(400).json({ success: false, error: 'Invalid card ID' });
    const flashcardSet = await Flashcard.findOne({ 'cards._id': cardId, userId: req.user._id });
    if (!flashcardSet) return res.status(404).json({ success: false, error: 'Flashcard set or card not found' });
    const card = flashcardSet.cards.id(cardId);
    card.isStarred = !card.isStarred;
    await flashcardSet.save();
    return res.status(200).json({ success: true, data: flashcardSet, message: `Flashcard ${card.isStarred ? 'starred' : 'unstarred'}` });
  } catch (error) { return next(error); }
};

export const deleteFlashcardSet = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, error: 'Flashcard set not found' });
    const flashcardSet = await Flashcard.findOne({ _id: req.params.id, userId: req.user._id });
    if (!flashcardSet) return res.status(404).json({ success: false, error: 'Flashcard set not found' });
    await flashcardSet.deleteOne();
    return res.status(200).json({ success: true, data: flashcardSet, message: 'Flashcard set deleted successfully' });
  } catch (error) { return next(error); }
};
