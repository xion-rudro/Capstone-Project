import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, BrainCircuit, CheckCircle2, CircleHelp, TrendingDown, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import Spinner from '../../components/common/Spinner';
import masteryService from '../../services/masteryService';

const statusCopy = {
  strong: ['Strong', 'bg-emerald-50 text-emerald-700'],
  improving: ['Improving', 'bg-sky-50 text-sky-700'],
  'needs-practice': ['Needs practice', 'bg-amber-50 text-amber-800'],
  weak: ['Weak', 'bg-rose-50 text-rose-700'],
  developing: ['Developing', 'bg-indigo-50 text-indigo-700'],
  'building-evidence': ['Building evidence', 'bg-slate-100 text-slate-600'],
};

const MasteryPage = () => {
  const [searchParams] = useSearchParams();
  const topicFilter = searchParams.get('topicId') || '';
  const documentFilter = searchParams.get('documentId') || '';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    masteryService.getTopicMastery().then(setData).catch((error) => toast.error(error?.error || error?.message || 'Could not load topic mastery.')).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="library-loading"><Spinner /></div>;

  const topics = data?.topics || [];
  const matchingTopics = topics.filter((topic) => (!topicFilter || topic.topicId === topicFilter)
    && (!documentFilter || topic.documentIds?.some((documentId) => String(documentId) === documentFilter)));
  const visibleTopics = matchingTopics;
  const hasFilter = Boolean(topicFilter || documentFilter);
  const recommendations = data?.recommendations || [];
  const recommendationByTopic = new Map(recommendations.map((item) => [item.topicId, item]));
  const summary = {
    strong: visibleTopics.filter((topic) => topic.status === 'strong').length,
    practice: visibleTopics.filter((topic) => ['weak', 'needs-practice'].includes(topic.status)).length,
    improving: visibleTopics.filter((topic) => topic.status === 'improving').length,
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">Measured from your practice</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Review recommendations</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">The system analyzes quiz results and learning progress to recommend topics, resources, or practice activities that students may need to review. Mastery combines repeated quiz attempts with flashcard recall.</p></div>{hasFilter && <Link to="/mastery" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">Show all topics <ArrowRight size={15} /></Link>}</header>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Topic overview">
        {[['Strong topics', summary.strong, CheckCircle2, 'bg-emerald-50 text-emerald-700'], ['Improving', summary.improving, TrendingUp, 'bg-sky-50 text-sky-700'], ['Need practice', summary.practice, TrendingDown, 'bg-amber-50 text-amber-700']].map(([label, value, Icon, tone]) => <article key={label} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}><Icon size={18} /></span><div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-0.5 text-xl font-bold text-slate-900">{value}</p></div></article>)}
      </section>

      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="mb-5 flex items-center gap-2"><BrainCircuit size={18} className="text-indigo-600" /><div><h2 className="font-bold text-slate-900">Recommended next steps</h2><p className="text-xs text-slate-500">Quiz accuracy and estimated mastery are shown separately.</p></div></div>
        {visibleTopics.length ? <div className="space-y-3">{visibleTopics.map((topic) => {
          const [label, badge] = statusCopy[topic.status] || statusCopy['building-evidence'];
          const suggestion = recommendationByTopic.get(topic.topicId);
          const TrendIcon = topic.trend?.direction === 'improving' ? TrendingUp : topic.trend?.direction === 'declining' ? TrendingDown : CircleHelp;
          return <article key={topic.topicId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold text-slate-400">{topic.subject}</p><h3 className="mt-1 text-base font-bold text-slate-800">{topic.topic}</h3></div><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${badge}`}>{label}</span></div>
            {topic.mastery !== null ? <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><div><div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-semibold text-slate-500">Estimated mastery</span><strong className="text-slate-800">{topic.mastery}%</strong></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full ${topic.mastery >= 80 ? 'bg-emerald-500' : topic.mastery < 40 ? 'bg-rose-500' : 'bg-indigo-500'}`} style={{ width: `${topic.mastery}%` }} /></div></div><div className="grid grid-cols-3 gap-3 text-right text-xs"><div><strong className="block text-slate-800">{topic.quizAccuracy ?? '—'}{topic.quizAccuracy === null ? '' : '%'}</strong><span className="text-slate-400">quiz accuracy</span></div><div><strong className="block text-slate-800">{topic.quizAttempts}</strong><span className="text-slate-400">attempts</span></div><div><strong className="flex items-center justify-end gap-1 text-slate-800"><TrendIcon size={13} />{topic.trend?.change === null ? '—' : `${topic.trend.change > 0 ? '+' : ''}${topic.trend.change}%`}</strong><span className="text-slate-400">trend</span></div></div></div> : <div className="mt-3 flex items-start gap-2 rounded-xl bg-white p-3 text-xs leading-5 text-slate-500"><CircleHelp size={15} className="mt-0.5 shrink-0 text-slate-400" />Not enough evidence yet. Complete at least two quizzes or five rated flashcard reviews to build a mastery estimate.</div>}
            {suggestion && <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-indigo-700">Suggested next step · {suggestion.activity}</p><p className="mt-1 text-sm leading-5 text-indigo-950">{suggestion.recommendation}</p></div>}
            <div className="mt-3 flex flex-wrap gap-3">{topic.documentIds?.[0] && <><Link to={`/documents/${topic.documentIds[0]}`} className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">Review material <BookOpen size={13} /></Link><Link to={`/documents/${topic.documentIds[0]}/flashcards`} className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">Practice flashcards <ArrowRight size={13} /></Link><Link to={`/documents/${topic.documentIds[0]}?tab=Quizzes`} className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">Practice quiz <ArrowRight size={13} /></Link></>}</div>
          </article>;
        })}</div> : <div className="rounded-xl border border-dashed border-slate-200 px-5 py-12 text-center"><p className="font-semibold text-slate-700">{hasFilter ? 'No matching topic was found for this recommendation.' : 'Organize a document into a subject and topic to begin tracking mastery.'}</p><p className="mt-2 text-sm text-slate-500">Complete quizzes and rate flashcard reviews to build recommendations based on your progress.</p><Link to={hasFilter ? '/mastery' : '/documents'} className="mt-3 inline-flex text-sm font-bold text-emerald-700">{hasFilter ? 'Show all topics' : 'Open library'} <ArrowRight size={14} /></Link></div>}
      </section>
    </main>
  );
};

export default MasteryPage;
