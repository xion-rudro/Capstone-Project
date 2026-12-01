import Document from '../models/Document.js';
import Flashcard from '../models/Flashcard.js';
import Quiz from '../models/Quiz.js';
import StudyPlan from '../models/StudyPlan.js';
import Subject from '../models/Subject.js';

const percentage = (value, total) => (total ? Math.round((value / total) * 100) : null);

const getStudyStreak = (flashcardSets, quizzes) => {
  const activeDays = new Set();
  const addActivityDay = (value) => {
    if (value) activeDays.add(new Date(value).toISOString().slice(0, 10));
  };

  flashcardSets.forEach((set) => set.cards.forEach((card) => addActivityDay(card.lastReviewed)));
  quizzes.forEach((quiz) => addActivityDay(quiz.completedAt));

  const cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);
  if (!activeDays.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1);

  let streak = 0;
  while (activeDays.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
};

const buildRecommendations = (quizzes, documents, flashcardSets, subjects) => {
  const documentsById = new Map(documents.map((document) => [String(document._id), document]));
  const subjectsById = new Map(subjects.map((subject) => [String(subject._id), subject]));
  const topicResults = new Map();

  quizzes.filter((quiz) => quiz.completedAt).forEach((quiz) => {
    const document = documentsById.get(String(quiz.documentId?._id || quiz.documentId));
    if (!document) return;

    const subject = subjectsById.get(String(document.subjectId));
    const topic = subject && document.topicId ? subject.topics.id(document.topicId) : null;
    const key = topic ? String(topic._id) : String(document._id);
    const entry = topicResults.get(key) || {
      id: key,
      topicId: topic ? String(topic._id) : null,
      topic: topic?.name || document.title,
      subject: subject?.name || 'Uncategorized',
      scores: [],
      documents: new Map(),
      quizzes: [],
    };
    entry.scores.push(quiz.score);
    entry.documents.set(String(document._id), document);
    entry.quizzes.push(quiz);
    topicResults.set(key, entry);
  });

  return [...topicResults.values()]
    .map((entry) => {
      const averageScore = Math.round(entry.scores.reduce((sum, score) => sum + score, 0) / entry.scores.length);
      const topicDocuments = [...entry.documents.values()];
      const documentIds = new Set(topicDocuments.map((document) => String(document._id)));
      const relatedFlashcards = flashcardSets.filter((set) => documentIds.has(String(set.documentId?._id || set.documentId)));
      return {
        id: entry.id,
        topicId: entry.topicId,
        topic: entry.topic,
        subject: entry.subject,
        averageScore,
        attempts: entry.scores.length,
        documentId: topicDocuments[0]?._id,
        documentTitle: topicDocuments[0]?.title,
        documentCount: topicDocuments.length,
        flashcardSetCount: relatedFlashcards.length,
        quizCount: entry.quizzes.length,
        message: averageScore < 80
          ? `Your average is ${averageScore}%. Review this topic, then try another quiz.`
          : `You are doing well here. Keep this topic fresh with a quick practice session.`,
      };
    })
    .filter((recommendation) => recommendation.averageScore < 80)
    .sort((left, right) => left.averageScore - right.averageScore)
    .slice(0, 5);
};

const buildRecentActivity = (documents, quizzes, flashcardSets) => {
  const activities = [
    ...documents.map((document) => ({
      id: `document-${document._id}`,
      type: 'document',
      label: 'Opened document',
      description: document.title,
      timestamp: document.lastAccessed || document.updatedAt || document.createdAt,
      link: `/documents/${document._id}`,
    })),
    ...quizzes.map((quiz) => ({
      id: `quiz-${quiz._id}`,
      type: 'quiz',
      label: quiz.completedAt ? 'Completed quiz' : 'Quiz ready',
      description: quiz.title,
      timestamp: quiz.completedAt || quiz.createdAt,
      link: quiz.completedAt ? `/quizzes/${quiz._id}/results` : `/quizzes/${quiz._id}`,
    })),
    ...flashcardSets.flatMap((set) => {
      const reviewedCards = set.cards.filter((card) => card.lastReviewed);
      if (!reviewedCards.length) return [];
      const latestReview = reviewedCards.reduce((latest, card) =>
        new Date(card.lastReviewed) > new Date(latest.lastReviewed) ? card : latest
      );
      return [{
        id: `flashcards-${set._id}`,
        type: 'flashcards',
        label: 'Reviewed flashcards',
        description: set.documentId?.title || 'Flashcard set',
        timestamp: latestReview.lastReviewed,
        link: '/flashcards',
      }];
    }),
  ];

  return activities
    .filter((activity) => activity.timestamp)
    .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
    .slice(0, 10);
};

// @desc    Get user learning statistics, recommendations, and recent activity
// @route   GET /api/progress/dashboard
// @access  Private
export const getDashboard = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const [documents, flashcardSets, quizzes, subjects, studyPlan] = await Promise.all([
      Document.find({ userId }).select('title fileName lastAccessed status subjectId topicId createdAt updatedAt'),
      Flashcard.find({ userId }).populate({ path: 'documentId', select: 'title' }),
      Quiz.find({ userId }).populate({ path: 'documentId', select: 'title subjectId topicId' }).sort({ createdAt: -1 }),
      Subject.find({ userId }).select('name topics'),
      StudyPlan.findOne({ userId }).sort({ updatedAt: -1 }),
    ]);

    const totalFlashcards = flashcardSets.reduce((total, set) => total + set.cards.length, 0);
    const reviewedFlashcards = flashcardSets.reduce(
      (total, set) => total + set.cards.filter((card) => card.reviewCount > 0).length,
      0
    );
    const completedQuizzes = quizzes.filter((quiz) => quiz.completedAt);
    const starredFlashcards = flashcardSets.reduce(
      (total, set) => total + set.cards.filter((card) => card.isStarred).length,
      0
    );
    const averageScore = completedQuizzes.length
      ? Math.round(completedQuizzes.reduce((sum, quiz) => sum + quiz.score, 0) / completedQuizzes.length)
      : 0;
    const quizProgress = percentage(completedQuizzes.length, quizzes.length);
    const flashcardProgress = percentage(reviewedFlashcards, totalFlashcards);
    const availableProgress = [quizProgress, flashcardProgress].filter((value) => value !== null);
    const overallProgress = availableProgress.length
      ? Math.round(availableProgress.reduce((sum, value) => sum + value, 0) / availableProgress.length)
      : 0;

    res.status(200).json({
      success: true,
      data: {
        overview: {
          totalDocuments: documents.length,
          totalFlashcardSets: flashcardSets.length,
          totalFlashcards,
          reviewedFlashcards,
          starredFlashcards,
          totalQuizzes: quizzes.length,
          completedQuizzes: completedQuizzes.length,
          averageScore,
          overallProgress,
          quizProgress,
          flashcardProgress,
          studyStreak: getStudyStreak(flashcardSets, completedQuizzes),
        },
        recentActivity: buildRecentActivity(documents, quizzes, flashcardSets),
        recommendations: buildRecommendations(completedQuizzes, documents, flashcardSets, subjects),
        studyPlan: studyPlan ? {
          subjectName: studyPlan.subjectName,
          goal: studyPlan.goal,
          availableMinutesPerDay: studyPlan.availableMinutesPerDay,
          dayCount: studyPlan.schedule.length,
          updatedAt: studyPlan.updatedAt,
        } : null,
      },
    });
  } catch (error) {
    next(error);
  }
};
