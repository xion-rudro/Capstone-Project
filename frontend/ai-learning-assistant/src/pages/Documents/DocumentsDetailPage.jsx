import React, { useState, useEffect } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import documentService from "../../services/documentService";
import Spinner from "../../components/common/Spinner";
import toast from "react-hot-toast";
import { ArrowLeft } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Tabs from "../../components/common/Tabs";
import DocumentNotesPanel from "../../components/notes/DocumentNotesPanel";

import ChatInterface from "../../components/Chat/ChatInterface";
import AIActions from "../../components/ai/AiAction";
import FlashcardManager from "../../components/flashcards/FlashcardManager";
import QuizManager from "../../components/quizzes/QuizManager";

const DocumentDetailPage = () => {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const [document, setDocument] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pdfUrl, setPdfUrl] = useState(null);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [pdfError, setPdfError] = useState('');
  const [pdfAttempt, setPdfAttempt] = useState(0);
  const pageNumber = Math.max(1, Number(searchParams.get("page")) || 1);
  const requestedTab = searchParams.get("tab");
  const activeTab = ["Content", "Chat", "AI Actions", "Flashcards", "Quizzes"].includes(requestedTab) ? requestedTab : "Content";

  const changeTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const openPage = (page) => {
    const requestedPage = Math.max(1, Number(page) || 1);
    const next = new URLSearchParams(searchParams);
    next.set("page", String(requestedPage));
    next.set("tab", "Content");
    setSearchParams(next, { replace: true });
  };

  
  useEffect(() => {
    let active = true;
    let timer;

    const fetchDocumentDetails = async () => {
      try {
        const data = await documentService.getDocumentById(id);
        if (!active) return;
        setDocument(data);
        setLoading(false);
        if (data.data?.status === "processing") {
          timer = window.setTimeout(fetchDocumentDetails, 1500);
        }
      } catch (error) {
        if (active) {
          toast.error("Failed to fetch document details.");
          console.error(error);
          setLoading(false);
        }
      }
    };

    fetchDocumentDetails();

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  // Load the private PDF with the same authorization header as the rest of the API.
  useEffect(() => {
    if (!document?.data?._id) return undefined;

    let active = true;
    let objectUrl;
    Promise.resolve().then(() => {
      if (!active) return null;
      setPdfUrl(null);
      setPdfLoading(true);
      setPdfError('');
      return documentService.getDocumentFile(id);
    }).then((fileBlob) => {
        if (!fileBlob) return;
        objectUrl = URL.createObjectURL(fileBlob);
        if (active) setPdfUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((error) => {
        if (active) {
          setPdfError(error?.message || error?.error || 'Failed to load the PDF.');
        }
      })
      .finally(() => {
        if (active) setPdfLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document?.data?._id, id, pdfAttempt]);

  const retryPdf = () => setPdfAttempt((attempt) => attempt + 1);

  const renderContent = () => <DocumentNotesPanel
    documentId={id}
    documentTitle={document?.data?.title || "Document"}
    pdfUrl={pdfUrl}
    pdfLoading={pdfLoading}
    pdfError={pdfError}
    onRetryPdf={retryPdf}
    numPages={document?.data?.numPages || 0}
    pageNumber={pageNumber}
    onPageChange={openPage}
  />;

  // Render Chat Tab
  const renderChat = () => {
    return <ChatInterface onOpenSource={openPage} />;
  };

  // Render AI Actions Tab
  const renderAIActions = () => {
    return <AIActions onOpenSource={openPage} />;
  };

  // Render Flashcards Tab
  const renderFlashcardsTab = () => {
    return <FlashcardManager documentId={id} />;
  };

  // Render Quizzes Tab
  const renderQuizzesTab = () => {
    return <QuizManager documentId={id} />;
  };

  // Tabs Configuration
  const tabs = [
    {
      name: "Content",
      label: "Content",
      content: renderContent(),
    },
    {
      name: "Chat",
      label: "Chat",
      content: renderChat(),
    },
    {
      name: "AI Actions",
      label: "AI Actions",
      content: renderAIActions(),
    },
    {
      name: "Flashcards",
      label: "Flashcards",
      content: renderFlashcardsTab(),
    },
    {
      name: "Quizzes",
      label: "Quizzes",
      content: renderQuizzesTab(),
    },
  ];

  // Initial Loading
  if (loading || (document?.data?._id && String(document.data._id) !== id)) {
    return <Spinner />;
  }

  // Document Not Found
  if (!document) {
    return (
      <div className="p-6 text-center text-slate-500">
        Document not found.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Back Button */}
      <div className="mb-4">
        <Link
          to="/documents"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-emerald-600 transition-colors"
        >
          <ArrowLeft size={16} />
          Back to Documents
        </Link>
      </div>

      {/* Page Header */}
      <PageHeader title={document.data.title} />

      {document.data.status === "processing" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          This PDF is still being processed. Study tools will appear when it is ready.
        </div>
      )}
      {document.data.status === "failed" && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          Text could not be extracted from this PDF, so its study tools are unavailable.
        </div>
      )}

      {/* Document Tabs */}
      <Tabs
        tabs={document.data.status === "ready" ? tabs : tabs.filter((tab) => tab.name === "Content")}
        activeTab={activeTab}
        setActiveTab={changeTab}
      />
    </div>
  );
};

export default DocumentDetailPage;
