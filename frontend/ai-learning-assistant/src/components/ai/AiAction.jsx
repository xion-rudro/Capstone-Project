import React, { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Sparkles, BookOpen, Lightbulb, PenLine, X, BookmarkPlus, StickyNote } from "lucide-react";
import aiService from "../../services/aiService";
import toast from "react-hot-toast";
import MarkdownRenderer from "../common/MarkdownRenderer";
import WhiteboardEditor from "../whiteboard/WhiteboardEditor";
import notesService from "../../services/notesService";
import whiteboardService from "../../services/whiteboardService";
import { publishWhiteboardUpdate } from "../../utils/whiteboardEvents";

const AIActions = ({ onOpenSource }) => {
  const { id: documentId } = useParams();
  const [searchParams] = useSearchParams();
  const initialConcept = searchParams.get("concept")?.trim() || "";
  const autoExplainedConcept = useRef("");

  const [loadingAction, setLoadingAction] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalContent, setModalContent] = useState("");
  const [modalTitle, setModalTitle] = useState("");
  const [modalSources, setModalSources] = useState([]);
  const [modalKind, setModalKind] = useState("summary");
  const [concept, setConcept] = useState("");
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => {
    if (!initialConcept || autoExplainedConcept.current === initialConcept) return undefined;
    autoExplainedConcept.current = initialConcept;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return null;
      setConcept(initialConcept);
      setLoadingAction("explain");
      return aiService.explainConcept(documentId, initialConcept);
    }).then((result) => {
      if (!active || !result) return;
      setModalTitle(`Explanation of "${initialConcept}"`);
      setModalContent(result?.explanation || "");
      setModalSources(result?.citations || []);
      setModalKind("ai-explanation");
      setIsModalOpen(true);
    }).catch((error) => {
      if (active) toast.error(error?.error || error?.message || "Could not explain this topic.");
    }).finally(() => {
      if (active) setLoadingAction(null);
    });
    return () => { active = false; };
  }, [documentId, initialConcept]);

  // Generate Summary
  const handleGenerateSummary = async () => {
    setLoadingAction("summary");

    try {
      const result = await aiService.generateSummary(documentId);

      setModalTitle("Generated Summary");
      setModalContent(result?.summary || "");
      setModalSources(result?.citations || []);
      setModalKind("summary");
      setIsModalOpen(true);
    } catch {
      toast.error("Failed to generate summary.");
    } finally {
      setLoadingAction(null);
    }
  };

  // Explain Concept
  const handleExplainConcept = async (e) => {
    e.preventDefault();

    if (!concept.trim()) {
      toast.error("Please enter a concept to explain.");
      return;
    }

    setLoadingAction("explain");

    try {
      const result = await aiService.explainConcept(documentId, concept);

      setModalTitle(`Explanation of "${concept}"`);
      setModalContent(result?.explanation || "");
      setModalSources(result?.citations || []);
      setModalKind("ai-explanation");
      setIsModalOpen(true);
      setConcept("");
    } catch {
      toast.error("Failed to explain concept.");
    } finally {
      setLoadingAction(null);
    }
  };

  const saveResultAsNote = async () => {
    try {
      await notesService.createNote({ documentId, pageNumber: modalKind === "summary" ? null : modalSources[0]?.pageNumber || null, type: modalKind, title: modalTitle, content: modalContent });
      toast.success("Saved to Notes & bookmarks.");
    } catch (error) { toast.error(error?.error || error?.message || "Could not save this result."); }
  };

  const addResultToWhiteboard = async () => {
    try {
      const board = await whiteboardService.importContent({ contextKey: "ai-actions", documentId, title: modalTitle, content: modalContent });
      publishWhiteboardUpdate("ai-actions", documentId, board);
      toast.success("Editable note added to the whiteboard.");
    } catch (error) { toast.error(error?.error || error?.message || "Could not add this result to the whiteboard."); }
  };

  return (
    <>
      <div className={showNotes ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]" : ""}>
      <div className="ai-actions-shell min-w-0 rounded-2xl shadow-sm overflow-hidden">
        {/* Header */}
        <div className="ai-actions-header flex items-center justify-between gap-3 px-6 py-5 border-b">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-md shadow-emerald-500/20">
              <Sparkles className="w-5 h-5 text-white" strokeWidth={2} />
            </div>

            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                AI Assistant
              </h3>
              <p className="text-xs text-slate-500">
                Powered by advanced AI
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setShowNotes((open) => !open)} aria-expanded={showNotes} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"><PenLine size={14} /> {showNotes ? "Close notes" : "Take notes"}</button>
        </div>

        <div className="p-6 space-y-6">
          {/* Generate Summary */}
          <div className="ai-action-card p-5 rounded-xl transition-colors">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 flex items-center justify-center">
                <BookOpen
                  className="w-5 h-5 text-emerald-600"
                  strokeWidth={2}
                />
              </div>

              <h4 className="text-base font-semibold text-slate-900">
                Generate Summary
              </h4>
            </div>

            <p className="text-sm text-slate-500 mb-4">
              Get a concise summary of the entire document.
            </p>

            <button
              type="button"
              onClick={handleGenerateSummary}
              disabled={loadingAction !== null}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loadingAction === "summary" ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Loading...
                </span>
              ) : (
                "Summarize"
              )}
            </button>
          </div>

          {/* Explain Concept */}
          <div className="ai-action-card ai-explain-card p-5 rounded-xl transition-colors">
            <form onSubmit={handleExplainConcept}>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center">
                  <Lightbulb
                    className="w-5 h-5 text-amber-600"
                    strokeWidth={2}
                  />
                </div>

                <h4 className="text-base font-semibold text-slate-900">
                  Explain a Concept
                </h4>
              </div>

              <p className="text-sm text-slate-500 mb-4">
                Enter a topic or concept from the document to get a detailed
                explanation.
              </p>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="e.g., React Hooks"
                  className="ai-action-input flex-1 px-4 py-2.5 rounded-lg border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:bg-slate-50"
                  disabled={loadingAction !== null}
                />

                <button
                  type="submit"
                  disabled={loadingAction !== null || !concept.trim()}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loadingAction === "explain" ? (
                    <span className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Loading...
                    </span>
                  ) : (
                    "Explain"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        {isModalOpen && (
          <section className="ai-result-content mx-6 mb-6 rounded-xl border border-emerald-100 bg-emerald-50/50 p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h4 className="text-base font-semibold text-slate-900">{modalTitle}</h4>
              <button type="button" onClick={() => setIsModalOpen(false)} aria-label="Close result" className="rounded-lg p-1 text-slate-500 transition hover:bg-white hover:text-slate-800"><X size={18} /></button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto"><MarkdownRenderer content={modalContent} /></div>
            {modalSources.length > 0 && <div className="mt-4 border-t border-emerald-100 pt-3"><p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">Source pages in this PDF</p><div className="flex flex-wrap gap-2">{modalSources.map((source) => <button key={`${source.pageNumber}-${source.chunkIndex || ""}`} type="button" onClick={() => onOpenSource?.(source.pageNumber)} className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100">Page {source.pageNumber}</button>)}</div></div>}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-emerald-100 pt-3"><button type="button" onClick={() => void saveResultAsNote()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><BookmarkPlus size={14} />Save to notes</button><button type="button" onClick={() => void addResultToWhiteboard()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><StickyNote size={14} />Add to whiteboard</button></div>
          </section>
        )}
      </div>
      {showNotes && <WhiteboardEditor contextKey="ai-actions" documentId={documentId} compact />}
      </div>
    </>
  );
};

export default AIActions;
