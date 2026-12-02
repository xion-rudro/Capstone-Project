export const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export const API_PATHS = {
  AUTH: {
    REGISTER: "/api/auth/register",
    LOGIN: "/api/auth/login",
    GET_PROFILE: "/api/auth/profile",
    UPDATE_PROFILE: "/api/auth/profile",
    CHANGE_PASSWORD: "/api/auth/change-password",
  },
  DOCUMENTS: {
    UPLOAD: "/api/documents/upload",
    GET_DOCUMENTS: "/api/documents",
    GET_DOCUMENT_BY_ID: (id) => `/api/documents/${id}`,
    GET_DOCUMENT_FILE: (id) => `/api/documents/${id}/file`,
    GET_DOCUMENT_PAGE: (id, pageNumber) => `/api/documents/${id}/pages/${pageNumber}`,
    UPDATE_DOCUMENT: (id) => `/api/documents/${id}`,
    DELETE_DOCUMENT: (id) => `/api/documents/${id}`,
  },
  SUBJECTS: {
    GET_ALL: "/api/subjects",
    CREATE: "/api/subjects",
    CREATE_TOPIC: (subjectId) => `/api/subjects/${subjectId}/topics`,
  },
  AI: {
    GENERATE_FLASHCARDS: "/api/ai/generate-flashcards",
    GENERATE_QUIZ: "/api/ai/generate-quiz",
    GENERATE_SUMMARY: "/api/ai/generate-summary",
    CHAT: "/api/ai/chat",
    EXPLAIN_CONCEPT: "/api/ai/explain-concept",
    MIND_MAP: '/api/ai/mind-map',
    WHITEBOARD_ASSIST: '/api/ai/whiteboard-assist',
    GET_CHAT_HISTORY: (documentId) => `/api/ai/chat-history/${documentId}`,
  },
  FLASHCARDS: {
    GET_ALL_FLASHCARD_SETS: "/api/flashcards",
    GET_FLASHCARDS_FOR_DOC: (documentId) => `/api/flashcards/${documentId}`,
    REVIEW_FLASHCARD: (cardId) => `/api/flashcards/${cardId}/review`,
    TOGGLE_STAR: (cardId) => `/api/flashcards/${cardId}/star`,
    DELETE_FLASHCARD_SET: (id) => `/api/flashcards/${id}`,
  },
  QUIZZES: {
    GET_QUIZZES_FOR_DOC: (documentId) => `/api/quizzes/${documentId}`,
    GET_QUIZ_BY_ID: (id) => `/api/quizzes/quiz/${id}`,
    SUBMIT_QUIZ: (id) => `/api/quizzes/${id}/submit`,
    GET_QUIZ_RESULTS: (id) => `/api/quizzes/${id}/results`,
    DELETE_QUIZ: (id) => `/api/quizzes/${id}`,
  },
  PROGRESS: {
    GET_DASHBOARD: "/api/progress/dashboard",
    GET_STUDY_PLAN: "/api/progress/study-plan",
    CREATE_STUDY_PLAN: "/api/progress/study-plan",
  },
  NOTES: {
    LIST: '/api/notes',
    CREATE: '/api/notes',
    UPDATE: (id) => `/api/notes/${id}`,
    DELETE: (id) => `/api/notes/${id}`,
  },
  WHITEBOARDS: {
    GET: '/api/whiteboards',
    SAVE: '/api/whiteboards',
    IMPORT: '/api/whiteboards/import',
  },
  MASTERY: { GET: '/api/progress/mastery' },
  ADMIN: {
    LOGIN: "/api/admin/auth/login",
    DASHBOARD: "/api/admin/dashboard",
    USERS: "/api/admin/users",
    BLOCK_USER: (id) => `/api/admin/users/${id}/block`,
    DELETE_USER: (id) => `/api/admin/users/${id}`,
  },
};
