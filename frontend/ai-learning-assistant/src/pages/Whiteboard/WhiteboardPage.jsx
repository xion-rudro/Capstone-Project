import React from 'react';
import { useSearchParams } from 'react-router-dom';
import WhiteboardEditor from '../../components/whiteboard/WhiteboardEditor';

const CONTEXT_KEYS = new Set(['flashcards', 'ai-chat', 'ai-actions']);

const WhiteboardPage = () => {
  const [searchParams] = useSearchParams();
  const requestedContext = searchParams.get('context');
  const contextKey = CONTEXT_KEYS.has(requestedContext) ? requestedContext : 'personal';
  const documentId = searchParams.get('documentId') || 'general';

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Whiteboard</h1>
        <p className="mt-2 text-sm text-slate-500">Sketch ideas, write notes, and highlight the details you want to remember.</p>
      </header>
      <WhiteboardEditor contextKey={contextKey} documentId={documentId} />
    </div>
  );
};

export default WhiteboardPage;
