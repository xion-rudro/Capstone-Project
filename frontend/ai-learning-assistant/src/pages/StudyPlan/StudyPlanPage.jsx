import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, Check, CheckCircle2, Clock3, FileText, Layers3, MoveRight, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Spinner from '../../components/common/Spinner';
import progressService from '../../services/progressService';
import subjectService from '../../services/subjectService';

const getId = (value) => String(value?._id ?? value ?? '');
const taskIcons = { document: FileText, flashcards: BookOpen, quiz: Check, library: Layers3 };
const MAX_EXAM_DATE = new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10);
const getLocalDateInput = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};
const daysUntil = (date) => date ? Math.max(0, Math.ceil((new Date(`${date}T00:00:00`) - new Date(new Date().toDateString())) / 86400000)) : null;

const StudyPlanPage = () => {
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [topicIds, setTopicIds] = useState([]);
  const [priorityTopicIds, setPriorityTopicIds] = useState([]);
  const [understandingLevels, setUnderstandingLevels] = useState({});
  const [availableMinutesPerDay, setAvailableMinutesPerDay] = useState(30);
  const [goal, setGoal] = useState('');
  const [examDate, setExamDate] = useState('');
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [editingTask, setEditingTask] = useState('');

  useEffect(() => {
    const loadPage = async () => {
      try {
        const [subjectData, savedPlan] = await Promise.all([subjectService.getSubjects(), progressService.getStudyPlan()]);
        setSubjects(subjectData);
        setPlan(savedPlan);
        if (savedPlan) {
          setSubjectId(getId(savedPlan.subjectId));
          setTopicIds(savedPlan.selectedTopics.map((topic) => getId(topic.topicId)));
          setPriorityTopicIds((savedPlan.priorityTopicIds || []).map(getId));
          setUnderstandingLevels(Object.fromEntries((savedPlan.understandingLevels || []).map((item) => [getId(item.topicId), String(item.level)])));
          setAvailableMinutesPerDay(savedPlan.availableMinutesPerDay);
          setGoal(savedPlan.goal);
          setExamDate(savedPlan.examDate ? new Date(savedPlan.examDate).toLocaleDateString('en-CA') : '');
        } else if (subjectData[0]) setSubjectId(getId(subjectData[0]));
      } catch (error) { toast.error(error?.message || error?.error || 'Could not load study plan details.'); }
      finally { setLoading(false); }
    };
    void loadPage();
  }, []);

  const selectedSubject = useMemo(() => subjects.find((subject) => getId(subject) === subjectId), [subjects, subjectId]);
  const toggleTopic = (id) => {
    setTopicIds((current) => current.includes(id) ? current.filter((topicId) => topicId !== id) : [...current, id]);
    setPriorityTopicIds((current) => current.filter((topicId) => topicId !== id));
  };
  const togglePriority = (id) => setPriorityTopicIds((current) => current.includes(id) ? current.filter((topicId) => topicId !== id) : [...current, id]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!subjectId || topicIds.length === 0) { toast.error('Choose a subject and at least one topic.'); return; }
    setSaving(true);
    try {
      const savedPlan = await progressService.createStudyPlan({
        subjectId, topicIds, priorityTopicIds, understandingLevels: topicIds.map((id) => ({ topicId: id, level: Number(understandingLevels[id] || 3) })),
        availableMinutesPerDay: Number(availableMinutesPerDay), goal, examDate: examDate || null,
      });
      setPlan(savedPlan);
      toast.success('Your adaptive study plan is ready.');
    } catch (error) { toast.error(error?.message || error?.error || 'Could not create your study plan.'); }
    finally { setSaving(false); }
  };

  const updatePlan = async (dayNumber, taskIndex, changes) => {
    const previousPlan = plan;
    setEditingTask(`${dayNumber}-${taskIndex}`);
    if (typeof changes.completed === 'boolean') {
      setPlan((current) => current && ({
        ...current,
        schedule: current.schedule.map((day) => day.dayNumber !== dayNumber ? day : ({
          ...day,
          tasks: day.tasks.map((task, index) => index !== taskIndex ? task : ({
            ...task,
            completed: changes.completed,
            completedAt: changes.completed ? new Date().toISOString() : null,
          })),
        })),
      }));
    }
    try {
      const updatedPlan = await progressService.updateStudyTask(dayNumber, taskIndex, changes);
      if (!updatedPlan) throw new Error('The server did not return the updated schedule.');
      setPlan(updatedPlan);
      toast.success(changes.completed ? 'Session marked complete.' : 'Schedule updated.');
    } catch (error) {
      setPlan(previousPlan);
      toast.error(error?.error || error?.message || 'Could not update the schedule.');
    }
    finally { setEditingTask(''); }
  };

  const deletePlan = async () => {
    if (!plan || !window.confirm('Delete this study plan and all of its schedule progress?')) return;
    setDeletingPlan(true);
    try {
      await progressService.deleteStudyPlan();
      setPlan(null);
      toast.success('Study plan deleted.');
    } catch (error) { toast.error(error?.error || error?.message || 'Could not delete the study plan.'); }
    finally { setDeletingPlan(false); }
  };

  const moveTask = async (dayNumber, taskIndex) => {
    setEditingTask(`${dayNumber}-${taskIndex}`);
    try { setPlan(await progressService.rescheduleStudyTask(dayNumber, taskIndex)); toast.success('Missed session moved to the next study day with room.'); }
    catch (error) { toast.error(error?.error || error?.message || 'Could not move this task.'); }
    finally { setEditingTask(''); }
  };

  if (loading) return <div className="library-loading"><Spinner /></div>;
  const completedTasks = plan?.schedule?.flatMap((day) => day.tasks).filter((task) => task.completed).length || 0;
  const totalTasks = plan?.schedule?.flatMap((day) => day.tasks).length || 0;
  const completion = totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const examDays = plan?.examDate ? daysUntil(new Date(plan.examDate).toLocaleDateString('en-CA')) : null;
  const todayKey = getLocalDateInput();

  return (
    <main className="mx-auto max-w-6xl space-y-7 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><div className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald-700"><Sparkles size={17} /> Adaptive learning</div><h1 className="text-3xl font-bold tracking-tight text-slate-900">Your study plan</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Set a real time budget and exam date. Your plan uses quiz results, card review pressure, and the topics you prioritize.</p></div>{plan && <span className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600"><CheckCircle2 size={15} className="mr-1 inline text-emerald-600" />{completion}% complete</span>}</header>

      <form onSubmit={handleSubmit} className="space-y-6 rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="grid gap-5 md:grid-cols-2">
          <div><label htmlFor="plan-subject" className="mb-2 block text-sm font-semibold text-slate-800">Subject</label><select id="plan-subject" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicIds([]); setPriorityTopicIds([]); }} required disabled={!subjects.length || saving} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100">{!subjects.length && <option value="">Create a subject in your library first</option>}{subjects.map((subject) => <option key={getId(subject)} value={getId(subject)}>{subject.name}</option>)}</select>{!subjects.length && <Link to="/documents" className="mt-2 inline-block text-sm font-semibold text-emerald-700">Create a subject in your library</Link>}</div>
          <div><label htmlFor="learning-goal" className="mb-2 block text-sm font-semibold text-slate-800">Learning goal</label><input id="learning-goal" type="text" maxLength="300" required value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="e.g. Prepare for my biology midterm" disabled={saving} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" /></div>
          <div><label htmlFor="study-time" className="mb-2 block text-sm font-semibold text-slate-800">Available study time each day</label><div className="relative"><Clock3 size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input id="study-time" type="number" min="10" max="300" step="5" required value={availableMinutesPerDay} onChange={(event) => setAvailableMinutesPerDay(event.target.value)} disabled={saving} className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-16 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">minutes</span></div></div>
          <div><label htmlFor="exam-date" className="mb-2 block text-sm font-semibold text-slate-800">Exam date <span className="font-normal text-slate-400">(optional)</span></label><input id="exam-date" type="date" min={getLocalDateInput()} max={MAX_EXAM_DATE} value={examDate} onChange={(event) => setExamDate(event.target.value)} disabled={saving} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" /><p className="mt-1.5 text-xs text-slate-400">The schedule stays within your daily time budget.</p></div>
        </div>

        <fieldset disabled={!selectedSubject || saving || deletingPlan}><legend className="mb-2 text-sm font-semibold text-slate-800">Topics, priority, and your current confidence</legend>{selectedSubject?.topics?.length ? <div className="grid gap-3 md:grid-cols-2">{selectedSubject.topics.map((topic) => {
          const id = getId(topic); const checked = topicIds.includes(id); const priority = priorityTopicIds.includes(id);
          return <article key={id} className={`rounded-xl border p-3 transition ${checked ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200'}`}><label className="flex cursor-pointer items-center gap-3"><input type="checkbox" checked={checked} onChange={() => toggleTopic(id)} className="h-4 w-4 accent-emerald-600" /><span className="text-sm font-semibold text-slate-700">{topic.name}</span></label>{checked && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-100 pt-3"><label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={priority} onChange={() => togglePriority(id)} className="h-3.5 w-3.5 accent-amber-500" />Prioritize this topic</label><label className="flex items-center gap-2 text-xs text-slate-500">Confidence<select value={understandingLevels[id] || '3'} onChange={(event) => setUnderstandingLevels((current) => ({ ...current, [id]: event.target.value }))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"><option value="1">New to me</option><option value="2">A little</option><option value="3">Somewhat</option><option value="4">Confident</option><option value="5">Very confident</option></select></label></div>}</article>;
        })}</div> : <div className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500">Add topics to this subject in your <Link to="/documents" className="font-semibold text-emerald-700">library</Link> first.</div>}</fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5"><p className="text-xs text-slate-500">AI planning is grounded in your topics, self-rating, quiz attempts, and due cards.</p><button type="submit" disabled={saving || deletingPlan || !subjects.length} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"><Sparkles size={16} />{saving ? 'Planning realistic sessions…' : plan ? 'Regenerate study plan' : 'Build adaptive plan'}</button></div>
      </form>

      {plan && <section className="space-y-4" aria-labelledby="schedule-title"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">{plan.subjectName}</p><h2 id="schedule-title" className="mt-1 text-xl font-bold text-slate-900">Your schedule</h2><p className="mt-1 text-sm text-slate-500">Goal: {plan.goal}</p></div><div className="flex flex-wrap items-center gap-2">{plan.examDate && <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"><CalendarDays size={14} />{examDays === 0 ? 'Exam day' : `${examDays} days to exam`}</div>}<div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600"><Clock3 size={14} />{plan.availableMinutesPerDay} min/day · {totalTasks - completedTasks} sessions left</div><button type="button" onClick={() => void deletePlan()} disabled={saving || deletingPlan || Boolean(editingTask)} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"><Trash2 size={14} />{deletingPlan ? 'Deleting…' : 'Delete schedule'}</button></div></div>

        <div className="grid gap-2 overflow-x-auto pb-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7" aria-label="Weekly study calendar">{plan.schedule.slice(0, 7).map((day) => {
          const date = day.date ? new Date(day.date) : null; const dateKey = date ? date.toLocaleDateString('en-CA') : '';
          const isToday = dateKey === todayKey;
          const doneCount = day.tasks.filter((task) => task.completed).length;
          return <a key={`calendar-${day.dayNumber}`} href={`#schedule-day-${day.dayNumber}`} className={`min-w-28 rounded-xl border p-3 transition ${isToday ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{date ? date.toLocaleDateString(undefined, { weekday: 'short' }) : `Day ${day.dayNumber}`}{isToday ? ' · Today' : ''}</p><p className="mt-1 truncate text-xs font-bold text-slate-700">{day.topicName}</p><p className="mt-1 text-[10px] text-slate-400">{doneCount}/{day.tasks.length} done</p></a>;
        })}</div>

        <div className="grid gap-4">{plan.schedule.map((day) => {
          const date = day.date ? new Date(day.date) : null;
          const dateKey = date ? date.toLocaleDateString('en-CA') : '';
          const isMissed = dateKey && dateKey < todayKey;
          return <article id={`schedule-day-${day.dayNumber}`} key={`${getId(day.topicId)}-${day.dayNumber}`} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-slate-400">{date ? date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) : `Day ${day.dayNumber}`}{isMissed ? ' · Past date' : ''}</p><h3 className="mt-1 text-lg font-bold text-slate-900">{day.topicName}</h3>{day.focusReason && <p className="mt-1 text-xs text-slate-500">{day.focusReason}</p>}</div><span className="shrink-0 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">{day.minutes} min planned</span></div>
            <div className="grid gap-2 sm:grid-cols-2">{day.tasks.map((task, index) => {
              const Icon = taskIcons[task.type] || BookOpen; const busy = Boolean(editingTask) || deletingPlan;
              return <div key={`${task.type}-${index}`} className={`rounded-xl border p-3 ${task.completed ? 'border-emerald-100 bg-emerald-50/40' : 'border-slate-100 bg-slate-50/70'}`}><div className="flex items-start gap-3"><span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm"><Icon size={16} /></span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><Link to={task.link} className={`text-sm font-semibold hover:text-emerald-700 ${task.completed ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{task.title}</Link><label className="shrink-0 text-[10px] text-slate-400"><span className="sr-only">Minutes for {task.title}</span><input key={`${task.minutes}-${busy}`} type="number" min="1" max={plan.availableMinutesPerDay} defaultValue={task.minutes} disabled={busy || task.completed} onBlur={(event) => { const minutes = Number(event.target.value); if (minutes !== task.minutes) void updatePlan(day.dayNumber, index, { minutes }); }} className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 text-center text-xs text-slate-600" /> min</label></div><p className="mt-1 text-xs leading-5 text-slate-500">{task.description}</p><div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" disabled={busy} onClick={() => void updatePlan(day.dayNumber, index, { completed: !task.completed })} className="text-xs font-bold text-emerald-700 disabled:opacity-50">{task.completed ? 'Completed' : 'Mark complete'}</button>{isMissed && !task.completed && <button type="button" disabled={busy} onClick={() => void moveTask(day.dayNumber, index)} className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 disabled:opacity-50">Move to next day <MoveRight size={13} /></button>}</div></div></div></div>;
            })}</div>
          </article>;
        })}</div>
      </section>}
    </main>
  );
};

export default StudyPlanPage;
