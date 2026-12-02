import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, FileText, Highlighter, Search, StickyNote, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import notesService from '../../services/notesService';
import subjectService from '../../services/subjectService';
import Spinner from '../../components/common/Spinner';

const NotesPage = () => {
  const [notes, setNotes] = useState([]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const selectedSubject = subjects.find((subject) => String(subject._id) === subjectId);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => subjectService.getSubjects()).then((result) => { if (active) setSubjects(result || []); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) setLoading(true); return notesService.getNotes({ q: search, subjectId: subjectId || undefined, topicId: topicId || undefined }); }).then((result) => { if (active) setNotes(result); }).catch((error) => { if (active) toast.error(error?.error || error?.message || 'Could not load notes.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, subjectId, topicId]);

  const removeNote = async (note) => {
    setDeletingId(note._id);
    try { await notesService.deleteNote(note._id); setNotes((current) => current.filter((item) => item._id !== note._id)); toast.success('Saved item deleted.'); }
    catch (error) { toast.error(error?.error || error?.message || 'Could not delete this item.'); }
    finally { setDeletingId(''); }
  };
  const typeInfo = { bookmark: [Bookmark, 'Bookmark'], highlight: [Highlighter, 'Highlight'], note: [StickyNote, 'Note'], summary: [FileText, 'Summary'], 'ai-explanation': [FileText, 'AI explanation'], chat: [FileText, 'Chat answer'] };

  return (
    <main className="mx-auto max-w-6xl space-y-6 pb-10">
      <header><p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Your saved learning</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Notes & bookmarks</h1><p className="mt-2 text-sm text-slate-500">Find passages, page notes, and useful AI explanations across your PDFs.</p></header>
      <form onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }} className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"><label className="sr-only" htmlFor="note-search">Search saved notes</label><Search size={18} className="my-auto ml-2 shrink-0 text-slate-400" /><input id="note-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes, passages, documents…" className="min-w-0 flex-1 border-0 bg-transparent px-2 py-2 text-sm outline-none" /><button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">Search</button></form>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-500">Subject<select value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicId(''); }} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700"><option value="">All subjects</option>{subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select></label><label className="text-xs font-semibold text-slate-500">Topic<select value={topicId} onChange={(event) => setTopicId(event.target.value)} disabled={!selectedSubject?.topics?.length} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 disabled:bg-slate-50"><option value="">All topics</option>{(selectedSubject?.topics || []).map((topic) => <option key={topic._id} value={topic._id}>{topic.name}</option>)}</select></label></div>
      {loading ? <div className="library-loading"><Spinner /></div> : notes.length ? <section className="grid gap-3 md:grid-cols-2">{notes.map((note) => {
        const [Icon, label] = typeInfo[note.type] || typeInfo.note;
        const documentId = note.documentId?._id || note.documentId;
        return <article key={note._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon size={18} /></span><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}{note.pageNumber ? ` · Page ${note.pageNumber}` : ' · Full document'}</p><h2 className="mt-1 truncate text-sm font-bold text-slate-800">{note.title || note.documentId?.title || 'Saved item'}</h2></div></div><button type="button" disabled={deletingId === note._id} onClick={() => void removeNote(note)} aria-label="Delete saved item" className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"><Trash2 size={15} /></button></div>
          {note.selectedText && <blockquote className={`mt-4 rounded-xl border-l-4 p-3 text-sm italic leading-5 text-slate-600 ${note.color === 'pink' ? 'border-pink-400 bg-pink-50' : note.color === 'blue' ? 'border-sky-400 bg-sky-50' : note.color === 'green' ? 'border-emerald-400 bg-emerald-50' : note.color === 'purple' ? 'border-violet-400 bg-violet-50' : 'border-amber-400 bg-amber-50'}`}>{note.selectedText}</blockquote>}
          {note.content && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{note.content}</p>}
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3"><span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-slate-400"><FileText size={13} />{note.documentId?.title || 'PDF'}</span><Link to={`/documents/${documentId}${note.pageNumber ? `?page=${note.pageNumber}&tab=Content` : '?tab=Content'}`} className="shrink-0 text-xs font-bold text-emerald-700 hover:text-emerald-800">{note.pageNumber ? 'Open page' : 'Open document'}</Link></div>
        </article>;
      })}</section> : <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><Bookmark className="mx-auto h-8 w-8 text-slate-300" /><h2 className="mt-3 font-bold text-slate-800">No saved items {search ? 'match this search' : 'yet'}.</h2><p className="mt-1 text-sm text-slate-500">Save a page bookmark, highlight, or note while studying a PDF.</p></section>}
    </main>
  );
};

export default NotesPage;
