export const publishWhiteboardUpdate = (contextKey, documentId, board) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('study-whiteboard-imported', {
    detail: { contextKey, documentId: documentId || '', board },
  }));
};
