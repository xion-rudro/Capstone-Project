import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Download, Eraser, FileText, Highlighter, MousePointer2, Move, PenLine, Plus, Redo2, Save, Shapes, StickyNote, Trash2, Type, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuth from '../../context/useAuth';
import aiService from '../../services/aiService';
import subjectService from '../../services/subjectService';
import whiteboardService from '../../services/whiteboardService';

const STORAGE_PREFIX = 'ai-learning-whiteboard-v1';
const DEFAULT_COLOR = '#123c55';
const CONTEXT_LABELS = { flashcards: 'Flashcard notes', 'ai-chat': 'AI chat notes', 'ai-actions': 'AI action notes', personal: 'Personal whiteboard' };
const SHAPE_TOOLS = ['rectangle', 'ellipse', 'arrow', 'connector'];
const BOARD_WIDTH = 1000;
const BOARD_HEIGHT = 650;
const makeId = () => window.crypto?.randomUUID?.() || `element-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const sanitizeHtml = (html) => {
  if (typeof window === 'undefined' || !html) return '';
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const output = document.createElement('div');
  const allowedTags = new Set(['DIV', 'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'MARK', 'UL', 'OL', 'LI']);
  const blockedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH']);
  const copySafeNodes = (source, destination) => Array.from(source.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) { destination.appendChild(document.createTextNode(node.textContent || '')); return; }
    if (node.nodeType !== Node.ELEMENT_NODE || blockedTags.has(node.tagName)) return;
    if (allowedTags.has(node.tagName)) { const safe = document.createElement(node.tagName.toLowerCase()); copySafeNodes(node, safe); destination.appendChild(safe); return; }
    copySafeNodes(node, destination);
  });
  copySafeNodes(parsed.body, output);
  return output.innerHTML;
};

const readBoard = (key, defaultTitle) => {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) || '{}');
    return {
      title: typeof stored.title === 'string' ? stored.title : defaultTitle,
      noteHtml: sanitizeHtml(typeof stored.noteHtml === 'string' ? stored.noteHtml : ''),
      elements: Array.isArray(stored.elements) ? stored.elements.filter((element) => element && typeof element.id === 'string' && typeof element.type === 'string') : [],
      strokes: Array.isArray(stored.strokes) ? stored.strokes.filter((stroke) => stroke && Array.isArray(stroke.points) && stroke.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) : [],
      zoom: Number.isFinite(stored.zoom) ? Math.max(0.5, Math.min(1.6, stored.zoom)) : 1,
      subjectId: stored.subjectId || '', topicId: stored.topicId || '',
    };
  } catch { return { title: defaultTitle, noteHtml: '', elements: [], strokes: [], zoom: 1, subjectId: '', topicId: '' }; }
};

const normalizeServerBoard = (serverBoard, fallback, defaultTitle) => serverBoard ? ({
  title: serverBoard.title || fallback.title || defaultTitle,
  noteHtml: sanitizeHtml(serverBoard.noteHtml || ''),
  elements: Array.isArray(serverBoard.elements) ? serverBoard.elements : [],
  strokes: Array.isArray(serverBoard.strokes) ? serverBoard.strokes : [],
  zoom: Number.isFinite(serverBoard.zoom) ? Math.max(0.5, Math.min(1.6, serverBoard.zoom)) : 1,
  subjectId: String(serverBoard.subjectId || ''), topicId: String(serverBoard.topicId || ''),
}) : fallback;

const makeTextElement = (content, type = 'sticky', offset = 0) => ({
  id: makeId(), type, text: String(content || '').slice(0, 10000), title: '',
  x: 7 + (offset % 3) * 29, y: 8 + (offset % 5) * 13, width: 25, height: 18,
  color: type === 'sticky' ? ['#fff2b8', '#d9f2e9', '#e8e2ff', '#d9efff'][offset % 4] : '#ffffff',
});

const WhiteboardEditor = ({ contextKey = 'personal', documentId = 'general', compact = false }) => {
  const { user } = useAuth();
  const contextLabel = CONTEXT_LABELS[contextKey] || CONTEXT_LABELS.personal;
  const userKey = user?._id || user?.id || user?.email || 'local-user';
  const storageKey = `${STORAGE_PREFIX}:${encodeURIComponent(String(userKey))}:${contextKey}:${encodeURIComponent(String(documentId || 'general'))}`;
  const serverDocumentId = /^[a-f\d]{24}$/i.test(String(documentId || '')) ? String(documentId) : '';
  const defaultTitle = contextKey === 'personal' ? 'Untitled whiteboard' : contextLabel;
  const [board, setBoard] = useState(() => readBoard(storageKey, defaultTitle));
  const [mode, setMode] = useState('canvas');
  const [tool, setTool] = useState('select');
  const [penColor, setPenColor] = useState(DEFAULT_COLOR);
  const [penWidth, setPenWidth] = useState(4);
  const [saveState, setSaveState] = useState('Loading board…');
  const [isServerLoaded, setIsServerLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [subjects, setSubjects] = useState([]);
  const [topicInput, setTopicInput] = useState('');
  const [aiLoading, setAiLoading] = useState('');
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const viewportRef = useRef(null);
  const editorRef = useRef(null);
  const boardRef = useRef(board);
  const activeStrokeRef = useRef(null);
  const interactionRef = useRef(null);
  const pastRef = useRef([]);
  const futureRef = useRef([]);
  const textBeforeRef = useRef(null);
  const saveSequenceRef = useRef(0);
  useEffect(() => { boardRef.current = board; }, [board]);
  const baseWidth = compact ? 680 : BOARD_WIDTH;
  const baseHeight = compact ? 500 : BOARD_HEIGHT;
  const selectedSubject = subjects.find((subject) => String(subject._id) === String(board.subjectId));
  const availableTopics = selectedSubject?.topics || [];
  const serverDocument = serverDocumentId || undefined;

  const updateWithHistory = useCallback((updater) => {
    pastRef.current = [...pastRef.current.slice(-49), boardRef.current];
    setCanUndo(true);
    futureRef.current = [];
    setCanRedo(false);
    setBoard((current) => typeof updater === 'function' ? updater(current) : updater);
  }, []);
  const rememberBeforeDirectEdit = useCallback((previousBoard) => {
    if (previousBoard) { pastRef.current = [...pastRef.current.slice(-49), previousBoard]; setCanUndo(true); }
    futureRef.current = [];
    setCanRedo(false);
  }, []);

  useEffect(() => {
    let active = true;
    const fallback = readBoard(storageKey, defaultTitle);
    whiteboardService.getBoard(contextKey, serverDocument)
      .then((saved) => {
        if (!active) return;
        setBoard(normalizeServerBoard(saved, fallback, defaultTitle));
        setSaveState(saved ? 'Saved to your account' : 'Ready to save');
      })
      .catch(() => {
        if (!active) return;
        setBoard(fallback);
        setSaveState('Saved on this device');
      })
      .finally(() => { if (active) setIsServerLoaded(true); });
    return () => { active = false; };
  }, [contextKey, serverDocument, storageKey, defaultTitle]);

  useEffect(() => {
    let active = true;
    subjectService.getSubjects().then((items) => { if (active) setSubjects(items || []); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (mode === 'text' && editorRef.current) editorRef.current.innerHTML = board.noteHtml;
  }, [mode, board.noteHtml]);

  useEffect(() => {
    if (!isServerLoaded) return undefined;
    const sequence = ++saveSequenceRef.current;
    const timer = window.setTimeout(async () => {
      if (sequence === saveSequenceRef.current) setSaveState('Saving…');
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(board));
        await whiteboardService.saveBoard({ ...board, contextKey, documentId: serverDocument, subjectId: board.subjectId || undefined, topicId: board.topicId || undefined });
        if (sequence === saveSequenceRef.current) setSaveState('Saved to your account');
      } catch {
        if (sequence === saveSequenceRef.current) setSaveState('Saved on this device');
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [board, contextKey, serverDocument, storageKey, isServerLoaded]);

  const drawStroke = (context, stroke, width, height) => {
    if (!stroke.points?.length) return;
    context.save();
    context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    context.strokeStyle = stroke.color || DEFAULT_COLOR;
    context.fillStyle = stroke.color || DEFAULT_COLOR;
    context.lineWidth = stroke.width || 4;
    context.lineCap = 'round'; context.lineJoin = 'round';
    const first = stroke.points[0];
    if (stroke.points.length === 1) { context.beginPath(); context.arc(first.x * width, first.y * height, Math.max(1, context.lineWidth / 2), 0, Math.PI * 2); context.fill(); }
    else { context.beginPath(); context.moveTo(first.x * width, first.y * height); stroke.points.slice(1).forEach((point) => context.lineTo(point.x * width, point.y * height)); context.stroke(); }
    context.restore();
  };

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.offsetWidth; const height = canvas.offsetHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    boardRef.current.strokes.forEach((stroke) => drawStroke(context, stroke, width, height));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const observer = new ResizeObserver(redrawCanvas);
    observer.observe(canvas); redrawCanvas();
    return () => observer.disconnect();
  }, [redrawCanvas]);
  useEffect(() => { redrawCanvas(); }, [board.strokes, redrawCanvas]);

  const normalizedPoint = (event) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect?.height) return { x: 0, y: 0 };
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
  };

  const startPen = (event) => {
    const point = normalizedPoint(event);
    const stroke = { tool, color: penColor, width: tool === 'eraser' ? Math.max(14, penWidth * 4) : penWidth, points: [point] };
    activeStrokeRef.current = stroke;
    event.currentTarget.setPointerCapture(event.pointerId);
    const canvas = canvasRef.current; const context = canvas?.getContext('2d');
    if (context && canvas) drawStroke(context, stroke, canvas.offsetWidth, canvas.offsetHeight);
  };
  const handleStagePointerDown = (event) => {
    if (mode !== 'canvas') return;
    if (tool === 'pen' || tool === 'eraser') { event.preventDefault(); startPen(event); return; }
    if (tool === 'pan') {
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      interactionRef.current = { kind: 'pan', startX: event.clientX, startY: event.clientY, left: viewportRef.current?.scrollLeft || 0, top: viewportRef.current?.scrollTop || 0 };
      return;
    }
    if (tool === 'select') { setSelectedId(''); return; }
    if (!['sticky', 'text', ...SHAPE_TOOLS].includes(tool)) return;
    const point = normalizedPoint(event);
    const element = { id: makeId(), type: tool, x: point.x * 100 - 8, y: point.y * 100 - 5, width: tool === 'text' ? 22 : 20, height: tool === 'text' ? 12 : 15, text: tool === 'text' ? 'Type here…' : '', title: tool === 'sticky' ? 'Key idea' : '', color: tool === 'sticky' ? '#fff2b8' : penColor };
    updateWithHistory((current) => ({ ...current, elements: [...current.elements, element] }));
    setSelectedId(element.id); setTool('select');
  };
  const handleStagePointerMove = (event) => {
    const interaction = interactionRef.current;
    if (activeStrokeRef.current) {
      const stroke = activeStrokeRef.current; const nextPoint = normalizedPoint(event); const previous = stroke.points[stroke.points.length - 1];
      stroke.points.push(nextPoint);
      const canvas = canvasRef.current; const context = canvas?.getContext('2d');
      if (context && canvas) { context.save(); context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over'; context.strokeStyle = stroke.color; context.lineWidth = stroke.width; context.lineCap = 'round'; context.lineJoin = 'round'; context.beginPath(); context.moveTo(previous.x * canvas.offsetWidth, previous.y * canvas.offsetHeight); context.lineTo(nextPoint.x * canvas.offsetWidth, nextPoint.y * canvas.offsetHeight); context.stroke(); context.restore(); }
      return;
    }
    if (!interaction) return;
    if (interaction.kind === 'pan') {
      if (viewportRef.current) { viewportRef.current.scrollLeft = interaction.left - (event.clientX - interaction.startX); viewportRef.current.scrollTop = interaction.top - (event.clientY - interaction.startY); }
      return;
    }
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect?.height) return;
    const dx = ((event.clientX - interaction.startX) / rect.width) * 100;
    const dy = ((event.clientY - interaction.startY) / rect.height) * 100;
    setBoard((current) => ({ ...current, elements: current.elements.map((element) => element.id !== interaction.id ? element : interaction.kind === 'resize'
      ? { ...element, width: Math.max(8, Math.min(92 - element.x, interaction.width + dx)), height: Math.max(7, Math.min(92 - element.y, interaction.height + dy)) }
      : { ...element, x: Math.max(0, Math.min(90, interaction.x + dx)), y: Math.max(0, Math.min(90, interaction.y + dy)) }) }));
  };
  const finishPointer = (event) => {
    if (activeStrokeRef.current) {
      const stroke = activeStrokeRef.current; activeStrokeRef.current = null;
      updateWithHistory((current) => ({ ...current, strokes: [...current.strokes, stroke] }));
      redrawCanvas();
    }
    interactionRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const beginMove = (event, element) => {
    if (tool !== 'select') return;
    event.stopPropagation();
    if (event.target instanceof HTMLTextAreaElement) { setSelectedId(element.id); return; }
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedId(element.id); rememberBeforeDirectEdit(boardRef.current);
    interactionRef.current = { kind: 'move', id: element.id, startX: event.clientX, startY: event.clientY, x: element.x, y: element.y };
  };
  const beginResize = (event, element) => {
    event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId);
    rememberBeforeDirectEdit(boardRef.current);
    interactionRef.current = { kind: 'resize', id: element.id, startX: event.clientX, startY: event.clientY, width: element.width, height: element.height };
  };
  const undo = () => {
    if (!pastRef.current.length) return;
    futureRef.current = [...futureRef.current, boardRef.current];
    setBoard(pastRef.current.pop()); setCanUndo(pastRef.current.length > 0); setCanRedo(true); setSelectedId('');
  };
  const redo = () => {
    if (!futureRef.current.length) return;
    pastRef.current = [...pastRef.current, boardRef.current];
    setBoard(futureRef.current.pop()); setCanUndo(true); setCanRedo(futureRef.current.length > 0); setSelectedId('');
  };
  const deleteSelected = useCallback(() => {
    if (selectedId) {
      const selectedElementExists = boardRef.current.elements.some((element) => element.id === selectedId);
      if (selectedElementExists) {
        updateWithHistory((current) => ({ ...current, elements: current.elements.filter((element) => element.id !== selectedId) }));
      }
      setSelectedId('');
      return;
    }

    // Pen and eraser marks are stored as strokes rather than selectable elements.
    // When nothing is selected, the trash control clears those strokes and undo restores them.
    if (boardRef.current.strokes.length) {
      updateWithHistory((current) => ({ ...current, strokes: [] }));
    }
  }, [selectedId, updateWithHistory]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) && mode === 'canvas') { event.preventDefault(); deleteSelected(); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteSelected, mode, selectedId]);

  const updateText = () => setBoard((current) => ({ ...current, noteHtml: sanitizeHtml(editorRef.current?.innerHTML || '') }));
  const handlePaste = (event) => {
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain'); const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !editorRef.current) return;
    const range = selection.getRangeAt(0); if (!editorRef.current.contains(range.commonAncestorContainer)) return;
    range.deleteContents(); const fragment = document.createDocumentFragment(); let caretNode = null;
    text.split(/\r?\n/).forEach((line, index) => { if (index > 0) fragment.appendChild(document.createElement('br')); caretNode = document.createTextNode(line); fragment.appendChild(caretNode); });
    if (!caretNode) return; range.insertNode(fragment); range.setStartAfter(caretNode); range.collapse(true); selection.removeAllRanges(); selection.addRange(range); updateText();
  };
  const highlightSelection = () => {
    const selection = window.getSelection(); const editor = editorRef.current;
    if (!selection || !editor || selection.isCollapsed || !selection.rangeCount) { toast('Select text before highlighting.'); return; }
    const range = selection.getRangeAt(0); if (!editor.contains(range.commonAncestorContainer)) return;
    const highlight = document.createElement('mark'); highlight.appendChild(range.extractContents()); range.insertNode(highlight); selection.removeAllRanges(); updateText(); editor.focus();
  };
  const zoomTo = (value) => setBoard((current) => ({ ...current, zoom: Math.max(0.5, Math.min(1.6, value)) }));
  const updateElementText = (id, text) => setBoard((current) => ({ ...current, elements: current.elements.map((element) => element.id === id ? { ...element, text: text.slice(0, 5000) } : element) }));
  const updateElementTitle = (id, title) => setBoard((current) => ({ ...current, elements: current.elements.map((element) => element.id === id ? { ...element, title: title.slice(0, 100) } : element) }));
  const selectColor = (color) => setBoard((current) => ({ ...current, elements: current.elements.map((element) => element.id === selectedId ? { ...element, color } : element) }));

  const exportPng = () => {
    const scale = 1.5; const canvas = document.createElement('canvas'); canvas.width = BOARD_WIDTH * scale; canvas.height = BOARD_HEIGHT * scale;
    const context = canvas.getContext('2d'); context.scale(scale, scale); context.fillStyle = '#ffffff'; context.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    board.strokes.forEach((stroke) => drawStroke(context, stroke, BOARD_WIDTH, BOARD_HEIGHT));
    board.elements.forEach((element) => {
      const x = element.x / 100 * BOARD_WIDTH; const y = element.y / 100 * BOARD_HEIGHT; const width = element.width / 100 * BOARD_WIDTH; const height = element.height / 100 * BOARD_HEIGHT;
      if (element.type === 'rectangle' || element.type === 'ellipse') { context.strokeStyle = element.color || '#123c55'; context.lineWidth = 3; context.beginPath(); element.type === 'ellipse' ? context.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2) : context.rect(x, y, width, height); context.stroke(); }
      else if (element.type === 'arrow' || element.type === 'connector') { context.strokeStyle = element.color || '#123c55'; context.lineWidth = 3; context.beginPath(); context.moveTo(x, y); context.lineTo(x + width, y + height); context.stroke(); }
      else { context.fillStyle = element.color || '#fff2b8'; context.fillRect(x, y, width, height); context.fillStyle = '#1e293b'; context.font = '16px sans-serif'; const words = String(element.text || element.title || '').split(/\s+/); let line = ''; let lineY = y + 24; words.forEach((word) => { const next = line ? `${line} ${word}` : word; if (context.measureText(next).width > width - 22) { context.fillText(line, x + 10, lineY); line = word; lineY += 21; } else line = next; }); if (line) context.fillText(line, x + 10, lineY); }
    });
    const link = document.createElement('a'); link.download = `${(board.title || 'whiteboard').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.png`; link.href = canvas.toDataURL('image/png'); link.click();
  };
  const exportPdf = () => {
    const scale = 1.5; const canvas = document.createElement('canvas'); canvas.width = BOARD_WIDTH * scale; canvas.height = BOARD_HEIGHT * scale;
    const context = canvas.getContext('2d'); context.scale(scale, scale); context.fillStyle = '#fff'; context.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    board.strokes.forEach((stroke) => drawStroke(context, stroke, BOARD_WIDTH, BOARD_HEIGHT));
    board.elements.forEach((element) => { const x = element.x / 100 * BOARD_WIDTH; const y = element.y / 100 * BOARD_HEIGHT; const width = element.width / 100 * BOARD_WIDTH; const height = element.height / 100 * BOARD_HEIGHT; context.fillStyle = element.color || '#fff2b8'; context.fillRect(x, y, width, height); context.fillStyle = '#182433'; context.font = '16px sans-serif'; context.fillText(String(element.text || element.title || '').slice(0, 80), x + 10, y + 24, width - 20); });
    const printWindow = window.open('', '_blank', 'width=1100,height=800');
    if (!printWindow) { toast.error('Allow pop-ups to print the whiteboard as PDF.'); return; }
    printWindow.document.write(`<html><head><title>${board.title || 'Whiteboard'}</title><style>@page{size:landscape;margin:10mm}body{margin:0;font:16px sans-serif}h1{font-size:20px;margin:0 0 12px}img{width:100%;height:auto}</style></head><body><h1>${(board.title || 'Whiteboard').replace(/[<>]/g, '')}</h1><img src="${canvas.toDataURL('image/png')}" /></body></html>`);
    printWindow.document.close(); printWindow.onload = () => { printWindow.focus(); printWindow.print(); };
  };

  useEffect(() => {
    const handleImport = (event) => {
      const detail = event.detail || {};
      if (detail.contextKey !== contextKey || String(detail.documentId || '') !== String(serverDocumentId || '')) return;
      if (detail.board?.elements) { updateWithHistory((current) => ({ ...current, elements: detail.board.elements })); setSaveState('New material added'); }
    };
    window.addEventListener('study-whiteboard-imported', handleImport);
    return () => window.removeEventListener('study-whiteboard-imported', handleImport);
  }, [contextKey, serverDocumentId, updateWithHistory]);

  const importContent = async (content, title) => {
    try {
      const imported = await whiteboardService.importContent({ contextKey, documentId: serverDocument, title, content });
      window.dispatchEvent(new CustomEvent('study-whiteboard-imported', { detail: { contextKey, documentId: serverDocument, board: imported } }));
      setBoard((current) => ({ ...current, elements: imported.elements || [...current.elements, makeTextElement(content, 'sticky', current.elements.length)] }));
      setSaveState('Saved to your account');
      return true;
    } catch (error) { toast.error(error?.error || error?.message || 'Could not add this to the whiteboard.'); return false; }
  };
  const createMindMap = async () => {
    if (!serverDocumentId || !topicInput.trim()) { toast.error('Enter a topic from this PDF first.'); return; }
    setAiLoading('mindmap');
    try {
      const result = await aiService.generateMindMap(serverDocumentId, topicInput.trim());
      const saved = await whiteboardService.importContent({ contextKey, documentId: serverDocument, title: `Mind map: ${topicInput.trim()}`, elements: result.elements });
      window.dispatchEvent(new CustomEvent('study-whiteboard-imported', { detail: { contextKey, documentId: serverDocument, board: saved } }));
      setBoard((current) => ({ ...current, elements: saved.elements || [...current.elements, ...result.elements] }));
      toast.success('Mind map added from your PDF.'); setTopicInput('');
    } catch (error) { toast.error(error?.error || error?.message || 'Could not build this mind map.'); }
    finally { setAiLoading(''); }
  };
  const reviewBoardWithAi = async (action) => {
    setAiLoading(action);
    try {
      const result = await aiService.assistWhiteboard(action, board.elements, serverDocumentId || undefined);
      await importContent(result.result, action === 'improve' ? 'AI diagram improvements' : 'AI diagram explanation');
    } catch (error) { toast.error(error?.error || error?.message || 'AI could not review this board.'); }
    finally { setAiLoading(''); }
  };

  const toolbarTools = [
    { id: 'select', label: 'Select', icon: MousePointer2 }, { id: 'pan', label: 'Pan', icon: Move },
    { id: 'pen', label: 'Pen', icon: PenLine }, { id: 'eraser', label: 'Eraser', icon: Eraser },
    { id: 'sticky', label: 'Sticky', icon: StickyNote }, { id: 'text', label: 'Text', icon: FileText },
    { id: 'rectangle', label: 'Rectangle', icon: Shapes }, { id: 'ellipse', label: 'Circle', icon: Shapes },
    { id: 'arrow', label: 'Arrow', icon: ArrowUpRight }, { id: 'connector', label: 'Connector', icon: ArrowDownRight },
  ];
  const selectedElement = board.elements.find((element) => element.id === selectedId);

  return (
    <section className={`whiteboard-editor min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{!compact && <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-emerald-700"><StickyNote size={14} />{contextLabel}</p>}<input aria-label="Whiteboard title" value={board.title} maxLength={100} onChange={(event) => setBoard((current) => ({ ...current, title: event.target.value }))} className="w-full border-0 bg-transparent p-0 text-base font-bold text-slate-900 outline-none focus:ring-0" placeholder={contextLabel} /></div>
        <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400" aria-live="polite"><Save size={13} className="text-emerald-700" />{saveState}</span><button type="button" onClick={exportPng} title="Export as PNG" aria-label="Export as PNG" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><Download size={15} /></button><button type="button" onClick={exportPdf} title="Print or save as PDF" aria-label="Print or save as PDF" className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">PDF</button></div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Whiteboard view"><button type="button" role="tab" aria-selected={mode === 'canvas'} onClick={() => setMode('canvas')} className={`rounded-lg px-3 py-2 text-xs font-semibold ${mode === 'canvas' ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-500'}`}>Canvas</button><button type="button" role="tab" aria-selected={mode === 'text'} onClick={() => setMode('text')} className={`rounded-lg px-3 py-2 text-xs font-semibold ${mode === 'text' ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-500'}`}>Text notes</button></div>
        <div className="flex items-center gap-1"><button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo" className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"><Undo2 size={14} /></button><button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo" className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"><Redo2 size={14} /></button><button type="button" onClick={deleteSelected} disabled={!selectedId && board.strokes.length === 0} aria-label={selectedId ? 'Delete selected element' : 'Clear all handwriting'} title={selectedId ? 'Delete selected element' : 'Clear all handwriting (undo to restore)'} className="rounded-lg border border-slate-200 p-2 text-rose-600 disabled:opacity-40"><Trash2 size={14} /></button></div>
      </div>

      {mode === 'canvas' ? <>
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2">
          {toolbarTools.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={tool === id} title={label} onClick={() => setTool(id)} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold transition sm:px-2.5 ${tool === id ? 'bg-emerald-100 text-emerald-800' : 'text-slate-500 hover:bg-white hover:text-slate-800'}`}><Icon size={13} />{!compact && label}</button>)}
          <div className="ml-auto flex items-center gap-1"><button type="button" onClick={() => zoomTo(board.zoom - 0.1)} aria-label="Zoom out" className="rounded-lg bg-white p-1.5 text-slate-600"><ZoomOut size={14} /></button><input type="range" min="0.5" max="1.6" step="0.1" value={board.zoom} onChange={(event) => zoomTo(Number(event.target.value))} aria-label="Whiteboard zoom" className="w-16 accent-emerald-600" /><button type="button" onClick={() => zoomTo(board.zoom + 0.1)} aria-label="Zoom in" className="rounded-lg bg-white p-1.5 text-slate-600"><ZoomIn size={14} /></button><span className="w-8 text-right text-[10px] text-slate-400">{Math.round(board.zoom * 100)}%</span></div>
          {!compact && tool === 'pen' && <label className="flex items-center gap-1.5 text-[10px] text-slate-500">Width<input type="range" min="2" max="12" value={penWidth} onChange={(event) => setPenWidth(Number(event.target.value))} className="w-14 accent-emerald-600" /></label>}
          {['#123c55', '#0a9b87', '#e15a49', '#7058d8'].map((color) => <button key={color} type="button" aria-label={`Drawing color ${color}`} onClick={() => { setPenColor(color); if (selectedId) selectColor(color); }} className={`h-5 w-5 rounded-full border-2 ${penColor === color ? 'border-slate-700' : 'border-white'}`} style={{ backgroundColor: color }} />)}
        </div>
        {selectedElement && <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2"><span className="text-[10px] font-bold text-emerald-800">Selected element</span>{selectedElement.type === 'sticky' && <input aria-label="Sticky note title" maxLength={100} value={selectedElement.title || ''} onChange={(event) => updateElementTitle(selectedId, event.target.value)} placeholder="Title" className="w-28 rounded border border-emerald-100 px-2 py-1 text-xs" />}<button type="button" onClick={deleteSelected} className="ml-auto text-xs font-bold text-rose-600">Delete</button></div>}
        <div ref={viewportRef} className="whiteboard-viewport overflow-auto rounded-xl border border-slate-200 bg-[#f8fafb]" style={{ maxHeight: compact ? 400 : 'min(70vh, 760px)' }}>
          <div style={{ width: baseWidth * board.zoom, height: baseHeight * board.zoom, position: 'relative' }}>
            <div ref={stageRef} onPointerDown={handleStagePointerDown} onPointerMove={handleStagePointerMove} onPointerUp={finishPointer} onPointerCancel={finishPointer} className="relative touch-none overflow-hidden border border-slate-200 bg-white" style={{ width: baseWidth, height: baseHeight, transform: `scale(${board.zoom})`, transformOrigin: 'top left', backgroundImage: 'linear-gradient(#eef3f7 1px, transparent 1px), linear-gradient(90deg, #eef3f7 1px, transparent 1px)', backgroundSize: '28px 28px', cursor: tool === 'pan' ? 'grab' : tool === 'pen' ? 'crosshair' : 'default' }}>
              <canvas ref={canvasRef} aria-label="Whiteboard drawing surface" className="pointer-events-none absolute inset-0 h-full w-full" />
              {board.elements.map((element) => <div key={element.id} onPointerDown={(event) => beginMove(event, element)} className={`absolute overflow-visible ${tool === 'select' ? 'cursor-move' : 'pointer-events-none'} ${selectedId === element.id ? 'z-20 ring-2 ring-emerald-500 ring-offset-1' : 'z-10'}`} style={{ left: `${element.x}%`, top: `${element.y}%`, width: `${element.width}%`, height: `${element.height}%`, background: ['sticky', 'mindmap', 'flashcard'].includes(element.type) ? element.color || '#fff2b8' : 'transparent', border: element.type === 'rectangle' ? `2px solid ${element.color || '#123c55'}` : element.type === 'ellipse' ? `2px solid ${element.color || '#123c55'}` : element.type === 'sticky' ? '1px solid rgba(15,23,42,.08)' : 'none', borderRadius: element.type === 'ellipse' ? '9999px' : element.type === 'sticky' ? '12px' : '2px', boxShadow: ['sticky', 'mindmap', 'flashcard'].includes(element.type) ? '0 8px 18px rgba(30,55,72,.08)' : 'none' }}>
                {selectedId === element.id && tool === 'select' && ['sticky', 'mindmap', 'flashcard', 'text'].includes(element.type) && <div onPointerDown={(event) => beginMove(event, element)} className="absolute -top-2 left-1/2 z-30 h-2 w-10 -translate-x-1/2 cursor-move rounded-full bg-emerald-600 shadow" />}
                {element.type === 'arrow' || element.type === 'connector' ? <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><marker id={`arrow-${element.id}`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill={element.color || '#123c55'} /></marker></defs><line x1={element.reverseX ? '94' : '4'} y1="4" x2={element.reverseX ? '4' : '94'} y2="94" stroke={element.color || '#123c55'} strokeWidth="2.5" markerEnd={element.type === 'arrow' ? `url(#arrow-${element.id})` : undefined} /></svg> : null}
                {['sticky', 'mindmap', 'flashcard', 'text'].includes(element.type) && <textarea aria-label={element.title || 'Whiteboard text'} value={element.text || ''} onChange={(event) => updateElementText(element.id, event.target.value)} onFocus={() => { textBeforeRef.current = boardRef.current; }} onBlur={() => { rememberBeforeDirectEdit(textBeforeRef.current); textBeforeRef.current = null; }} className={`h-full w-full resize-none border-0 bg-transparent p-2 text-[11px] leading-4 text-slate-800 outline-none focus:ring-0 ${element.type === 'sticky' || element.type === 'mindmap' ? 'font-semibold' : ''}`} placeholder="Write here…" />}
                {selectedId === element.id && tool === 'select' && <button type="button" aria-label="Resize element" onPointerDown={(event) => beginResize(event, element)} className="absolute -bottom-2 -right-2 z-30 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-emerald-600 shadow" />}
              </div>)}
            </div>
          </div>
        </div>
        {!compact && <p className="mt-2 text-[11px] text-slate-400">Click the canvas with a shape tool to place it. Select elements to move or resize; press Delete to remove. Pan by dragging or use the scroll bars.</p>}
        {!compact && <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3"><label className="min-w-44 flex-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">AI mind map from this PDF<input value={topicInput} onChange={(event) => setTopicInput(event.target.value)} placeholder="Enter a topic, e.g. cell division" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-normal normal-case tracking-normal text-slate-800" /></label><button type="button" disabled={!serverDocumentId || aiLoading !== ''} onClick={() => void createMindMap()} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{aiLoading === 'mindmap' ? 'Building…' : 'Generate mind map'}</button><button type="button" disabled={aiLoading !== '' || !board.elements.length} onClick={() => void reviewBoardWithAi('explain')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{aiLoading === 'explain' ? 'Explaining…' : 'Explain diagram'}</button><button type="button" disabled={aiLoading !== '' || !board.elements.length} onClick={() => void reviewBoardWithAi('improve')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{aiLoading === 'improve' ? 'Reviewing…' : 'Suggest improvements'}</button></div>}
        {!compact && contextKey === 'personal' && <div className="mt-3 flex flex-wrap gap-2"><label className="text-[10px] font-semibold text-slate-500">Subject<select value={board.subjectId || ''} onChange={(event) => setBoard((current) => ({ ...current, subjectId: event.target.value, topicId: '' }))} className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"><option value="">No subject</option>{subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select></label><label className="text-[10px] font-semibold text-slate-500">Topic<select value={board.topicId || ''} disabled={!availableTopics.length} onChange={(event) => setBoard((current) => ({ ...current, topicId: event.target.value }))} className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"><option value="">No topic</option>{availableTopics.map((topic) => <option key={topic._id} value={topic._id}>{topic.name}</option>)}</select></label></div>}
      </> : <>
        <div className="mb-2 flex flex-wrap items-center gap-2"><button type="button" onMouseDown={(event) => event.preventDefault()} onClick={highlightSelection} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-2 text-xs font-semibold text-amber-900"><Highlighter size={14} />Highlight</button><button type="button" onClick={() => { if (editorRef.current) editorRef.current.innerHTML = ''; setBoard((current) => ({ ...current, noteHtml: '' })); }} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-500"><Trash2 size={14} />Clear</button><button type="button" disabled={!documentId || documentId === 'general'} onClick={() => void importContent(editorRef.current?.innerText || '', 'Whiteboard text notes')} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40"><Plus size={14} />Add to canvas</button></div>
        <div ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-label="Whiteboard text notes" aria-multiline="true" onFocus={() => { textBeforeRef.current = boardRef.current; }} onInput={updateText} onBlur={() => { rememberBeforeDirectEdit(textBeforeRef.current); textBeforeRef.current = null; }} onPaste={handlePaste} className={`whiteboard-note-editor rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-7 text-slate-800 shadow-inner outline-none focus:border-emerald-300 focus:ring-2 focus:ring-emerald-100 ${compact ? 'min-h-[260px]' : 'min-h-[58vh]'}`} data-placeholder="Type notes and select text to highlight…" />
      </>}
    </section>
  );
};

export default WhiteboardEditor;
