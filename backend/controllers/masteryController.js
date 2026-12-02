import Document from '../models/Document.js';
import Flashcard from '../models/Flashcard.js';
import Quiz from '../models/Quiz.js';
import Subject from '../models/Subject.js';
import * as geminiService from '../utils/geminiService.js';

const getTrend = (scores) => {
  if (scores.length < 2) return { direction: 'not-enough-data', change: null };
  const ordered = [...scores].sort((a, b) => new Date(a.date) - new Date(b.date));
  const recent = ordered.slice(-2).reduce((sum, item) => sum + item.score, 0) / Math.min(2, ordered.length);
  const previous = ordered.slice(-4, -2);
  if (!previous.length) return { direction: 'not-enough-data', change: null };
  const previousAverage = previous.reduce((sum, item) => sum + item.score, 0) / previous.length;
  const change = Math.round(recent - previousAverage);
  return { direction: change >= 8 ? 'improving' : change <= -8 ? 'declining' : 'steady', change };
};

export const getTopicMastery = async (req, res, next) => {
  try {
    const [subjects, documents, quizzes, sets] = await Promise.all([
      Subject.find({ userId: req.user._id }).select('name topics'),
      Document.find({ userId: req.user._id }).select('title subjectId topicId'),
      Quiz.find({ userId: req.user._id, completedAt: { $ne: null } }).select('documentId score totalQuestions userAnswers completedAt'),
      Flashcard.find({ userId: req.user._id }).select('documentId cards'),
    ]);
    const subjectsById = new Map(subjects.map((subject) => [String(subject._id), subject]));
    const documentsById = new Map(documents.map((document) => [String(document._id), document]));
    const groups = new Map();
    const makeGroup = (id, topic, subject) => {
      if (!groups.has(id)) groups.set(id, {
        topicId: id, topic, subject, documentIds: new Set(),
        quizzes: [], quizCorrect: 0, quizQuestions: 0, reviewSignals: [],
      });
      return groups.get(id);
    };
    subjects.forEach((subject) => subject.topics.forEach((topic) => makeGroup(String(topic._id), topic.name, subject.name)));
    const getGroup = (document) => {
      const subject = subjectsById.get(String(document.subjectId));
      const topic = subject?.topics.id(document.topicId);
      const id = topic ? String(topic._id) : String(document._id);
      const group = makeGroup(id, topic?.name || document.title || 'Uncategorized material', subject?.name || 'Uncategorized');
      group.documentIds.add(String(document._id));
      return group;
    };

    documents.forEach(getGroup);
    quizzes.forEach((quiz) => {
      const document = documentsById.get(String(quiz.documentId));
      if (!document) return;
      const group = getGroup(document);
      const answered = quiz.userAnswers || [];
      const correct = answered.filter((answer) => answer.isCorrect).length;
      group.quizzes.push({ score: quiz.score, date: quiz.completedAt });
      group.quizCorrect += answered.length ? correct : Math.round((quiz.score / 100) * (quiz.totalQuestions || 0));
      group.quizQuestions += answered.length || quiz.totalQuestions || 0;
    });
    sets.forEach((set) => {
      const document = documentsById.get(String(set.documentId));
      if (!document) return;
      const group = getGroup(document);
      set.cards.forEach((card) => (card.reviewHistory || []).forEach((review) => {
        const scoreByRating = { again: 0, hard: 0.5, good: 1, easy: 1 };
        if (Object.hasOwn(scoreByRating, review.rating)) group.reviewSignals.push({ score: scoreByRating[review.rating], date: review.reviewedAt });
      }));
    });

    const topics = [...groups.values()].map((group) => {
      const quizAccuracy = group.quizQuestions ? Math.round((group.quizCorrect / group.quizQuestions) * 100) : null;
      const recentReviews = [...group.reviewSignals].sort((a, b) => new Date(a.date) - new Date(b.date)).slice(-20);
      const reviewRecall = recentReviews.length
        ? Math.round(recentReviews.reduce((sum, review) => sum + review.score, 0) / recentReviews.length * 100)
        : null;
      const evidenceCount = group.quizzes.length + group.reviewSignals.length;
      const hasEnoughEvidence = group.quizzes.length >= 2 || group.reviewSignals.length >= 5;
      let mastery = null;
      if (hasEnoughEvidence) {
        mastery = quizAccuracy !== null && reviewRecall !== null
          ? Math.round(quizAccuracy * 0.65 + reviewRecall * 0.35)
          : quizAccuracy ?? reviewRecall;
      }
      const trend = getTrend(group.quizzes);
      const label = mastery === null ? 'building-evidence'
        : mastery >= 80 ? 'strong'
          : trend.direction === 'improving' ? 'improving'
            : mastery < 40 ? 'weak'
              : mastery < 60 ? 'needs-practice' : 'developing';
      return {
        topicId: group.topicId,
        topic: group.topic,
        subject: group.subject,
        documentIds: [...group.documentIds],
        mastery,
        quizAccuracy,
        reviewRecall,
        evidenceCount,
        quizAttempts: group.quizzes.length,
        quizQuestions: group.quizQuestions,
        flashcardReviews: group.reviewSignals.length,
        trend,
        status: label,
      };
    }).sort((a, b) => (a.mastery ?? 101) - (b.mastery ?? 101));

    const eligible = topics.filter((topic) => topic.mastery !== null && topic.mastery < 80).slice(0, 8);
    const defaultRecommendation = (topic) => {
      if (topic.quizAccuracy !== null && topic.quizAccuracy < 60) {
        return {
          topicId: topic.topicId,
          activity: 'review',
          recommendation: `Review the linked lesson for ${topic.topic}, then try a short quiz. Your quiz accuracy is ${topic.quizAccuracy}%.`,
        };
      }
      if (topic.reviewRecall !== null && topic.reviewRecall < 65) {
        return {
          topicId: topic.topicId,
          activity: 'flashcards',
          recommendation: `Practice the ${topic.topic} flashcards again. Your recent flashcard recall is ${topic.reviewRecall}%.`,
        };
      }
      if (topic.trend.direction === 'declining') {
        return {
          topicId: topic.topicId,
          activity: 'mixed',
          recommendation: `Your quiz trend for ${topic.topic} is down ${Math.abs(topic.trend.change)} points. Revisit the material, then mix flashcards with a short quiz.`,
        };
      }
      return {
        topicId: topic.topicId,
        activity: 'mixed',
        recommendation: `Your estimated mastery for ${topic.topic} is ${topic.mastery}%. Review the linked material, then practice with flashcards and a short quiz.`,
      };
    };
    let aiRecommendations = eligible.map(defaultRecommendation);
    if (eligible.length) {
      try {
        const generated = await geminiService.generateTopicRecommendations(eligible);
        const eligibleIds = new Set(eligible.map((topic) => topic.topicId));
        const generatedByTopic = new Map(generated
          .filter((item) => eligibleIds.has(String(item.topicId)) && ['review', 'flashcards', 'quiz', 'mixed'].includes(item.activity))
          .map((item) => [String(item.topicId), item]));
        aiRecommendations = aiRecommendations.map((fallback) => {
          const suggestion = generatedByTopic.get(fallback.topicId);
          return suggestion ? { ...fallback, recommendation: suggestion.recommendation, activity: suggestion.activity } : fallback;
        });
      } catch (error) {
        console.warn('Could not generate AI mastery recommendations:', error.message);
      }
    }

    return res.status(200).json({ success: true, data: { topics, recommendations: aiRecommendations } });
  } catch (error) { return next(error); }
};
