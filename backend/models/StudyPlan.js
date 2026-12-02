import mongoose from 'mongoose';

const studyTaskSchema = new mongoose.Schema({
  type: { type: String, enum: ['document', 'flashcards', 'quiz', 'library'], required: true },
  title: { type: String, required: true, maxlength: 160 },
  description: { type: String, required: true, maxlength: 400 },
  minutes: { type: Number, required: true, min: 1, max: 300 },
  link: { type: String, required: true, maxlength: 300 },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
  rescheduledFromDay: { type: Number, default: null },
});

const scheduleDaySchema = new mongoose.Schema({
  dayNumber: { type: Number, required: true, min: 1 },
  date: { type: Date, default: null },
  topicId: { type: mongoose.Schema.Types.ObjectId, required: true },
  topicName: { type: String, required: true, maxlength: 120 },
  minutes: { type: Number, required: true, min: 0, max: 300 },
  focusReason: { type: String, default: '', maxlength: 240 },
  tasks: { type: [studyTaskSchema], default: [] },
});

const studyPlanSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  subjectName: { type: String, required: true },
  selectedTopics: [{ topicId: { type: mongoose.Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }],
  availableMinutesPerDay: { type: Number, required: true, min: 10, max: 300 },
  goal: { type: String, required: true, trim: true, maxlength: 300 },
  examDate: { type: Date, default: null },
  priorityTopicIds: [{ type: mongoose.Schema.Types.ObjectId }],
  understandingLevels: [{ topicId: { type: mongoose.Schema.Types.ObjectId }, level: { type: Number, min: 1, max: 5 } }],
  schedule: { type: [scheduleDaySchema], default: [] },
}, { timestamps: true });

studyPlanSchema.index({ userId: 1, updatedAt: -1 });

export default mongoose.model('StudyPlan', studyPlanSchema);
