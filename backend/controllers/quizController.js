import Quiz from '../models/Quiz.js';

const normalizeSourceText = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const getQuestionSource = (question, pages = []) => {
  const quote = normalizeSourceText(question.sourceQuote);
  const quotePage = quote.length >= 12
    ? pages.find((page) => normalizeSourceText(page.text).includes(quote))
    : null;
  if (quotePage) return { sourcePage: quotePage.pageNumber, sourceQuote: question.sourceQuote };

  const knownPage = pages.find((page) => Number(page.pageNumber) === Number(question.sourcePage) && Number(question.sourcePage) > 0);
  if (knownPage) return { sourcePage: knownPage.pageNumber, sourceQuote: '' };

  const answer = normalizeSourceText(question.correctAnswer);
  if (answer.length >= 5) {
    const answerPage = pages.find((page) => normalizeSourceText(page.text).includes(answer));
    if (answerPage) return { sourcePage: answerPage.pageNumber, sourceQuote: '' };
  }

  const stopWords = new Set(['about', 'after', 'again', 'being', 'could', 'does', 'from', 'have', 'into', 'more', 'most', 'other', 'should', 'their', 'there', 'these', 'those', 'which', 'while', 'would']);
  const keywords = [...new Set(normalizeSourceText(`${question.correctAnswer} ${question.explanation}`).split(' ').filter((word) => word.length >= 5 && !stopWords.has(word)))];
  const rankedPages = pages.map((page) => {
    const text = normalizeSourceText(page.text);
    return { page, score: keywords.reduce((score, word) => score + (text.includes(word) ? 1 : 0), 0) };
  }).sort((left, right) => right.score - left.score);
  return rankedPages[0]?.score >= 2
    ? { sourcePage: rankedPages[0].page.pageNumber, sourceQuote: '' }
    : { sourcePage: null, sourceQuote: '' };
};

// @desc    Get all quizzes for a document
// @route   GET /api/quizzes/:documentId
// @access  Private
export const getQuizzes = async (req, res, next) => {
  try {
    const quizzes = await Quiz.find({
      userId: req.user._id,
      documentId: req.params.documentId,
    })
      .populate('documentId', 'title fileName')
      .sort({ createdAt: -1 });

    const safeQuizzes = quizzes.map((quiz) => {
      const safeQuiz = quiz.toObject();
      safeQuiz.questions.forEach((question) => delete question.correctAnswer);
      return safeQuiz;
    });

    res.status(200).json({
      success: true,
      count: quizzes.length,
      data: safeQuizzes,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get a single quiz by ID
// @route   GET /api/quizzes/quiz/:id
// @access  Private
export const getQuizById = async (req, res, next) => {
  try {
    const quiz = await Quiz.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: 'Quiz not found',
        statusCode: 404,
      });
    }

    const safeQuiz = quiz.toObject();
    safeQuiz.questions.forEach((question) => delete question.correctAnswer);

    res.status(200).json({
      success: true,
      data: safeQuiz,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Submit quiz answers
// @route   POST /api/quizzes/:id/submit
// @access  Private
export const submitQuiz = async (req, res, next) => {
  try {
    const { answers } = req.body;

    if (!Array.isArray(answers)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide answers array',
        statusCode: 400,
      });
    }

    const quiz = await Quiz.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: 'Quiz not found',
        statusCode: 404,
      });
    }

    if (quiz.completedAt) {
      return res.status(400).json({
        success: false,
        error: 'Quiz already completed',
        statusCode: 400,
      });
    }

    if (answers.length !== quiz.questions.length) {
      return res.status(400).json({
        success: false,
        error: 'Please answer every question before submitting',
        statusCode: 400,
      });
    }

    // Validate answers before scoring to reject duplicates and invalid choices.
    let correctCount = 0;
    const userAnswers = [];
    const answeredQuestions = new Set();

    for (const answer of answers) {
      if (!answer || !Number.isInteger(answer.questionIndex)) {
        return res.status(400).json({
          success: false,
          error: 'Each answer must include a valid question index',
          statusCode: 400,
        });
      }
      const { questionIndex, selectedAnswer } = answer;

      if (
        questionIndex < 0 ||
        questionIndex >= quiz.questions.length ||
        answeredQuestions.has(questionIndex)
      ) {
        return res.status(400).json({
          success: false,
          error: 'Answers contain an invalid or repeated question index',
          statusCode: 400,
        });
      }

      const question = quiz.questions[questionIndex];
      if (typeof selectedAnswer !== 'string' || !question.options.includes(selectedAnswer)) {
        return res.status(400).json({
          success: false,
          error: 'Selected answer must match one of the question options',
          statusCode: 400,
        });
      }

      answeredQuestions.add(questionIndex);
      const isCorrect = selectedAnswer === question.correctAnswer;
      if (isCorrect) correctCount++;
      userAnswers.push({
        questionIndex,
        selectedAnswer,
        isCorrect,
        answeredAt: new Date(),
      });
    }

    // Calculate score
    const score = Math.round((correctCount / quiz.questions.length) * 100);

    // Update quiz
    quiz.userAnswers = userAnswers;
    quiz.score = score;
    quiz.completedAt = new Date();

    await quiz.save();

    res.status(200).json({
      success: true,
      data: {
        quizId: quiz._id,
        score,
        correctCount,
        totalQuestions: quiz.questions.length,
        percentage: score,
        userAnswers,
      },
      message: 'Quiz submitted successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get quiz results
// @route   GET /api/quizzes/:id/results
// @access  Private
export const getQuizResults = async (req, res, next) => {
  try {
    const quiz = await Quiz.findOne({
      _id: req.params.id,
      userId: req.user._id,
    }).populate('documentId', 'title pages');

    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: 'Quiz not found',
        statusCode: 404,
      });
    }

    if (!quiz.completedAt) {
      return res.status(400).json({
        success: false,
        error: 'Quiz not completed yet',
        statusCode: 400,
      });
    }

    // Build detailed results
    const detailedResults = quiz.questions.map((question, index) => {
      const userAnswer = quiz.userAnswers.find((a) => a.questionIndex === index);
      const source = getQuestionSource(question, quiz.documentId?.pages || []);

      return {
        questionIndex: index,
        question: question.question,
        options: question.options,
        correctAnswer: question.correctAnswer,
        selectedAnswer: userAnswer?.selectedAnswer || null,
        isCorrect: userAnswer?.isCorrect || false,
        explanation: question.explanation,
        sourcePage: source.sourcePage,
        sourceQuote: source.sourceQuote,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        quiz: {
          id: quiz._id,
          title: quiz.title,
          document: quiz.documentId ? { _id: quiz.documentId._id, title: quiz.documentId.title } : null,
          score: quiz.score,
          totalQuestions: quiz.totalQuestions,
          completedAt: quiz.completedAt,
        },
        results: detailedResults,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete quiz
// @route   DELETE /api/quizzes/:id
// @access  Private
export const deleteQuiz = async (req, res, next) => {
  try {
    const quiz = await Quiz.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: 'Quiz not found',
        statusCode: 404,
      });
    }

    await quiz.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Quiz deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
