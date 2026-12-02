import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Download, ExternalLink, FileText, Highlighter, LoaderCircle, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import documentService from '../../services/documentService';
import notesService from '../../services/notesService';

const colorStyles = {
  yellow: 'border-amber-300 bg-amber-100/70', blue: 'border-sky-300 bg-sky-100/70',
  green: 'border-emerald-300 bg-emerald-100/70', pink: 'border-pink-300 bg-pink-100/70', purple: 'border-violet-300 bg-violet-100/70',
};

const highlightPageText = (text, highlights) => {
  const matches = highlights.map((note) => {
    const needle = note.selectedText?.trim();
    const start = needle ? text.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase()) : -1;
    return start < 0 ? null : { start, end: start + needle.length, note };
  }).filter(Boolean).sort((a, b) => a.start - b.start);
  const segments = []; let cursor = 0;
  matches.forEach((match) => {
    if (match.start < cursor) return;
    if (match.start > cursor) segments.push(text.slice(cursor, match.start));
    segments.push(<mark key={`${match.note._id}-${match.start}`} className={`rounded px-0.5 ${match.note.color === 'blue' ? 'bg-sky-200' : match.note.color === 'green' ? 'bg-emerald-200' : match.note.color === 'pink' ? 'bg-pink-200' : match.note.color === 'purple' ? 'bg-violet-200' : 'bg-amber-200'}`}>{text.slice(match.start, match.end)}</mark>);
    cursor = match.end;
  });
  if (cursor < text.length) segments.push(text.slice(cursor));
  return segments;
};

const DocumentNotesPanel = ({ documentId, documentTitle, pdfUrl, pdfLoading, pdfError, onRetryPdf, numPages = 0, pageNumber, onPageChange }) => {
  const [view, setView] = useState('pdf');
  const [pageData, setPageData] = useState(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [notes, setNotes] = useState([]);
  const [selectedText, setSelectedText] = useState('');
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [color, setColor] = useState('yellow');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editingContent, setEditingContent] = useState('');
  const textPageRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => notesService.getNotes({ documentId }))
      .then((items) => { if (active) setNotes(items); })
      .catch((error) => { if (active) toast.error(error?.error || error?.message || 'Could not load PDF notes.'); });
    return () => { active = false; };
  }, [documentId]);
  useEffect(() => {
    let active = true;
    if (view !== 'text') return undefined;
    Promise.resolve().then(() => {
      if (!active) return null;
      setPageLoading(true); setPageData(null);
      return documentService.getDocumentPage(documentId, pageNumber);
    }).then((data) => { if (active && data) setPageData(data); })
      .catch((error) => { if (active) toast.error(error?.error || error?.message || 'Could not load this PDF page as text.'); })
      .finally(() => { if (active) setPageLoading(false); });
    return () => { active = false; };
  }, [documentId, pageNumber, view]);

  const pageNotes = notes.filter((note) => note.pageNumber === pageNumber);
  const highlights = pageNotes.filter((note) => note.type === 'highlight' && note.selectedText);
  const visibleNotes = useMemo(() => notes.filter((note) => {
    if (!search.trim()) return true;
    const query = search.toLocaleLowerCase();
    return [note.title, note.content, note.selectedText, note.type].some((value) => String(value || '').toLocaleLowerCase().includes(query));
  }), [notes, search]);

  const captureSelection = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    if (textPageRef.current?.contains(selection.getRangeAt(0).commonAncestorContainer)) setSelectedText(selection.toString().trim().slice(0, 5000));
  };

  const saveItem = async (type) => {
    if (type === 'highlight' && !selectedText) { toast('Select a passage in text view before saving a highlight.'); return; }
    if (type === 'note' && !content.trim()) { toast('Write a note before saving.'); return; }
    setSaving(true);
    try {
      const note = await notesService.createNote({ documentId, pageNumber, type, title: title.trim() || (type === 'highlight' ? 'Highlighted passage' : type === 'bookmark' ? `Page ${pageNumber}` : ''), content: type === 'note' ? content.trim() : '', selectedText: type === 'highlight' ? selectedText : '', color });
      setNotes((current) => type === 'bookmark' ? [note, ...current.filter((item) => !(item.type === 'bookmark' && item.pageNumber === pageNumber))] : [note, ...current]);
      setTitle(''); setContent(''); setSelectedText(''); toast.success(type === 'bookmark' ? 'Page bookmarked.' : type === 'highlight' ? 'Passage saved.' : 'Page note saved.');
    } catch (error) { toast.error(error?.error || error?.message || 'Could not save this item.'); }
    finally { setSaving(false); }
  };

  const deleteItem = async (note) => {
    try { await notesService.deleteNote(note._id); setNotes((current) => current.filter((item) => item._id !== note._id)); toast.success('Saved item deleted.'); }
    catch (error) { toast.error(error?.error || error?.message || 'Could not delete this item.'); }
  };
  const saveEdit = async (note) => {
    try { const updated = await notesService.updateNote(note._id, { content: editingContent }); setNotes((current) => current.map((item) => item._id === updated._id ? updated : item)); setEditingId(''); toast.success('Note updated.'); }
    catch (error) { toast.error(error?.error || error?.message || 'Could not update this note.'); }
  };
  const currentBookmark = pageNotes.find((note) => note.type === 'bookmark');
  const maxPage = pageData?.numPages || numPages || 0;

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="pdf-study-title">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">Study tools</p><h2 id="pdf-study-title" className="mt-0.5 text-base font-bold text-slate-900">Read, mark, and remember</h2></div><div className="inline-flex rounded-lg bg-slate-100 p-1"><button type="button" onClick={() => setView('pdf')} aria-pressed={view === 'pdf'} className={`rounded-md px-3 py-1.5 text-xs font-bold ${view === 'pdf' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}>PDF view</button><button type="button" onClick={() => setView('text')} aria-pressed={view === 'text'} className={`rounded-md px-3 py-1.5 text-xs font-bold ${view === 'text' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}>Selectable text</button></div></div>
      <div className="grid xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.65fr)]">
        <div className="min-w-0 border-b border-slate-100 xl:border-b-0 xl:border-r">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3"><div className="flex items-center gap-2"><FileText size={15} className="text-slate-400" /><span className="max-w-64 truncate text-xs font-semibold text-slate-600">{documentTitle}</span></div><div className="flex items-center gap-2"><button type="button" onClick={() => onPageChange(Math.max(1, pageNumber - 1))} disabled={pageNumber <= 1} className="rounded border px-2 py-1 text-xs disabled:opacity-40">Previous</button><label className="text-xs text-slate-500">Page <input type="number" min="1" max={maxPage || undefined} value={pageNumber} onChange={(event) => { const page = Math.max(1, Math.min(maxPage || Number.MAX_SAFE_INTEGER, Number(event.target.value) || 1)); onPageChange(page); }} className="w-14 rounded border px-1 py-1 text-center text-xs text-slate-700" /></label><span className="text-xs text-slate-400">{maxPage ? `of ${maxPage}` : ''}</span><button type="button" onClick={() => onPageChange(pageNumber + 1)} disabled={maxPage > 0 && pageNumber >= maxPage} className="rounded border px-2 py-1 text-xs disabled:opacity-40">Next</button></div></div>
          {view === 'pdf' && pdfUrl && <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2"><a href={pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><ExternalLink size={13} />Open PDF</a><a href={pdfUrl} download={`${documentTitle || 'document'}.pdf`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Download size={13} />Download</a><span className="text-[11px] text-slate-400">If the preview is blank, open or download the file.</span></div>}
          {view === 'pdf' ? pdfLoading ? <div className="grid min-h-[520px] place-items-center gap-2 text-sm text-slate-400"><LoaderCircle className="animate-spin" />Loading PDF…</div> : pdfUrl ? <iframe key={`${pdfUrl}-${pageNumber}`} src={`${pdfUrl}#page=${pageNumber}`} title={`${documentTitle} PDF`} className="h-[min(72vh,780px)] min-h-[480px] w-full bg-slate-100" /> : <div className="grid min-h-[480px] place-items-center px-6 text-center"><div className="max-w-md"><p className="text-sm font-semibold text-slate-700">{pdfError ? 'This PDF could not be loaded.' : 'PDF unavailable.'}</p><p className="mt-2 text-xs leading-5 text-slate-500">{pdfError || 'The document file is not available right now. Try loading it again.'}</p><button type="button" onClick={onRetryPdf} disabled={pdfLoading || !onRetryPdf} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><RefreshCw size={13} />Try again</button></div></div> : pageLoading ? <div className="grid min-h-[480px] place-items-center text-sm text-slate-400"><LoaderCircle className="animate-spin" />Loading selectable text…</div> : <div ref={textPageRef} onMouseUp={captureSelection} onTouchEnd={captureSelection} className="min-h-[480px] max-h-[72vh] overflow-y-auto bg-[#fffefb] px-6 py-7 sm:px-10"><p className="mb-4 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">Extracted text · Page {pageNumber}</p><p className="whitespace-pre-wrap text-sm leading-8 text-slate-800">{highlightPageText(pageData?.text || '', highlights)}</p>{!pageData?.text && <p className="text-sm text-slate-400">No selectable text was extracted for this page.</p>}</div>}
        </div>

        <aside className="min-w-0 p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-slate-800">This page</h3><p className="text-[11px] text-slate-400">Notes and highlights stay with page {pageNumber}</p></div><button type="button" onClick={() => currentBookmark ? void deleteItem(currentBookmark) : void saveItem('bookmark')} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold ${currentBookmark ? 'bg-amber-100 text-amber-800' : 'border border-slate-200 text-slate-600'}`}><Bookmark size={14} fill={currentBookmark ? 'currentColor' : 'none'} />{currentBookmark ? 'Bookmarked' : 'Bookmark page'}</button></div>
          {view === 'text' && <div className="mb-4 rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-slate-700">Selected passage</p><label className="flex items-center gap-1 text-[10px] text-slate-500">Color<select value={color} onChange={(event) => setColor(event.target.value)} className="rounded border px-1.5 py-1 text-xs">{Object.keys(colorStyles).map((key) => <option key={key} value={key}>{key}</option>)}</select></label></div><p className="mt-2 max-h-24 overflow-y-auto text-xs leading-5 text-slate-600">{selectedText || 'Select text in the page to save it as a highlight.'}</p><button type="button" disabled={!selectedText || saving} onClick={() => void saveItem('highlight')} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 disabled:opacity-40"><Highlighter size={13} />Save highlight</button></div>}
          <div className="space-y-2"><label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">Page note title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} placeholder="e.g. Key definition" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-normal normal-case tracking-normal outline-none focus:border-emerald-400" /></label><label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">Your note<textarea value={content} onChange={(event) => setContent(event.target.value)} maxLength={10000} rows={3} placeholder="Write what you want to remember…" className="mt-1 w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-xs font-normal normal-case tracking-normal outline-none focus:border-emerald-400" /></label><button type="button" disabled={saving || !content.trim()} onClick={() => void saveItem('note')} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><Save size={13} />Save page note</button></div>
          <div className="mt-5 border-t border-slate-100 pt-4"><div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-bold text-slate-700">Saved for this PDF</h3><span className="text-[10px] text-slate-400">{notes.length} items</span></div><label className="relative mb-3 block"><Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this document" className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-2 text-xs outline-none focus:border-emerald-400" /></label><div className="max-h-72 space-y-2 overflow-y-auto">{visibleNotes.map((note) => <article key={note._id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-start justify-between gap-2"><button type="button" onClick={() => { if (note.pageNumber) { onPageChange(note.pageNumber); setView(note.type === 'highlight' ? 'text' : 'pdf'); } }} className="min-w-0 text-left"><p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">{note.type}{note.pageNumber ? ` · page ${note.pageNumber}` : ' · full document'}</p><p className="mt-1 truncate text-xs font-bold text-slate-700">{note.title || documentTitle}</p></button><button type="button" aria-label="Delete saved item" onClick={() => void deleteItem(note)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13} /></button></div>{note.selectedText && <p className={`mt-2 line-clamp-3 rounded-lg border-l-2 p-2 text-[11px] italic leading-4 text-slate-600 ${colorStyles[note.color] || colorStyles.yellow}`}>{note.selectedText}</p>}{editingId === note._id ? <><textarea value={editingContent} onChange={(event) => setEditingContent(event.target.value)} rows={3} className="mt-2 w-full rounded border p-2 text-xs" /><div className="mt-2 flex gap-2"><button type="button" onClick={() => void saveEdit(note)} className="text-xs font-bold text-emerald-700">Save</button><button type="button" onClick={() => setEditingId('')} className="text-xs text-slate-400">Cancel</button></div></> : note.content ? <div className="mt-2 flex items-start justify-between gap-2"><p className="line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-slate-600">{note.content}</p><button type="button" onClick={() => { setEditingId(note._id); setEditingContent(note.content); }} className="shrink-0 text-[10px] font-semibold text-indigo-600">Edit</button></div> : null}</article>)}{!visibleNotes.length && <p className="py-4 text-center text-xs text-slate-400">No saved items for this search.</p>}</div></div>
          {maxPage && <span className="sr-only">Page {pageNumber} of {maxPage}</span>}
        </aside>
      </div>
    </section>
  );
};

export default DocumentNotesPanel;
