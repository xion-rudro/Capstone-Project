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
