import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Flashcard from '../models/Flashcard.js';
import Quiz from '../models/Quiz.js';
import StudyPlan from '../models/StudyPlan.js';
import Subject from '../models/Subject.js';
import * as geminiService from '../utils/geminiService.js';

const distributeMinutes = (total, count) => {
  const safeCount = Math.max(1, count);
  const base = Math.floor(total / safeCount);
  return Array.from({ length: safeCount }, (_, index) => base + (index < total % safeCount ? 1 : 0));
};
const dayOnly = (value) => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date; };
const getDayDistance = (start, end) => Math.max(1, Math.ceil((dayOnly(end) - dayOnly(start)) / 86400000) + 1);

export const getStudyPlan = async (req, res, next) => {
  try {
    const plan = await StudyPlan.findOne({ userId: req.user._id }).sort({ updatedAt: -1 });
    if (plan) {
      const legacyQuizTasks = plan.schedule.flatMap((day) => day.tasks
        .filter((task) => task.type === 'quiz' && task.link?.startsWith('/quizzes/'))
        .map((task) => ({ task, quizId: task.link.match(/^\/quizzes\/([a-f\d]{24})/i)?.[1] }))
        .filter((item) => item.quizId));
      if (legacyQuizTasks.length) {
        const quizzes = await Quiz.find({ userId: req.user._id, _id: { $in: [...new Set(legacyQuizTasks.map((item) => item.quizId))] } }).select('_id documentId');
        const documentByQuizId = new Map(quizzes.map((quiz) => [String(quiz._id), String(quiz.documentId)]));
        let changed = false;
        legacyQuizTasks.forEach(({ task, quizId }) => {
          const documentId = documentByQuizId.get(quizId);
          if (documentId) { task.link = `/documents/${documentId}?tab=Quizzes`; changed = true; }
        });
        if (changed) { plan.markModified('schedule'); await plan.save(); }
      }
    }
    return res.status(200).json({ success: true, data: plan });
  } catch (error) { return next(error); }
};

export const deleteStudyPlan = async (req, res, next) => {
  try {
    const result = await StudyPlan.deleteMany({ userId: req.user._id });
    if (!result.deletedCount) return res.status(404).json({ success: false, error: 'Study plan not found' });
    return res.status(200).json({ success: true, message: 'Study plan deleted' });
  } catch (error) { return next(error); }
};

export const createStudyPlan = async (req, res, next) => {
  try {
    const { subjectId, topicIds, availableMinutesPerDay, goal, examDate, priorityTopicIds = [], understandingLevels = [] } = req.body;
    const minutes = Number(availableMinutesPerDay);
    const cleanGoal = typeof goal === 'string' ? goal.trim() : '';
    if (!mongoose.isValidObjectId(subjectId)) return res.status(400).json({ success: false, error: 'Choose a valid subject' });
    if (!Array.isArray(topicIds) || topicIds.length === 0 || topicIds.length > 50 || topicIds.some((id) => !mongoose.isValidObjectId(id))) return res.status(400).json({ success: false, error: 'Choose between 1 and 50 valid topics' });
    if (!Number.isInteger(minutes) || minutes < 10 || minutes > 300) return res.status(400).json({ success: false, error: 'Daily study time must be between 10 and 300 minutes' });
    if (!cleanGoal || cleanGoal.length > 300) return res.status(400).json({ success: false, error: 'Enter a learning goal (up to 300 characters)' });
    if (!Array.isArray(priorityTopicIds) || priorityTopicIds.some((id) => !mongoose.isValidObjectId(id))) return res.status(400).json({ success: false, error: 'Priority topics are invalid' });
    if (!Array.isArray(understandingLevels) || understandingLevels.some((entry) => !mongoose.isValidObjectId(entry.topicId) || !Number.isInteger(Number(entry.level)) || Number(entry.level) < 1 || Number(entry.level) > 5)) return res.status(400).json({ success: false, error: 'Understanding levels must be between 1 and 5' });

    let exam = null;
    if (examDate) {
      exam = new Date(examDate);
      if (Number.isNaN(exam.getTime()) || dayOnly(exam) < dayOnly(new Date()) || dayOnly(exam) > new Date(Date.now() + 366 * 86400000)) return res.status(400).json({ success: false, error: 'Exam date must be today or within the next year' });
    }
    const subject = await Subject.findOne({ _id: subjectId, userId: req.user._id });
    if (!subject) return res.status(404).json({ success: false, error: 'Subject not found' });
    const uniqueTopicIds = [...new Set(topicIds.map(String))];
    const topics = uniqueTopicIds.map((id) => subject.topics.id(id)).filter(Boolean);
    if (topics.length !== uniqueTopicIds.length) return res.status(400).json({ success: false, error: 'All selected topics must belong to this subject' });
    const validTopicIds = new Set(uniqueTopicIds);
    const priorities = [...new Set(priorityTopicIds.map(String))].filter((id) => validTopicIds.has(id));
    const levels = understandingLevels.filter((entry) => validTopicIds.has(String(entry.topicId))).map((entry) => ({ topicId: entry.topicId, level: Number(entry.level) }));

    const [documents, flashcardSets, quizzes] = await Promise.all([
      Document.find({ userId: req.user._id, subjectId: subject._id, topicId: { $in: topics.map((topic) => topic._id) } }).sort({ createdAt: -1 }).select('_id title topicId'),
      Flashcard.find({ userId: req.user._id }).populate({ path: 'documentId', select: 'subjectId topicId title' }).select('documentId cards'),
      Quiz.find({ userId: req.user._id, completedAt: { $ne: null } }).sort({ completedAt: -1 }).populate({ path: 'documentId', select: 'subjectId topicId title' }).select('documentId title completedAt score'),
    ]);
    const topicEvidence = topics.map((topic) => {
      const id = String(topic._id);
      const topicDocuments = documents.filter((document) => String(document.topicId) === id);
      const relatedSets = flashcardSets.filter((set) => set.documentId && String(set.documentId.topicId) === id && String(set.documentId.subjectId) === String(subject._id));
      const relatedQuizzes = quizzes.filter((quiz) => quiz.documentId && String(quiz.documentId.topicId) === id && String(quiz.documentId.subjectId) === String(subject._id));
      const attempts = relatedQuizzes.slice(0, 3);
      const mastery = attempts.length ? Math.round(attempts.reduce((sum, quiz) => sum + quiz.score, 0) / attempts.length) : null;
      const dueCards = relatedSets.reduce((count, set) => count + set.cards.filter((card) => !card.nextReviewAt || card.nextReviewAt <= new Date()).length, 0);
      const level = levels.find((entry) => String(entry.topicId) === id)?.level || 3;
      const priority = priorities.includes(id) || (mastery !== null && mastery < 60) || level <= 2 || dueCards > 0;
      return { topic, id, topicDocuments, relatedSets, relatedQuizzes, mastery, dueCards, level, priority };
    });
    const horizon = exam ? Math.min(60, getDayDistance(new Date(), exam)) : Math.max(1, topics.length);
    const today = dayOnly(new Date());
    const days = Array.from({ length: horizon }, (_, index) => {
      const date = new Date(today);
      date.setDate(date.getDate() + index);
      return { dayNumber: index + 1, date: date.toISOString().slice(0, 10) };
    });
    const aiTopics = topicEvidence.map(({ id, topic, mastery, dueCards, level, priority }) => ({ topicId: id, topic: topic.name, mastery, dueCards, selfRatedUnderstanding: level, explicitlyPrioritized: priorities.includes(id), shouldPrioritize: priority }));
    let topicOrder = [];
    try {
      const aiAssignments = await geminiService.generateAdaptiveSchedule({ goal: cleanGoal, availableMinutesPerDay: minutes, days, topics: aiTopics });
      const allowedIds = new Set(uniqueTopicIds);
      const byDay = new Map(aiAssignments.filter((item) => Number.isInteger(item.dayNumber) && item.dayNumber >= 1 && item.dayNumber <= horizon && allowedIds.has(String(item.topicId))).map((item) => [item.dayNumber, item]));
      if (days.every((day) => byDay.has(day.dayNumber))) topicOrder = days.map((day) => byDay.get(day.dayNumber));
    } catch (error) { console.warn('AI study scheduling unavailable; using evidence-based ordering:', error.message); }
    if (!topicOrder.length) {
      const weighted = [...topicEvidence].sort((a, b) => Number(b.priority) - Number(a.priority) || (a.mastery ?? -1) - (b.mastery ?? -1) || a.level - b.level);
      topicOrder = days.map((day, index) => ({ dayNumber: day.dayNumber, topicId: weighted[index % weighted.length].id, focusReason: weighted[index % weighted.length].priority ? 'Priority practice based on your goals and review data.' : 'Keep this topic fresh with spaced practice.' }));
    }

    const schedule = topicOrder.map((assignment, index) => {
      const evidence = topicEvidence.find((entry) => entry.id === String(assignment.topicId)) || topicEvidence[index % topicEvidence.length];
      const { topic, topicDocuments, relatedSets, relatedQuizzes } = evidence;
      const draftTasks = [];
      if (topicDocuments.length) draftTasks.push({ type: 'document', title: 'Review your study material', description: topicDocuments[0].title, link: `/documents/${topicDocuments[0]._id}` });
      if (relatedSets.length) draftTasks.push({ type: 'flashcards', title: 'Review flashcards', description: `${relatedSets.reduce((total, set) => total + set.cards.length, 0)} cards for ${topic.name}`, link: `/documents/${topicDocuments[0]?._id || relatedSets[0].documentId._id}/flashcards` });
      else if (topicDocuments.length) draftTasks.push({ type: 'flashcards', title: 'Create flashcards', description: `Make a flashcard set from ${topic.name}.`, link: `/documents/${topicDocuments[0]._id}/flashcards` });
      if (relatedQuizzes.length) {
        draftTasks.push({ type: 'quiz', title: 'Practice with a quiz', description: `Try a quiz for ${topic.name} and review any missed answers.`, link: `/documents/${topicDocuments[0]?._id || relatedQuizzes[0].documentId._id}?tab=Quizzes` });
      } else if (topicDocuments.length) draftTasks.push({ type: 'quiz', title: 'Create a practice quiz', description: `Check your understanding of ${topic.name}.`, link: `/documents/${topicDocuments[0]._id}?tab=Quizzes` });
      if (!draftTasks.length) draftTasks.push({ type: 'library', title: 'Add learning material', description: `Upload a document for ${topic.name} to unlock reading, flashcards, and quizzes.`, link: '/documents' });
      const taskMinutes = distributeMinutes(minutes, draftTasks.length);
      const date = new Date(today);
      date.setDate(date.getDate() + index);
      return {
        dayNumber: index + 1,
        date,
        topicId: topic._id,
        topicName: topic.name,
        minutes,
        focusReason: typeof assignment.focusReason === 'string' ? assignment.focusReason.trim().slice(0, 240) : '',
        tasks: draftTasks.map((task, taskIndex) => ({ ...task, minutes: taskMinutes[taskIndex] })),
      };
    });

    const existingPlan = await StudyPlan.findOne({ userId: req.user._id }).sort({ updatedAt: -1 }).select('schedule');
    const completedByTask = new Map((existingPlan?.schedule || []).flatMap((day) => day.tasks.map((task) => [
      `${day.dayNumber}:${String(day.topicId)}:${task.type}:${task.title}`,
      { completed: task.completed, completedAt: task.completedAt },
    ])));
    schedule.forEach((day) => day.tasks.forEach((task) => {
      const previous = completedByTask.get(`${day.dayNumber}:${String(day.topicId)}:${task.type}:${task.title}`);
      if (previous) { task.completed = previous.completed; task.completedAt = previous.completedAt; }
    }));

    const plan = await StudyPlan.findOneAndUpdate(
      { userId: req.user._id },
      { userId: req.user._id, subjectId: subject._id, subjectName: subject.name, selectedTopics: topics.map((topic) => ({ topicId: topic._id, name: topic.name })), availableMinutesPerDay: minutes, goal: cleanGoal, examDate: exam, priorityTopicIds: priorities, understandingLevels: levels, schedule },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.status(200).json({ success: true, data: plan, message: 'Adaptive study plan created' });
  } catch (error) { return next(error); }
};

export const updateStudyTask = async (req, res, next) => {
  try {
    const dayNumber = Number(req.params.dayNumber);
    const taskIndex = Number(req.params.taskIndex);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || !Number.isInteger(taskIndex) || taskIndex < 0) return res.status(400).json({ success: false, error: 'Invalid task location' });
    const hasCompletion = typeof req.body.completed === 'boolean';
    const hasMinutes = req.body.minutes !== undefined;
    if (!hasCompletion && !hasMinutes) return res.status(400).json({ success: false, error: 'Provide completion status or task minutes' });
    const plan = await StudyPlan.findOne({ userId: req.user._id });
    if (!plan) return res.status(404).json({ success: false, error: 'Study plan not found' });
    const day = plan.schedule.find((item) => item.dayNumber === dayNumber);
    const task = day?.tasks[taskIndex];
    if (!task) return res.status(404).json({ success: false, error: 'Study task not found' });
    if (hasCompletion) {
      task.completed = req.body.completed;
      task.completedAt = req.body.completed ? new Date() : null;
    }
    if (hasMinutes) {
      const minutes = Number(req.body.minutes);
      const otherMinutes = day.tasks.reduce((total, item, index) => total + (index === taskIndex ? 0 : item.minutes), 0);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > plan.availableMinutesPerDay || otherMinutes + minutes > plan.availableMinutesPerDay) return res.status(400).json({ success: false, error: 'Task minutes must fit within the available daily study time' });
      task.minutes = minutes;
      day.minutes = otherMinutes + minutes;
    }
    plan.markModified('schedule');
    await plan.save();
    return res.status(200).json({ success: true, data: plan });
  } catch (error) { return next(error); }
};

export const rescheduleStudyTask = async (req, res, next) => {
  try {
    const dayNumber = Number(req.body.dayNumber);
    const taskIndex = Number(req.body.taskIndex);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || !Number.isInteger(taskIndex) || taskIndex < 0) return res.status(400).json({ success: false, error: 'Invalid task location' });
    const plan = await StudyPlan.findOne({ userId: req.user._id });
    if (!plan) return res.status(404).json({ success: false, error: 'Study plan not found' });
    const sourceIndex = plan.schedule.findIndex((day) => day.dayNumber === dayNumber);
    const source = plan.schedule[sourceIndex];
    const task = source?.tasks[taskIndex];
    if (!task || task.completed) return res.status(400).json({ success: false, error: 'Only incomplete tasks can be moved' });
    const targetDayNumber = dayNumber + 1;
    const workload = (day) => day.tasks.reduce((total, item) => total + item.minutes, 0);
    let target = plan.schedule.filter((day) => day.dayNumber >= targetDayNumber)
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .find((day) => workload(day) + task.minutes <= plan.availableMinutesPerDay);
    if (!target) {
      const lastDay = [...plan.schedule].sort((a, b) => b.dayNumber - a.dayNumber)[0];
      const date = lastDay?.date ? new Date(lastDay.date) : source.date ? new Date(source.date) : dayOnly(new Date());
      date.setDate(date.getDate() + (lastDay ? 1 : 1));
      target = { dayNumber: Math.max(...plan.schedule.map((day) => day.dayNumber), 0) + 1, date, topicId: source.topicId, topicName: source.topicName, minutes: 0, focusReason: 'Rescheduled from a missed session.', tasks: [] };
      plan.schedule.push(target);
      target = plan.schedule[plan.schedule.length - 1];
    }
    const movedTask = task.toObject();
    delete movedTask._id;
    target.tasks.push({ ...movedTask, completed: false, completedAt: null, rescheduledFromDay: dayNumber });
    target.minutes = workload(target);
    source.tasks.splice(taskIndex, 1);
    source.minutes = workload(source);
    await plan.save();
    return res.status(200).json({ success: true, data: plan, message: 'Task moved to the next day' });
  } catch (error) { return next(error); }
};
