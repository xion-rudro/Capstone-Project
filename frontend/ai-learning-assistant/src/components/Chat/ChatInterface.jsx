import React, { useState, useEffect, useRef } from "react";
import { Send, MessageSquare, PenLine, Sparkles, BookmarkPlus, StickyNote } from "lucide-react";
import { useParams } from "react-router-dom";
import aiService from "../../services/aiService";
import useAuth from "../../context/useAuth";
import Spinner from "../common/Spinner";
import MarkdownRenderer from "../common/MarkdownRenderer";
import WhiteboardEditor from "../whiteboard/WhiteboardEditor";
import notesService from "../../services/notesService";
import whiteboardService from "../../services/whiteboardService";
import { publishWhiteboardUpdate } from "../../utils/whiteboardEvents";
import toast from "react-hot-toast";

const ChatInterface = ({ onOpenSource }) => {
  const { id: documentId } = useParams();
  const { user } = useAuth();

  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [showNotes, setShowNotes] = useState(false);

  const messagesEndRef = useRef(null);

  // Scroll to the latest message
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  };

  // Fetch Chat History
  useEffect(() => {
    const fetchChatHistory = async () => {
      try {
        setInitialLoading(true);

        const response = await aiService.getChatHistory(documentId);
        setHistory(response.data);
      } catch (error) {
        console.error("Failed to fetch chat history:", error);
      } finally {
        setInitialLoading(false);
      }
    };

    fetchChatHistory();
  }, [documentId]);

  // Scroll whenever history or loading state changes
  useEffect(() => {
    scrollToBottom();
  }, [history, loading]);

  // Send Message
  const handleSendMessage = async (e) => {
    e.preventDefault();

    if (!message.trim() || loading) return;

    const userMessage = {
      role: "user",
      content: message.trim(),
      timestamp: new Date(),
    };

    setHistory((prev) => [...prev, userMessage]);
    setMessage("");
    setLoading(true);

    try {
      const response = await aiService.chat(
        documentId,
        userMessage.content
      );

      const assistantMessage = {
        role: "assistant",
        content: response.data.answer,
        timestamp: new Date(),
        relevantChunks: response.data.relevantChunks,
        sources: response.data.citations || [],
        citations: response.data.citations || [],
        sourceFileName: response.data.sourceFileName,
        sourceBased: response.data.sourceBased,
      };

      setHistory((prev) => [...prev, assistantMessage]);
    } catch (error) {
      console.error("Chat error:", error);

      const errorMessage = {
        role: "assistant",
        content: "Sorry, I encountered an error. Please try again.",
        timestamp: new Date(),
      };

      setHistory((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const saveMessageAsNote = async (msg) => {
    try {
      const pageNumber = msg.sources?.[0]?.pageNumber || msg.citations?.[0]?.pageNumber || null;
      await notesService.createNote({ documentId, pageNumber, type: 'chat', title: 'AI chat explanation', content: msg.content });
      toast.success('Chat explanation saved to PDF notes.');
    } catch (error) { toast.error(error?.error || error?.message || 'Could not save this answer.'); }
  };

  const sendMessageToWhiteboard = async (msg) => {
    try {
      const board = await whiteboardService.importContent({ contextKey: 'ai-chat', documentId, title: 'Chat explanation', content: msg.content });
      publishWhiteboardUpdate('ai-chat', documentId, board);
      toast.success('Explanation added to the whiteboard.');
    } catch (error) { toast.error(error?.error || error?.message || 'Could not add this answer to the whiteboard.'); }
  };

  // Render Individual Message
  const renderMessage = (msg, index) => {
    const isUser = msg.role === "user";

    return (
      <div
        key={index}
        className={`flex items-start gap-3 my-4 ${
          isUser ? "justify-end" : "justify-start"
        }`}
      >
        {/* AI Avatar */}
        {!isUser && (
          <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5 text-white" strokeWidth={2} />
          </div>
        )}

        {/* Message Content */}
        <div
          className={`max-w-[85%] sm:max-w-lg p-4 rounded-2xl shadow-sm ${
            isUser
              ? "bg-gradient-to-br from-emerald-500 to-teal-500 text-white rounded-br-md"
              : "chat-assistant-message rounded-bl-md"
          }`}
        >
          {isUser ? (
            <p className="text-sm leading-6 whitespace-pre-wrap">
              {msg.content}
            </p>
          ) : (
            <div className="text-sm">
              <MarkdownRenderer content={msg.content} />
              {msg.sourceBased === true && <p className="mt-2 text-[10px] font-semibold text-emerald-700">Grounded in the selected PDF</p>}
              {msg.sourceBased === false && <p className="mt-2 text-[10px] font-semibold text-amber-700">No supporting passage was found in this PDF</p>}
              {(msg.sources?.length || msg.citations?.length) > 0 && <div className="mt-3 border-t border-slate-200/70 pt-2"><p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">From {msg.sources?.[0]?.fileName || msg.sourceFileName || 'this PDF'}</p><div className="flex flex-wrap gap-1.5">{(msg.sources || msg.citations || []).map((source) => <button key={`${source.pageNumber}-${source.chunkIndex || ''}`} type="button" onClick={() => onOpenSource?.(source.pageNumber)} className="rounded-lg bg-white/80 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100">Page {source.pageNumber}</button>)}</div></div>}
              {msg.role === 'assistant' && <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/70 pt-2"><button type="button" onClick={() => void saveMessageAsNote(msg)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/70 px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-white"><BookmarkPlus size={13} />Save to notes</button><button type="button" onClick={() => void sendMessageToWhiteboard(msg)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/70 px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-white"><StickyNote size={13} />Add to whiteboard</button></div>}
            </div>
          )}
        </div>

        {/* User Avatar */}
        {isUser && (
          <div className="w-9 h-9 shrink-0 rounded-xl bg-slate-200 flex items-center justify-center text-sm font-semibold text-slate-700">
            {user?.username?.charAt(0).toUpperCase() || "U"}
          </div>
        )}
      </div>
    );
  };

  // Initial Loading Screen
  return (
    <div className={showNotes ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]" : ""}>
      <div className="min-w-0">
        {initialLoading ? (
          <div className="chat-shell chat-loading flex h-[70vh] flex-col items-center justify-center rounded-2xl">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-100">
              <MessageSquare className="h-7 w-7 text-emerald-600" strokeWidth={2} />
            </div>
            <Spinner />
            <p className="mt-3 text-sm font-medium text-slate-500">Loading chat history...</p>
          </div>
        ) : (
    <div className="chat-shell flex flex-col h-[70vh] rounded-2xl shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
        <p className="text-xs font-medium text-slate-500">Chat notes stay with this document.</p>
        <button type="button" onClick={() => setShowNotes((open) => !open)} aria-expanded={showNotes} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"><PenLine size={14} /> {showNotes ? "Close notes" : "Take notes"}</button>
      </div>
      {/* Messages Area */}
      <div className="chat-messages-area flex-1 overflow-y-auto p-4 sm:p-6">
        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-100 flex items-center justify-center mb-4">
              <MessageSquare
                className="w-8 h-8 text-emerald-600"
                strokeWidth={2}
              />
            </div>

            <h3 className="text-lg font-semibold text-slate-900 mb-2">
              Start a conversation
            </h3>

            <p className="text-sm text-slate-500">
              Ask me anything about the document!
            </p>
          </div>
        ) : (
          history.map(renderMessage)
        )}

        {/* Loading Indicator */}
        {loading && (
          <div className="flex items-start gap-3 my-4">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
              <Sparkles
                className="w-5 h-5 text-white"
                strokeWidth={2}
              />
            </div>

            <div className="chat-assistant-message chat-typing-bubble rounded-2xl rounded-bl-md p-4 shadow-sm">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce"
                  style={{ animationDelay: "0ms" }}
                ></span>

                <span
                  className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce"
                  style={{ animationDelay: "150ms" }}
                ></span>

                <span
                  className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce"
                  style={{ animationDelay: "300ms" }}
                ></span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="chat-composer border-t p-4">
        <form
          onSubmit={handleSendMessage}
          className="flex items-center gap-3"
        >
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ask a follow-up question..."
            className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
            disabled={loading}
          />

          <button
            type="submit"
            disabled={loading || !message.trim()}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/20 hover:from-emerald-600 hover:to-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            aria-label="Send message"
          >
            <Send className="w-5 h-5" strokeWidth={2} />
          </button>
        </form>
      </div>
    </div>
        )}
      </div>
      {showNotes && <WhiteboardEditor contextKey="ai-chat" documentId={documentId} compact />}
    </div>
  );
};

export default ChatInterface;
