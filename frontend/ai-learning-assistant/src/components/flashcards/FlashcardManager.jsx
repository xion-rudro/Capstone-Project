
import React, { useState, useEffect, useCallback } from "react";

import {
    Plus,
    ChevronLeft,
    ChevronRight,
    Trash2,
    ArrowLeft,
    Sparkles,
    Brain,
    PenLine,
} from "lucide-react";
import toast from "react-hot-toast";
import moment from "moment";

import flashcardService from "../../services/flashcardService";
import aiService from "../../services/aiService";
import Spinner from "../common/Spinner";
import Modal from "../common/Modal";
import Flashcard from "./Flashcard";
import WhiteboardEditor from "../whiteboard/WhiteboardEditor";
import whiteboardService from "../../services/whiteboardService";
import { publishWhiteboardUpdate } from "../../utils/whiteboardEvents";

const FlashcardManager = ({ documentId }) => {

    const [flashcardSets, setFlashcardSets] = useState([]);
    const [selectedSet, setSelectedSet] = useState(null);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [currentCardIndex, setCurrentCardIndex] = useState(0);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [setToDelete, setSetToDelete] = useState(null);
    const [showNotes, setShowNotes] = useState(false);
    const [reviewingCardId, setReviewingCardId] = useState("");

    const fetchFlashcardSets = useCallback(async () => {
        try {
            const response = await flashcardService.getFlashcardsForDocument(
                documentId
            );
            setFlashcardSets(response.data);

        } catch (error) {
            toast.error("Failed to fetch flashcard sets.");
            console.error(error);
        } finally {
            setLoading(false);
        }
    }, [documentId]);

    useEffect(() => {
        if (documentId) void Promise.resolve().then(fetchFlashcardSets);
    }, [documentId, fetchFlashcardSets]);

    const handleGenerateFlashcards = async () => {
        setGenerating(true);
        try {
            await aiService.generateFlashcards(documentId);
            toast.success("Flashcards generated successfully!");
            await fetchFlashcardSets();

        } catch (error) {
            toast.error(error.message || "Failed to generate flashcards.");

        } finally {
            setGenerating(false);
        }
    };

    const handleNextCard = () => {
        if (selectedSet) {
            setCurrentCardIndex(
                (prevIndex) => (prevIndex + 1) % selectedSet.cards.length
            );
        }
    };

    const handlePrevCard = () => {
        if (selectedSet) {
            setCurrentCardIndex(
                (prevIndex) =>
                    (prevIndex - 1 + selectedSet.cards.length) % selectedSet.cards.length
            );
        }
    };

    const handleReview = async (rating) => {
        const currentCard = selectedSet?.cards[currentCardIndex];
        if (!currentCard || reviewingCardId) return;

        setReviewingCardId(currentCard._id);
        try {
            const response = await flashcardService.reviewFlashcard(currentCard._id, rating);
            const reviewedCard = response.data?.card;
            if (reviewedCard) {
                const updateSet = (set) => set._id === selectedSet._id
                    ? { ...set, cards: set.cards.map((card) => card._id === reviewedCard._id ? reviewedCard : card) }
                    : set;
                const updatedSets = flashcardSets.map(updateSet);
                setFlashcardSets(updatedSets);
                setSelectedSet(updateSet(selectedSet));
            }
            const dueLabel = response.data?.nextReviewAt ? moment(response.data.nextReviewAt).fromNow() : "soon";
            toast.success(`Review saved · next review ${dueLabel}.`);
        } catch {
            toast.error("Failed to review flashcard.");
        } finally { setReviewingCardId(""); }
    };

    const addCurrentCardToWhiteboard = async () => {
        const currentCard = selectedSet?.cards[currentCardIndex];
        if (!currentCard) return;
        try {
            const title = `Flashcard · ${currentCard.question.slice(0, 70)}`;
            const board = await whiteboardService.importContent({ contextKey: "flashcards", documentId, title, content: `Question\n${currentCard.question}\n\nAnswer\n${currentCard.answer}` });
            publishWhiteboardUpdate("flashcards", documentId, board);
            toast.success("Editable flashcard note added to the whiteboard.");
        } catch (error) { toast.error(error?.error || error?.message || "Could not add this card to the whiteboard."); }
    };

    const handleToggleStar = async (cardId) => {
        try {
            await flashcardService.toggleStar(cardId);
            const updatedSets = flashcardSets.map((set) => {
                if (set._id === selectedSet._id) {
                    const updatedCards = set.cards.map((card) =>
                        card._id === cardId ? { ...card, isStarred: !card.isStarred } : card
                    );
                    return { ...set, cards: updatedCards };
                }
                return set;
            });
            setFlashcardSets(updatedSets);
            setSelectedSet(updatedSets.find((set) => set._id === selectedSet._id));
            toast.success("Flashcard starred status updated!");

        } catch {
            toast.error("Failed to update star status.");
        }
    };

    const handleDeleteRequest = (e, set) => {
        e.stopPropagation();
        setSetToDelete(set);
        setIsDeleteModalOpen(true);
    };

    const handleConfirmDelete = async () => {
        if (!setToDelete) return;
        setDeleting(true);
        try {
            await flashcardService.deleteFlashcardSet(setToDelete._id);
            toast.success("Flashcard set deleted successfully!");
            setIsDeleteModalOpen(false);
            setSetToDelete(null);
            await fetchFlashcardSets();
        } catch (error) {
            toast.error(error.message || "Failed to delete flashcard set.");
        } finally {
            setDeleting(false);
        }
    };

    const handleSelectSet = (set) => {
        setSelectedSet(set);
        setCurrentCardIndex(0);
    };

    const renderFlashcardViewer = () => {
        const currentCard = selectedSet.cards[currentCardIndex];

        return (
            <div className="">

                {/* Back Button */}
                <button
                    onClick={() => setSelectedSet(null)}
                    className="group inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-600 transition-colors duration-200"
                >
                    <ArrowLeft
                        className="w-4 h-4 group-hover:-translate-x-1 transition-transform duration-200"
                        strokeWidth={2}
                    />
                    Back to Sets
                </button>

                <button type="button" onClick={() => void addCurrentCardToWhiteboard()} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"><PenLine size={14} />Add this card to the whiteboard</button>

                <div className="flex flex-col items-center space-y-8">
                    <div className="w-full max-w-2xl">
                        <Flashcard
                            key={currentCard._id}
                            flashcard={currentCard}
                            onToggleStar={handleToggleStar}
                        />
                    </div>

                    <div className="flex items-center gap-6">

                        <button
                            onClick={handlePrevCard}
                            disabled={selectedSet.cards.length <= 1}
                            className="group flex items-center gap-2 px-5 h-11 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100"
                        >
                            <ChevronLeft
                                className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform duration-200"
                                strokeWidth={2.5}
                            />

                            Previous

                        </button>

                        <div className="px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
                            <span className="text-sm font-semibold text-slate-700">
                                {currentCardIndex + 1}{" "}
                                <span className="text-slate-400 font-normal">/</span>{" "}
                                {selectedSet.cards.length}
                            </span>
                        </div>

                        <button
                            onClick={handleNextCard}
                            disabled={selectedSet.cards.length <= 1}
                            className="group flex items-center gap-2 px-5 h-11 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100"
                        >
                            Next
                            <ChevronRight
                                className="w-4 h-4 group-hover:translate-x-0.5 transition-transform duration-200"
                                strokeWidth={2.5}
                            />
                        </button>
                    </div>
                    <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="mb-3 text-center text-xs font-bold text-slate-600">How well did you remember this?</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{ rating: "again", label: "Again", style: "bg-rose-100 text-rose-800 hover:bg-rose-200" }, { rating: "hard", label: "Hard", style: "bg-amber-100 text-amber-800 hover:bg-amber-200" }, { rating: "good", label: "Good", style: "bg-emerald-100 text-emerald-800 hover:bg-emerald-200" }, { rating: "easy", label: "Easy", style: "bg-sky-100 text-sky-800 hover:bg-sky-200" }].map(({ rating, label, style }) => <button key={rating} type="button" disabled={Boolean(reviewingCardId)} onClick={() => void handleReview(rating)} className={`rounded-xl px-3 py-2.5 text-sm font-bold transition disabled:cursor-wait disabled:opacity-50 ${style}`}>{reviewingCardId === currentCard._id ? "Saving…" : label}</button>)}</div><p className="mt-2 text-center text-[10px] text-slate-400">Choosing a rating schedules this card. Moving between cards does not change its review history.</p></div>
                </div>
            </div>
        );
    };

    const renderSetList = () => {
        if (loading) {
            return (
                <div className="flex items-center justify-center py-20">
                    <Spinner />
                </div>
            );
        }

        if (flashcardSets.length === 0) {
            return (
                <div className="flex flex-col items-center justify-center py-16 px-6">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-100 mb-2">
                        <Brain className="w-8 h-8 text-emerald-600 " strokeWidth={2} />
                    </div>
                    <h3 className="text-xl font-semibold text-slate-900 mb-2">
                        No Flashcards Yet
                    </h3>

                    <p className="text-sm text-slate-500 mb-8 text-center max-w-sm">
                        Generate flashcards from your document to start learning and
                        reinforce your knowledge.
                    </p>
                    <button
                        onClick={handleGenerateFlashcards}
                        disabled={generating}
                        className="group inline-flex items-center gap-2 px-6 h-12 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 text-white font-semibold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-emerald-500/25 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100">
                        {generating ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Generating....
                            </>
                        ) : (
                            <>
                                <Sparkles className="w-4 h-4" strokeWidth={2} />
                                Generate Flashcards
                            </>
                        )}
                    </button>
                </div>
            );
        }

        return (
            <div className="space-y-6">
                {/* Header with Generate Button */}
                <div className="flex items-center justify-between">

                    <div>
                        <h3 className="text-lg font-semibold text-slate-900">
                            Your Flashcard Sets
                        </h3>

                        <p className="text-sm text-slate-500 mt-1">
                            {flashcardSets.length}{" "}
                            {flashcardSets.length === 1 ? "set" : "sets"} available
                        </p>
                    </div>

                    <button
                        onClick={handleGenerateFlashcards}
                        disabled={generating}
                        className="group inline-flex items-center gap-2 px-5 bg-gradient-to-r from-emerald-500 hover:from-emerald-600 hover:to-teal-600 text-white font-semibold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-emerald-500/25 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 "
                    >
                        {generating ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Generating....
                            </>
                        ) : (
                            <>
                                <Plus className="w-4 h-4" strokeWidth={2.5} />
                                Generate New Set
                            </>
                        )}
                    </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

                    {flashcardSets.map((set) => (
                        <div
                            key={set._id}
                            onClick={() => handleSelectSet(set)}
                            className="group relative bg-white/80 backdrop-blur-xl border-2 border-slate-200 hover:border-emerald-300 rounded-2xl p-6 cursor-pointer transition-all duration-200 hover:shadow-lg hover:shadow-emerald-500/10"
                        >

                            <button
                                onClick={(e) => handleDeleteRequest(e, set)}
                                className="absolute top-4 right-4 p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all duration-200 opacity-0 group-hover:opacity-100"
                            >

                                <Trash2 className="w-4 h-4" strokeWidth={2} />
                            </button>

                            <div className="space-y-4">
                                <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-100 to-teal-100">
                                    <Brain className="w-6 h-6 text-emerald-600" strokeWidth={2} />
                                </div>

                                <div>
                                    <h4 className="text-base font-semibold text-slate-900 mb-1">
                                        Flashcard Set
                                    </h4>

                                    <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                                        Created {moment(set.createdAt).format("MMM D, YYYY")}
                                    </p>
                                </div>

                                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                                    <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                                        <span className="text-sm font-semibold text-emerald-700">
                                            {set.cards.length} {""}
                                            {set.cards.length === 1 ? "card" : "cards"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <>
            <div className="mb-4 flex justify-end">
                <button type="button" onClick={() => setShowNotes((open) => !open)} aria-expanded={showNotes} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50">
                    <PenLine size={16} /> {showNotes ? "Close notes" : "Take flashcard notes"}
                </button>
            </div>
            <div className={showNotes ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]" : ""}>
                <div className="min-w-0 rounded-3xl border border-slate-200/60 bg-white/80 p-8 shadow-xl shadow-slate-200/50 backdrop-blur-xl">
                    {selectedSet ? renderFlashcardViewer() : renderSetList()}
                </div>
                {showNotes && <WhiteboardEditor contextKey="flashcards" documentId={documentId} compact />}
            </div>

            <Modal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                title="Delete Flashcard Set?"
            >

                <div className="space-y-6">
                    <p className="text-sm text-slate-600">
                        Are you sure you want to delete this flashcard set? This action cannot be undone and all cards will be permanently removed.
                    </p>

                    <div className="flex items-center justify-end gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() => setIsDeleteModalOpen(false)}
                            disabled={deleting}
                            className="px-5 h-11 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                        >Cancel
                        </button>
                        <button
                            onClick={handleConfirmDelete}
                            disabled={deleting}
                            className="px-5 h-11 bg-gradient-to-r from-rose-500 to-red-500 hover:from-rose-600 hover:to-red-600 text-white font-semibold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-rose-500/25 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
                        >
                            {deleting ? (
                                <span className="flex items-center gap-2">
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    Deleting...
                                </span>
                            ) : (
                                "Delete Set"
                            )}
                        </button>
                    </div>

                </div>
            </Modal>
        </>
    );
};

export default FlashcardManager;
