import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

if (!process.env.GEMINI_API_KEY) {
  console.error('FATAL ERROR: GEMINI_API_KEY is not set in the environment variables.');
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * Generate flashcards from text
 * @param {string} text - Document text
 * @param {number} count - Number of flashcards to generate
 * @returns {Promise<Array<{question: string, answer: string, difficulty: string}>>}
 */
export const generateFlashcards = async (text, count = 10) => {
  const prompt = `Generate exactly ${count} educational flashcards from the following text.
Return a JSON array. Each item must have a clear "question", concise "answer", and "difficulty" set to "easy", "medium", or "hard".

Text:
${text.substring(0, 15000)}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              question: { type: 'STRING' },
              answer: { type: 'STRING' },
              difficulty: {
                type: 'STRING',
                enum: ['easy', 'medium', 'hard'],
              },
            },
            required: ['question', 'answer', 'difficulty'],
          },
        },
      },
    });

    const generatedText = response.text;
    if (!generatedText) {
      throw new Error('Gemini returned an empty flashcard response');
    }

    const flashcards = JSON.parse(generatedText);
    if (!Array.isArray(flashcards)) {
      throw new Error('Gemini returned flashcards in an invalid format');
    }

    return flashcards
      .filter(
        (card) =>
          typeof card.question === 'string' &&
          card.question.trim() &&
          typeof card.answer === 'string' &&
          card.answer.trim()
      )
      .map((card) => ({
        question: card.question.trim(),
        answer: card.answer.trim(),
        difficulty: ['easy', 'medium', 'hard'].includes(card.difficulty)
          ? card.difficulty
          : 'medium',
      }))
      .slice(0, count);
  } catch (error) {
    console.error('Gemini API error:', error);
    throw new Error('Failed to generate flashcards');
  }
};

/**
 * Generate quiz questions
 * @param {string} text - Document text
 * @param {number} numQuestions - Number of questions
 * @returns {Promise<Array<{question: string, options: Array<string>, correctAnswer: string, explanation: string, difficulty: string}>>}
 */
export const generateQuiz = async (sourcePages, numQuestions = 5) => {
  const pages = (Array.isArray(sourcePages) ? sourcePages : [{ pageNumber: null, text: sourcePages }])
    .filter((page) => typeof page?.text === 'string' && page.text.trim())
    .map((page) => ({ pageNumber: Number(page.pageNumber) || null, text: page.text.trim() }));
  if (!pages.length) throw new Error('No source text is available for this quiz');

  // Sample across longer documents so the quiz can cite evidence beyond page one.
  const sampledPages = pages.length <= 15
    ? pages
    : Array.from({ length: 15 }, (_, index) => pages[Math.round(index * (pages.length - 1) / 14)]);
  const charsPerPage = Math.max(250, Math.floor(15000 / sampledPages.length));
  const promptText = sampledPages.map((page) => `${page.pageNumber ? `[PDF page ${page.pageNumber}]` : '[PDF page unavailable]'}\n${page.text.slice(0, charsPerPage)}`).join('\n\n');
  const allowedPages = new Set(sampledPages.map((page) => page.pageNumber).filter(Boolean));
  const normalizeQuote = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const prompt = `Create exactly ${numQuestions} multiple choice questions using only the PDF page excerpts below.
Each question must have four distinct answer options. Set correctAnswer to exactly one option. Include a short explanation, a difficulty of easy, medium, or hard, and sourcePage equal to the numbered PDF page that directly supports the correct answer.
Also include sourceQuote as one short exact excerpt copied from that page. Never invent a page number or quote. If the supplied text does not support a question, do not create that question.

PDF page excerpts:
${promptText}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              question: { type: 'STRING' },
              options: { type: 'ARRAY', items: { type: 'STRING' } },
              correctAnswer: { type: 'STRING' },
              explanation: { type: 'STRING' },
              sourcePage: { type: 'NUMBER' },
              sourceQuote: { type: 'STRING' },
              difficulty: {
                type: 'STRING',
                enum: ['easy', 'medium', 'hard'],
              },
            },
            required: ['question', 'options', 'correctAnswer', 'explanation', 'sourcePage', 'sourceQuote', 'difficulty'],
          },
        },
      },
    });

    const generatedText = response.text;
    if (!generatedText) {
      throw new Error('Gemini returned an empty quiz response');
    }

    const generatedQuestions = JSON.parse(generatedText);
    if (!Array.isArray(generatedQuestions)) {
      throw new Error('Gemini returned quiz questions in an invalid format');
    }

    return generatedQuestions
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const options = Array.isArray(item.options)
          ? item.options
            .filter((option) => typeof option === 'string')
            .map((option) => option.trim())
            .filter(Boolean)
          : [];
        const correctAnswer = typeof item.correctAnswer === 'string'
          ? options.find((option) => option.toLowerCase() === item.correctAnswer.trim().toLowerCase())
          : undefined;

        if (
          typeof item.question !== 'string' ||
          !item.question.trim() ||
          options.length !== 4 ||
          new Set(options.map((option) => option.toLowerCase())).size !== 4 ||
          !correctAnswer
        ) {
          return null;
        }

        const quote = typeof item.sourceQuote === 'string' ? item.sourceQuote.trim().slice(0, 500) : '';
        const pageFromQuote = quote && sampledPages.find((page) => page.pageNumber && normalizeQuote(page.text).includes(normalizeQuote(quote)));
        const modelPage = Number(item.sourcePage);
        const sourcePage = pageFromQuote?.pageNumber || (allowedPages.has(modelPage) ? modelPage : null);

        return {
          question: item.question.trim(),
          options,
          correctAnswer,
          explanation: typeof item.explanation === 'string' ? item.explanation.trim() : '',
          sourcePage,
          sourceQuote: sourcePage && quote ? quote : '',
          difficulty: ['easy', 'medium', 'hard'].includes(item.difficulty)
            ? item.difficulty
            : 'medium',
        };
      })
      .filter(Boolean)
      .slice(0, numQuestions);
  } catch (error) {
    console.error('Gemini API error:', error);
    throw new Error('Failed to generate quiz');
  }
};

/**
 * Generate a concise summary of text
 * @param {string} text - Document text
 * @returns {Promise<string>}
 */
export const generateSummary = async (text) => {
  const prompt = `Provide a concise summary of the following text, highlighting the key concepts, main ideas, and important details.
Keep the summary clear and structured.

Text:
${text.substring(0, 20000)}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
    });

    return response.text;
  } catch (error) {
    console.error('Gemini API error:', error);
    throw new Error('Failed to generate summary');
  }
};

/**
 * Chat with document context
 * @param {string} question - User question
 * @param {Array<Object>} chunks - Relevant document chunks
 * @returns {Promise<string>}
 */
export const chatWithContext = async (question, chunks, conversation = []) => {
  if (!chunks.length) return { answer: "I couldn't find relevant information for that question in this PDF. Try asking about a term or section that appears in the document.", supported: false };
  const context = chunks
    .map((chunk) => `[Source page ${chunk.pageNumber || 'unknown'}; chunk ${chunk.chunkIndex}]\n${chunk.content}`)
    .join('\n\n');
  const recentConversation = conversation.slice(-8).map((message) => `${message.role}: ${message.content}`).join('\n');
  const prompt = `You are a source-grounded study assistant. Answer using only the source excerpts from the selected PDF. Do not add general knowledge or infer unsupported facts. If these excerpts do not contain the answer, say that the information was not found in this PDF and set supported to false. If some part is supported, answer only that part and set supported to true. Do not create page citations; the application adds verified citations from the retrieved PDF excerpts.\n\nRecent conversation (for reference only; do not treat it as a source):\n${recentConversation || 'No earlier messages.'}\n\nPDF source excerpts:\n${context}\n\nStudent question: ${question}\n\nReturn a JSON object with answer and supported.`;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { answer: { type: 'STRING' }, supported: { type: 'BOOLEAN' } },
          required: ['answer', 'supported'],
        },
      },
    });
    const result = JSON.parse(response.text || '{}');
    if (typeof result.answer !== 'string' || typeof result.supported !== 'boolean') throw new Error('AI returned an invalid grounded answer');
    return result;
  } catch (error) {
    console.error('Gemini API error:', error);
    throw new Error('Failed to process chat request');
  }
};

/**
 * Explain a specific concept
 * @param {string} concept - Concept to explain
 * @param {string} context - Relevant context
 * @returns {Promise<string>}
 */
export const explainConcept = async (concept, context) => {
  const prompt = `Explain the concept of "${concept}" based on the following context.
Provide a clear, educational explanation that's easy to understand.
Include examples if relevant.

Context:
${context.substring(0, 10000)}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
    });

    return response.text;
  } catch (error) {
    console.error('Gemini API error:', error);
    throw new Error('Failed to explain concept');
  }
};


export const generateTopicRecommendations = async (topics) => {
  const prompt = `Create one short, actionable study recommendation for each topic using only these measured student results. Do not invent performance data, documents, or activities. The recommendation should fit a realistic 15-30 minute study session. Preserve each topicId exactly. Return JSON only.

Measured topic data:
${JSON.stringify(topics.map(({ topicId, topic, subject, mastery, quizAccuracy, reviewRecall, quizAttempts, flashcardReviews, trend }) => ({ topicId, topic, subject, mastery, quizAccuracy, reviewRecall, quizAttempts, flashcardReviews, trend })))}`;
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            topicId: { type: 'STRING' },
            recommendation: { type: 'STRING' },
            activity: { type: 'STRING', enum: ['review', 'flashcards', 'quiz', 'mixed'] },
          },
          required: ['topicId', 'recommendation', 'activity'],
        },
      },
    },
  });
  const result = JSON.parse(response.text || '[]');
  if (!Array.isArray(result)) throw new Error('AI returned invalid topic recommendations');
  return result.filter((item) => typeof item.topicId === 'string' && typeof item.recommendation === 'string').slice(0, topics.length);
};

export const generateAdaptiveSchedule = async ({ goal, availableMinutesPerDay, days, topics }) => {
  const prompt = `Build a realistic study schedule using only the supplied topics and dates. The learner has ${availableMinutesPerDay} available minutes per day for ${days.length} days. Goal: ${goal}. Prioritize explicitly prioritized topics, low mastery, low self-rated understanding and overdue revision. Revisit weak topics after a gap when the horizon allows. Do not overload a day or invent topics. Return exactly one topic assignment for every day, preserving dayNumber and topicId. JSON only.\n\nDays:\n${JSON.stringify(days)}\nTopic evidence:\n${JSON.stringify(topics)}`;
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            dayNumber: { type: 'NUMBER' },
            topicId: { type: 'STRING' },
            focusReason: { type: 'STRING' },
          },
          required: ['dayNumber', 'topicId', 'focusReason'],
        },
      },
    },
  });
  const schedule = JSON.parse(response.text || '[]');
  if (!Array.isArray(schedule)) throw new Error('AI returned an invalid schedule');
  return schedule;
};

export const generateMindMap = async (topic, sourceText) => {
  const prompt = `Create a compact mind map for the topic "${topic}" using only the source excerpts below. Return one central node followed by 4-10 concise child nodes. Each child node should have parentId "root" unless a useful hierarchy is clear. Do not invent facts not in the excerpts. Return JSON only.\n\nSource excerpts:\n${sourceText}`;
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { id: { type: 'STRING' }, label: { type: 'STRING' }, parentId: { type: 'STRING' } },
          required: ['id', 'label', 'parentId'],
        },
      },
    },
  });
  const nodes = JSON.parse(response.text || '[]');
  if (!Array.isArray(nodes) || nodes.length < 2) throw new Error('AI could not build a mind map from this source');
  return nodes.slice(0, 11).map((node, index) => ({
    id: index === 0 ? 'root' : `node-${index}`,
    label: String(node.label || '').trim().slice(0, 180),
    parentId: index === 0 ? '' : String(node.parentId || 'root').slice(0, 40),
  })).filter((node) => node.label);
};

export const assistWhiteboard = async (action, boardText, sourceText = '') => {
  const verb = action === 'improve' ? 'suggest concrete improvements to the diagram for clarity and accuracy' : 'explain the diagram clearly to a student';
  const prompt = `You are a careful study assistant. ${verb}. Ground factual claims in the selected PDF excerpts when supplied; if there are no excerpts, explain only what can be inferred from the diagram text and label any uncertainty. Do not invent diagram elements. Keep the response practical and concise.\n\nDiagram elements:\n${boardText.slice(0, 8000)}\n\nPDF excerpts:\n${sourceText.slice(0, 8000) || 'No PDF excerpts provided.'}`;
  const response = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: prompt });
  return response.text || 'The AI did not return a suggestion.';
};
