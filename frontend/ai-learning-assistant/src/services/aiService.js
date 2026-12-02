import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const generateFlashcards = async (documentId, options) => {
  try {
    const response = await axiosInstance.post(
      API_PATHS.AI.GENERATE_FLASHCARDS,
      { documentId, ...options }
    );
    return response.data;
  } catch (error) {
    const responseError = error.response?.data;
    throw new Error(
      responseError?.error ||
        responseError?.message ||
        error.message ||
        'Failed to generate flashcards'
    );
  }
};

const generateSummary = async (documentId) => {
  try {
    const response = await axiosInstance.post(
      API_PATHS.AI.GENERATE_SUMMARY,
      { documentId }
    );
    return response.data?.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to generate summary' };
  }
};

const explainConcept = async (documentId, concept) => {
  try {
    const response = await axiosInstance.post(
      API_PATHS.AI.EXPLAIN_CONCEPT,
      { documentId, concept }
    );
    return response.data?.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to explain concept' };
  }
};


const generateMindMap = async (documentId, topic) => {
  try { const response = await axiosInstance.post(API_PATHS.AI.MIND_MAP, { documentId, topic }); return response.data?.data; }
  catch (error) { throw error.response?.data || { message: 'Failed to create a mind map' }; }
};

const assistWhiteboard = async (action, elements, documentId) => {
  try { const response = await axiosInstance.post(API_PATHS.AI.WHITEBOARD_ASSIST, { action, elements, documentId }); return response.data?.data; }
  catch (error) { throw error.response?.data || { message: 'Failed to review the whiteboard' }; }
};

const aiService = {
  generateFlashcards,
  generateSummary,
  explainConcept,
  assistWhiteboard,
};

export default aiService;
