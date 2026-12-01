import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  Flame,
  Layers3,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react';
import toast from 'react-hot-toast';

import Spinner from '../../components/common/Spinner';
import useAuth from '../../context/useAuth';
import progressService from '../../services/progressService';

const FOCUS_SESSION_KEY = 'ai-learning-focus-session-v1';
const FOCUS_LOG_KEY = 'ai-learning-focus-log-v1';
const DAILY_FOCUS_GOAL = 60;
const SESSION_LENGTHS = [15, 25, 45];

const getDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const emptyFocusLog = () => ({ date: getDateKey(), minutes: 0, sessions: [] });

const readFocusLog = (storageKey = FOCUS_LOG_KEY) => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
    return saved?.date === getDateKey() && Number.isFinite(saved.minutes)
      ? { date: saved.date, minutes: saved.minutes, sessions: Array.isArray(saved.sessions) ? saved.sessions : [] }
      : emptyFocusLog();
  } catch {
    return emptyFocusLog();
  }
};

const readFocusSession = (storageKey = FOCUS_SESSION_KEY) => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
    const selectedMinutes = SESSION_LENGTHS.includes(saved?.selectedMinutes) ? saved.selectedMinutes : 25;
    const status = ['idle', 'running', 'paused', 'complete'].includes(saved?.status) ? saved.status : 'idle';
    const remainingSeconds = status === 'running' && Number.isFinite(saved?.endsAt)
      ? Math.max(0, Math.ceil((saved.endsAt - Date.now()) / 1000))
      : Number.isFinite(saved?.remainingSeconds) ? Math.max(0, saved.remainingSeconds) : selectedMinutes * 60;
    return { selectedMinutes, remainingSeconds, status, endsAt: status === 'running' && Number.isFinite(saved?.endsAt) ? saved.endsAt : null };
  } catch {
    return { selectedMinutes: 25, remainingSeconds: 25 * 60, status: 'idle', endsAt: null };
  }
};

const formatDuration = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

const ActivityIcon = ({ type, size = 18 }) => {
  const Icon = type === 'document' ? FileText : type === 'flashcards' ? BookOpen : BrainCircuit;
  return <Icon size={size} strokeWidth={2} />;
};

const FocusTimer = () => {
  const { user } = useAuth();
  const accountKey = encodeURIComponent(String(user?._id || user?.id || user?.email || 'local-user'));
  const sessionStorageKey = `${FOCUS_SESSION_KEY}:${accountKey}`;
  const logStorageKey = `${FOCUS_LOG_KEY}:${accountKey}`;
  const [focusSession, setFocusSession] = useState(() => readFocusSession(sessionStorageKey));
  const [focusLog, setFocusLog] = useState(() => readFocusLog(logStorageKey));
  const completedSessionRef = useRef(null);

  const finishSession = useCallback((endsAt, minutes) => {
    const completionId = `${endsAt}-${minutes}`;
    if (completedSessionRef.current === completionId) return;
    completedSessionRef.current = completionId;

    setFocusLog((current) => {
      const todayLog = current.date === getDateKey() ? current : emptyFocusLog();
      if (todayLog.sessions.some((session) => session.id === completionId)) return todayLog;
      return {
        ...todayLog,
        minutes: todayLog.minutes + minutes,
        sessions: [{ id: completionId, minutes, completedAt: new Date().toISOString() }, ...todayLog.sessions].slice(0, 12),
      };
    });
    setFocusSession((current) => current.endsAt === endsAt
      ? { ...current, remainingSeconds: 0, status: 'complete', endsAt: null }
      : current);
    toast.success(`${minutes}-minute focus session complete. Nice work.`);
  }, []);

  useEffect(() => {
    if (focusSession.status !== 'running' || !focusSession.endsAt) return undefined;
    const updateTimer = () => {
      const remainingSeconds = Math.max(0, Math.ceil((focusSession.endsAt - Date.now()) / 1000));
      if (remainingSeconds === 0) {
        finishSession(focusSession.endsAt, focusSession.selectedMinutes);
        return;
      }
      setFocusSession((current) => current.status === 'running' && current.endsAt === focusSession.endsAt
        ? { ...current, remainingSeconds }
        : current);
    };
    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [focusSession.status, focusSession.endsAt, focusSession.selectedMinutes, finishSession]);

  useEffect(() => {
    try { window.localStorage.setItem(sessionStorageKey, JSON.stringify(focusSession)); } catch { /* Keep the timer usable if storage is unavailable. */ }
  }, [focusSession, sessionStorageKey]);

  useEffect(() => {
    try { window.localStorage.setItem(logStorageKey, JSON.stringify(focusLog)); } catch { /* Focus totals are a convenience, not a blocker. */ }
  }, [focusLog, logStorageKey]);

  const chooseLength = (minutes) => {
    setFocusSession({ selectedMinutes: minutes, remainingSeconds: minutes * 60, status: 'idle', endsAt: null });
  };

  const toggleTimer = () => {
    if (focusSession.status === 'running') {
      const remainingSeconds = Math.max(0, Math.ceil((focusSession.endsAt - Date.now()) / 1000));
      if (!remainingSeconds) {
        finishSession(focusSession.endsAt, focusSession.selectedMinutes);
        return;
      }
      setFocusSession((current) => ({ ...current, remainingSeconds, status: 'paused', endsAt: null }));
      return;
    }
    const remainingSeconds = focusSession.status === 'paused' ? focusSession.remainingSeconds : focusSession.selectedMinutes * 60;
    setFocusSession({
      ...focusSession,
      remainingSeconds,
      status: 'running',
      endsAt: Date.now() + remainingSeconds * 1000,
    });
  };

  const resetTimer = () => setFocusSession((current) => ({
    ...current,
    remainingSeconds: current.selectedMinutes * 60,
    status: 'idle',
    endsAt: null,
  }));

  const goalProgress = Math.min(100, Math.round((focusLog.minutes / DAILY_FOCUS_GOAL) * 100));
  const isRunning = focusSession.status === 'running';
  const isComplete = focusSession.status === 'complete';

  return (
    <section className="overflow-hidden rounded-[26px] bg-[#132b3f] text-white shadow-[0_22px_60px_rgba(18,43,63,0.16)]" aria-labelledby="focus-title">
      <div className="relative isolate overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-24 -z-10 h-64 w-64 rounded-full border border-white/10 shadow-[0_0_0_28px_rgba(255,255,255,0.025),0_0_0_65px_rgba(255,255,255,0.02)]" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-teal-200"><Timer size={14} /> Focus room</p>
            <h2 id="focus-title" className="mt-2 text-xl font-bold tracking-tight">One thing at a time.</h2>
            <p className="mt-1 max-w-xs text-sm leading-5 text-slate-300">Put a small block of focused time toward your next goal.</p>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/10 text-teal-100"><Target size={19} /></span>
        </div>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.06] p-4 sm:p-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-slate-400">{isComplete ? 'Session complete' : isRunning ? 'In progress' : focusSession.status === 'paused' ? 'Paused' : 'Choose a block'}</p>
              <p className="mt-1 font-mono text-5xl font-semibold tracking-[-0.08em] tabular-nums sm:text-[3.4rem]" role="timer" aria-live="off">{formatDuration(focusSession.remainingSeconds)}</p>
            </div>
            {isComplete ? <CheckCircle2 className="mb-1 h-9 w-9 text-teal-300" /> : <span className="mb-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-teal-100">{focusSession.selectedMinutes} min</span>}
          </div>

          <div className="mt-4 flex items-center gap-2" aria-label="Choose focus duration">
            {SESSION_LENGTHS.map((minutes) => (
              <button key={minutes} type="button" disabled={isRunning} aria-pressed={focusSession.selectedMinutes === minutes} onClick={() => chooseLength(minutes)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${focusSession.selectedMinutes === minutes ? 'bg-teal-300 text-[#10283c]' : 'bg-white/10 text-slate-300 hover:bg-white/15'} disabled:cursor-not-allowed disabled:opacity-50`}>{minutes} min</button>
            ))}
            <button type="button" onClick={resetTimer} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-white/10 hover:text-white"><RotateCcw size={13} /> Reset</button>
          </div>

          <div className="mt-4 flex gap-2">
            <button type="button" onClick={toggleTimer} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-300 px-4 py-3 text-sm font-bold text-[#10283c] transition hover:bg-teal-200">
              {isRunning ? <><Pause size={16} fill="currentColor" /> Pause session</> : <><Play size={16} fill="currentColor" /> {focusSession.status === 'paused' ? 'Resume session' : isComplete ? 'Start another' : 'Start focus session'}</>}
            </button>
          </div>
          <p className="mt-3 text-center text-[11px] text-slate-400">Timer keeps running if you switch pages.</p>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">Focused today</span>
            <span className="font-bold text-white">{focusLog.minutes} <span className="font-medium text-slate-400">/ {DAILY_FOCUS_GOAL} min</span></span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Daily focus goal" aria-valuenow={goalProgress} aria-valuemin="0" aria-valuemax="100">
            <div className="h-full rounded-full bg-gradient-to-r from-teal-300 to-cyan-300 transition-all duration-500" style={{ width: `${goalProgress}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Saved on this device · {Math.max(0, DAILY_FOCUS_GOAL - focusLog.minutes)} min to your daily goal</p>
        </div>
      </div>
    </section>
  );
};

const DashboardPage = () => {
  const { user } = useAuth();
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await progressService.getDashboardData();
      setDashboardData(response.data);
    } catch (error) {
      const message = error?.message || error?.error || 'Could not load your study desk.';
      setLoadError(message);
      toast.error(message);
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void fetchDashboardData(), 0);
    return () => window.clearTimeout(timer);
  }, [fetchDashboardData]);

  if (loading && !dashboardData) return <div className="library-loading"><Spinner /></div>;

  if (!dashboardData?.overview) {
    return (
      <main className="mx-auto grid min-h-[65vh] max-w-3xl place-items-center px-4">
        <section className="w-full rounded-[28px] border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600"><TrendingUp size={25} /></div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">Your study desk is taking a break.</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">{loadError || 'We could not load your learning data right now.'} Your notes and learning materials are still safe.</p>
          <button type="button" onClick={() => void fetchDashboardData()} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"><RotateCcw size={16} /> Try again</button>
        </section>
      </main>
    );
  }

  const { overview, recommendations = [], recentActivity = [], studyPlan } = dashboardData;
  const userName = user?.username?.trim().split(/\s+/)[0] || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const todayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const nextReview = recommendations[0];
  const reviewTopicHref = (() => {
    if (!nextReview) return '/mastery';
    const params = new URLSearchParams();
    if (nextReview.topicId) params.set('topicId', nextReview.topicId);
    else if (nextReview.documentId) params.set('documentId', nextReview.documentId);
    const query = params.toString();
    return query ? `/mastery?${query}` : '/mastery';
  })();
  const lastActivity = recentActivity[0];
  const overallProgress = Math.max(0, Math.min(100, overview.overallProgress ?? 0));
  const statItems = [
    { label: 'Cards reviewed', value: overview.reviewedFlashcards ?? 0, detail: `of ${overview.totalFlashcards ?? 0} in your library`, icon: BookOpen, tone: 'mint' },
    { label: 'Quiz average', value: `${overview.averageScore ?? 0}%`, detail: `${overview.completedQuizzes ?? 0} completed`, icon: BrainCircuit, tone: 'lilac' },
    { label: 'Study streak', value: `${overview.studyStreak ?? 0} days`, detail: 'Keep the habit alive', icon: Flame, tone: 'peach' },
  ];
  const toneClasses = {
    mint: 'bg-[#e7f6f2] text-[#14866f]',
    lilac: 'bg-[#f0ecfb] text-[#7659b7]',
    peach: 'bg-[#fff1e7] text-[#bf7043]',
  };

  return (
    <main className="mx-auto max-w-[1440px] space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.17em] text-[#138673]"><Sparkles size={14} /> Your study desk <span className="font-medium tracking-normal text-slate-400">· {todayLabel}</span></p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.05em] text-[#142c3d] sm:text-[2.6rem]">{greeting}, {userName}.</h1>
          <p className="mt-1 text-sm text-slate-500 sm:text-base">Let’s turn your next study block into real progress.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/whiteboard" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-teal-300 hover:text-teal-800"><PenLine size={16} /> Quick note</Link>
          <Link to="/documents" className="inline-flex items-center gap-2 rounded-xl bg-[#138673] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0f725f]"><Layers3 size={16} /> Open library <ArrowUpRight size={15} /></Link>
        </div>
      </header>

      <section className="relative isolate overflow-hidden rounded-[28px] bg-[#dff3ed] p-5 sm:p-7 lg:p-8" aria-label="Learning overview">
        <div className="pointer-events-none absolute -right-12 -top-24 -z-10 h-72 w-72 rounded-full border border-[#8bcdbd]/40 shadow-[0_0_0_30px_rgba(80,171,149,0.06),0_0_0_75px_rgba(80,171,149,0.04)]" />
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-[#9fd4c6] bg-white/60 px-3 py-1.5 text-xs font-bold text-[#176e5c]"><TrendingUp size={14} /> Your learning momentum</p>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#47716c]">You’ve reviewed <strong className="text-[#164f48]">{overview.reviewedFlashcards ?? 0}</strong> flashcards and completed <strong className="text-[#164f48]">{overview.completedQuizzes ?? 0}</strong> quizzes. Pick one useful next step and start there.</p>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm backdrop-blur-sm sm:p-5">
            <div className="relative grid h-[88px] w-[88px] shrink-0 place-items-center">
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle cx="50" cy="50" r="42" fill="none" stroke="#c5e5dc" strokeWidth="8" />
                <circle cx="50" cy="50" r="42" fill="none" stroke="#138673" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(overallProgress / 100) * 264} 264`} />
              </svg>
              <span className="text-xl font-bold tracking-tight text-[#174c45]">{overallProgress}%</span>
            </div>
            <div><p className="text-sm font-bold text-[#1d4540]">Overall progress</p><p className="mt-1 max-w-[145px] text-xs leading-5 text-[#64827d]">Quiz and flashcard completion across your library</p></div>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,0.75fr)]">
        <div className="min-w-0 space-y-6">
          <section className="grid gap-3 sm:grid-cols-3" aria-label="Learning stats">
            {statItems.map((item) => (
              <article key={item.label} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_5px_20px_rgba(30,58,78,0.035)] sm:p-5">
                <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-500">{item.label}</span><span className={`grid h-9 w-9 place-items-center rounded-xl ${toneClasses[item.tone]}`}><item.icon size={17} /></span></div>
                <p className="mt-4 text-2xl font-bold tracking-tight text-[#1c3446]">{item.value}</p>
                <p className="mt-1 text-xs text-slate-400">{item.detail}</p>
              </article>
            ))}
          </section>

          <section className="overflow-hidden rounded-[24px] border border-[#efe4c9] bg-[#fffaf0] shadow-[0_8px_26px_rgba(115,88,38,0.045)]" aria-labelledby="next-step-title">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f1e8d6] px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#f5e9c7] text-[#9a7130]"><Target size={16} /></span><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9a7130]">Best next move</p><h2 id="next-step-title" className="mt-0.5 text-base font-bold text-[#3d3526]">A little targeted practice</h2></div></div>
              <span className="rounded-full border border-[#eadbb8] bg-white/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#967642]">Based on your results</span>
            </div>
            <p className="border-b border-[#f1e8d6] px-5 py-3 text-xs leading-5 text-[#776c58] sm:px-6">The system analyzes quiz results and learning progress to recommend topics, resources, or practice activities that students may need to review.</p>
            {nextReview ? (
              <article className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="text-xs font-semibold text-[#927d57]">{nextReview.subject || 'Your library'}{nextReview.documentTitle ? ` · ${nextReview.documentTitle}` : ''}</p><h3 className="mt-1 text-xl font-bold tracking-tight text-[#3b3428]">{nextReview.topic}</h3></div>
                  <div className="rounded-xl bg-white px-3 py-2 text-center shadow-sm"><p className="text-lg font-bold leading-none text-[#be6047]">{nextReview.averageScore}%</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">recent avg.</p></div>
                </div>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#776c58]">{nextReview.message || 'Revisit this topic, then try a few practice questions while it is fresh.'}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link to={reviewTopicHref} className="inline-flex items-center gap-2 rounded-xl bg-[#b86d38] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#a65e2d]">Review topic <ArrowRight size={15} /></Link>
                  {nextReview.flashcardSetCount > 0 && <Link to={nextReview.documentId ? `/documents/${nextReview.documentId}/flashcards` : '/flashcards'} className="inline-flex items-center gap-2 rounded-xl border border-[#e9ddc4] bg-white px-4 py-2.5 text-sm font-semibold text-[#62543a] transition hover:border-[#c8ae7d]">Practice flashcards <BookOpen size={15} /></Link>}
                </div>
              </article>
            ) : (
              <div className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-[#b58b43] shadow-sm"><CheckCircle2 size={22} /></span>
                <div className="flex-1"><h3 className="font-bold text-[#3b3428]">You’re clear for now.</h3><p className="mt-1 text-sm leading-5 text-[#776c58]">{overview.completedQuizzes ? 'No topic needs extra review right now. Keep a light practice habit to retain what you know.' : 'Complete a quiz and we’ll use the results to point you toward topics worth revisiting.'}</p></div>
                <Link to="/documents" className="shrink-0 text-sm font-bold text-[#a45d2d] hover:text-[#83451f]">{overview.totalDocuments ? 'Pick a document' : 'Add study material'} <ArrowRight size={14} className="inline" /></Link>
              </div>
            )}
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(250px,0.92fr)]">
            <article className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_5px_20px_rgba(30,58,78,0.035)] sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Pick up where you left off</p><h2 className="mt-1 text-lg font-bold tracking-tight text-[#1c3446]">Continue learning</h2></div><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#eef5f7] text-[#4e7787]"><ArrowUpRight size={17} /></span></div>
              {lastActivity ? (
                <div className="mt-5 rounded-2xl bg-[#f5f8fa] p-4">
                  <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-[#138673] shadow-sm"><ActivityIcon type={lastActivity.type} /></span><div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{lastActivity.label || 'Recent activity'}</p><h3 className="mt-1 truncate text-sm font-bold text-[#23394a]">{lastActivity.description}</h3><p className="mt-1 text-xs text-slate-400">{lastActivity.timestamp ? new Date(lastActivity.timestamp).toLocaleString() : 'Recently'}</p></div></div>
                  <Link to={lastActivity.link || '/documents'} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#138673] hover:text-[#0d6758]">Continue <ArrowRight size={15} /></Link>
                </div>
              ) : (
                <div className="mt-5 rounded-2xl border border-dashed border-slate-200 p-4"><p className="text-sm font-semibold text-slate-700">Your learning history starts here.</p><p className="mt-1 text-xs leading-5 text-slate-500">Open a document or practice a card set. Your recent work will appear here.</p><Link to="/documents" className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#138673]">Open library <ArrowRight size={14} /></Link></div>
              )}
            </article>

            <article className="relative overflow-hidden rounded-[24px] border border-[#dfe9f3] bg-[#eff5fb] p-5 sm:p-6">
              <div className="pointer-events-none absolute -bottom-10 -right-8 h-36 w-36 rounded-full border border-[#c9d8ea] shadow-[0_0_0_20px_rgba(117,148,183,0.05)]" />
              <div className="relative"><span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-[#5c7d9c] shadow-sm"><CalendarDays size={17} /></span>
                <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#718aa2]">Your plan</p>
                <h2 className="mt-1 text-lg font-bold tracking-tight text-[#1d3c56]">{studyPlan?.subjectName || 'Build a study rhythm'}</h2>
                <p className="mt-2 line-clamp-2 text-sm leading-5 text-[#688097]">{studyPlan?.goal || 'Set a goal and daily time budget. Your study plan will break it into manageable sessions.'}</p>
                <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-[#56748e]"><Clock3 size={14} />{studyPlan ? `${studyPlan.availableMinutesPerDay} min a day · ${studyPlan.dayCount} ${studyPlan.dayCount === 1 ? 'day' : 'days'}` : 'Make the time that works for you'}</div>
                <Link to="/study-plan" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#d3e1ee] bg-white px-3.5 py-2.5 text-sm font-bold text-[#365975] transition hover:border-[#a9c7dd]">{studyPlan ? 'View study plan' : 'Create study plan'} <ArrowRight size={15} /></Link>
              </div>
            </article>
          </section>

          <section className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white shadow-[0_5px_20px_rgba(30,58,78,0.035)]" aria-labelledby="activity-title">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Your learning trail</p><h2 id="activity-title" className="mt-1 text-lg font-bold text-[#1c3446]">Recent activity</h2></div><span className="text-xs font-medium text-slate-400">Last {Math.min(recentActivity.length, 10)} items</span></div>
            {recentActivity.length ? (
              <div className="divide-y divide-slate-100">
                {recentActivity.slice(0, 5).map((activity) => (
                  <div key={activity.id} className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#f2f7f7] text-[#138673]"><ActivityIcon type={activity.type} size={16} /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-700">{activity.description}</p><p className="mt-0.5 text-xs text-slate-400">{activity.label || 'Study activity'} · {activity.timestamp ? new Date(activity.timestamp).toLocaleString() : 'Time unavailable'}</p></div>
                    {activity.link && <Link to={activity.link} aria-label={`Continue ${activity.description}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-[#138673]"><ArrowUpRight size={16} /></Link>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-8 text-center sm:px-6"><p className="font-semibold text-slate-700">No activity yet.</p><p className="mt-1 text-sm text-slate-500">Your study trail will build as you use your library and practice tools.</p></div>
            )}
          </section>
        </div>

        <aside className="space-y-5 xl:sticky xl:top-24">
          <FocusTimer key={user?._id || user?.id || user?.email || 'local-user'} />
          <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_5px_20px_rgba(30,58,78,0.035)] sm:p-6">
            <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Useful shortcuts</p><h2 className="mt-1 text-base font-bold text-[#1c3446]">Your study tools</h2></div><Sparkles size={17} className="text-[#138673]" /></div>
            <div className="mt-4 grid gap-2">
              <Link to="/flashcards" className="group flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:border-[#cde5dd] hover:bg-[#f5fbf9]"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e7f6f2] text-[#14866f]"><BookOpen size={16} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-slate-700">Review flashcards</strong><small className="text-xs text-slate-400">Practice what you’ve learned</small></span><ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#138673]" /></Link>
              <Link to="/whiteboard" className="group flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:border-[#dcd4f2] hover:bg-[#f8f6fc]"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#f0ecfb] text-[#7659b7]"><PenLine size={16} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-slate-700">Capture a thought</strong><small className="text-xs text-slate-400">Write or sketch a quick note</small></span><ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#7659b7]" /></Link>
            </div>
          </section>
          <p className="px-2 text-center text-[11px] leading-5 text-slate-400">Your focus timer is saved on this device. Learning progress syncs with your account.</p>
        </aside>
      </div>
    </main>
  );
};

export default DashboardPage;
