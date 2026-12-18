// AI study schedule generator.
//
// A constraint-based planner with weighted priorities and spaced repetition:
// 1. Free time: each study day's window (dayStart..dayEnd) minus classes (with a 10-minute buffer),
//    exams that day, and time already past.
// 2. Demand: every open task with a due date in reach (minutes = its estimate), every upcoming exam
//    (minutes from difficulty, how ready you feel, its weight and the topics still to cover), and
//    each subject's weekly target not yet met.
// 3. Placement: day by day, slot by slot (preferred times of day first), the demand with the highest
//    score that may still be worked on that day gets the next session. Score = urgency (days left vs
//    work left) x importance. The same subject is not placed twice in a row when another one is
//    waiting (interleaving), and exams get review sessions spaced 1, 3 and 7 days before (spaced
//    repetition) on top of learning sessions.
// 4. Report: the blocks, each with the reason it was chosen, plus what could not fit.
import { addDays, daysBetween, fmtDate, fromMin, nowHHMM, timeOfDay, toMin, todayKey, weekdayOf } from '../dates';
import { publicHoliday } from '../holidays';
import { uuid } from '../id';
import type { Data, DateKey, Exam, PlanBlock, Prefs, Subject, Task, TimeOfDay } from '../types';

export interface ScheduleOptions {
  from?: DateKey;
  days?: number;
  now?: Date;
  /** Keep blocks already marked done; replace the rest of the plan in range. */
  keepDone?: boolean;
}

export interface Shortfall {
  kind: 'task' | 'exam' | 'subject';
  id: string;
  title: string;
  missingMinutes: number;
}

export interface ScheduleResult {
  blocks: PlanBlock[];
  from: DateKey;
  to: DateKey;
  totalMinutes: number;
  perSubject: Record<string, number>;
  perDay: Record<DateKey, number>;
  shortfalls: Shortfall[];
  summary: string;
}

type Demand = {
  key: string;
  kind: 'task' | 'exam' | 'subject';
  title: string;
  subjectId: string | null;
  taskId: string | null;
  examId: string | null;
  minutes: number;
  /** Last day it may be worked on. */
  deadline: DateKey;
  importance: number;
  /** Review days (spaced repetition) for exams. */
  reviewDays: Set<DateKey>;
  reviewDone: Set<DateKey>;
  base: string;
};

const PRIORITY_WEIGHT = { low: 1, medium: 1.6, high: 2.4 } as const;
const PERIOD: Record<TimeOfDay, [number, number]> = {
  morning: [5 * 60, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 21 * 60],
  night: [21 * 60, 24 * 60],
};

/** Minutes of preparation an exam needs (before what you've already studied for it). */
export function examNeedMinutes(exam: Exam, subject: Subject | undefined): number {
  const difficulty = subject?.difficulty ?? 3;
  const readiness = (6 - Math.min(5, Math.max(1, exam.confidence))) / 5; // 1 -> 1.0, 5 -> 0.2
  const weight = 0.6 + Math.min(100, exam.weight) / 100; // 0.6 .. 1.6
  const left = exam.topics.length ? exam.topics.filter((t) => !t.done).length / exam.topics.length : 1;
  const base = 240 + difficulty * 120; // 6..14 h for a full exam
  return Math.round((base * readiness * weight * (0.4 + 0.6 * left)) / 5) * 5;
}

/** Free [start, end) minute windows on one day. */
export function freeWindows(data: Data, day: DateKey, earliest: number | null): [number, number][] {
  const p = data.prefs;
  let start = toMin(p.dayStart);
  const end = toMin(p.dayEnd);
  if (earliest != null) start = Math.max(start, Math.ceil(earliest / 5) * 5);
  if (start >= end) return [];
  const wd = weekdayOf(day);
  // No classes on South African public holidays, so the whole day is free.
  const busy: [number, number][] = (publicHoliday(day) ? [] : data.classes)
    .filter((c) => c.day === wd && c.kind !== 'study')
    .map((c) => [toMin(c.start) - 10, toMin(c.end) + 10] as [number, number]);
  for (const e of data.exams) {
    if (e.date === day) {
      const s = e.time ? toMin(e.time) : 9 * 60;
      busy.push([s - 60, s + (e.durationMin || 120) + 30]);
    }
  }
  busy.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = start;
  for (const [bs, be] of busy) {
    if (be <= cur) continue;
    if (bs > cur) out.push([cur, Math.min(bs, end)]);
    cur = Math.max(cur, be);
    if (cur >= end) break;
  }
  if (cur < end) out.push([cur, end]);
  return out.filter(([a, b]) => b - a >= 20);
}

/** Cut windows into session slots, preferred times of day first. */
function slotsFor(windows: [number, number][], prefs: Prefs): [number, number][] {
  const slots: [number, number][] = [];
  const len = prefs.sessionMinutes;
  const gap = prefs.breakMinutes;
  for (const [a, b] of windows) {
    let t = a;
    while (t + Math.min(len, 25) <= b) {
      const e = Math.min(t + len, b);
      if (e - t >= Math.min(len, 25)) slots.push([t, e]);
      t = e + gap;
    }
  }
  const pref = (s: number) => {
    const p = prefs.preferred.findIndex((k) => s >= PERIOD[k][0] && s < PERIOD[k][1]);
    return p === -1 ? 9 : p;
  };
  return slots.sort((x, y) => pref(x[0]) - pref(y[0]) || x[0] - y[0]);
}

export function generateSchedule(data: Data, opts: ScheduleOptions = {}): ScheduleResult {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const from = opts.from && opts.from > today ? opts.from : today;
  const days = Math.max(1, Math.min(28, opts.days ?? 7));
  const to = addDays(from, days - 1);
  const subjects = new Map(data.subjects.map((s) => [s.id, s]));
  const name = (id: string | null) => (id ? (subjects.get(id)?.name ?? 'Study') : 'Study');

  // Study already done or planned-and-done counts towards demand.
  const studiedForExam = new Map<string, number>();
  const studiedForTask = new Map<string, number>();
  for (const b of data.plan) {
    if (!b.done) continue;
    const m = toMin(b.end) - toMin(b.start);
    if (b.examId) studiedForExam.set(b.examId, (studiedForExam.get(b.examId) ?? 0) + m);
    if (b.taskId) studiedForTask.set(b.taskId, (studiedForTask.get(b.taskId) ?? 0) + m);
  }
  for (const s of data.sessions) if (s.taskId) studiedForTask.set(s.taskId, (studiedForTask.get(s.taskId) ?? 0) + s.minutes);

  const demands: Demand[] = [];
  const horizonTasks = addDays(to, 3);
  for (const t of data.tasks as Task[]) {
    if (t.done || !t.due || t.due > horizonTasks) continue;
    const left = Math.max(0, (t.estMinutes || 30) - (studiedForTask.get(t.id) ?? 0));
    if (left < 10) continue;
    // Finish the day before it's due when it's due early in the day.
    const lastDay = t.dueTime && toMin(t.dueTime) < 12 * 60 ? addDays(t.due, -1) : t.due;
    demands.push({
      key: `t:${t.id}`,
      kind: 'task',
      title: t.title,
      subjectId: t.subjectId,
      taskId: t.id,
      examId: null,
      minutes: left,
      deadline: lastDay < today ? today : lastDay,
      importance: PRIORITY_WEIGHT[t.priority] * (lastDay < today ? 1.5 : 1),
      reviewDays: new Set(),
      reviewDone: new Set(),
      base: lastDay < today ? 'Overdue: finish it first' : `Due ${t.due === today ? 'today' : fmtDate(t.due)}${t.dueTime ? ` ${t.dueTime}` : ''}`,
    });
  }
  for (const e of data.exams) {
    if (e.score != null || e.date <= from) continue;
    const until = daysBetween(from, e.date);
    if (until < 0 || until > days + 21) continue;
    const need = examNeedMinutes(e, e.subjectId ? subjects.get(e.subjectId) : undefined);
    const done = studiedForExam.get(e.id) ?? 0;
    // Only the share of prep that belongs in this window (the rest comes in later plans).
    const share = until <= days ? 1 : days / until;
    const left = Math.max(0, Math.round(((need - done) * share) / 5) * 5);
    const reviewDays = new Set([1, 3, 7].map((n) => addDays(e.date, -n)).filter((d) => d >= from && d <= to));
    if (left < 20 && !reviewDays.size) continue;
    demands.push({
      key: `e:${e.id}`,
      kind: 'exam',
      title: e.title,
      subjectId: e.subjectId,
      taskId: null,
      examId: e.id,
      minutes: Math.max(left, reviewDays.size * 30),
      deadline: addDays(e.date, -1),
      importance: 1.4 + e.weight / 50 + (5 - e.confidence) * 0.25,
      reviewDays,
      reviewDone: new Set(),
      base: `${e.title} on ${fmtDate(e.date)} (readiness ${e.confidence}/5)`,
    });
  }
  // Weekly targets per subject, less what you've logged this week.
  const weekFrom = addDays(from, -weekdayOf(from));
  for (const s of data.subjects) {
    if (!s.targetHours) continue;
    const logged = data.sessions.filter((x) => x.subjectId === s.id && x.date >= weekFrom && x.date < from).reduce((a, x) => a + x.minutes, 0);
    const already = demands.filter((d) => d.subjectId === s.id).reduce((a, d) => a + d.minutes, 0);
    const want = Math.round(((s.targetHours * 60 * days) / 7 - logged - already) / 5) * 5;
    if (want >= 25)
      demands.push({
        key: `s:${s.id}`,
        kind: 'subject',
        title: s.name,
        subjectId: s.id,
        taskId: null,
        examId: null,
        minutes: want,
        deadline: to,
        importance: 0.7 + s.difficulty * 0.1,
        reviewDays: new Set(),
        reviewDone: new Set(),
        base: `Weekly goal: ${s.targetHours}h of ${s.name}`,
      });
  }

  // Daily budget: the weekly goal spread over study days, never more than the daily maximum.
  const p = data.prefs;
  const studyDays = p.studyDays.length ? p.studyDays : [0, 1, 2, 3, 4, 5, 6];
  const dailyGoal = Math.min(p.maxDailyMinutes, Math.max(60, (p.weeklyGoalHours * 60) / studyDays.length));

  const blocks: PlanBlock[] = [];
  const perDay: Record<DateKey, number> = {};
  const perSubject: Record<string, number> = {};
  const nowMin = toMin(nowHHMM(now));
  const left = new Map(demands.map((d) => [d.key, d.minutes]));

  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    perDay[day] = 0;
    if (!studyDays.includes(weekdayOf(day))) continue;
    // Days just before an exam or deadline may go over the usual goal, up to the maximum.
    const crunch = demands.some((d) => (left.get(d.key) ?? 0) > 0 && daysBetween(day, d.deadline) <= 2 && d.kind !== 'subject');
    const budget = crunch ? p.maxDailyMinutes : dailyGoal;
    const slots = slotsFor(freeWindows(data, day, day === today ? nowMin + 10 : null), p);
    let lastSubject: string | null = null;
    const used: [number, number][] = [];
    for (const [s, e] of slots) {
      if (perDay[day] >= budget) break;
      const len = Math.min(e - s, budget - perDay[day]);
      if (len < 20) break;
      const open = demands.filter((d) => (left.get(d.key) ?? 0) > 0 && d.deadline >= day);
      if (!open.length) break;
      const score = (d: Demand) => {
        const daysLeft = Math.max(0, daysBetween(day, d.deadline)) + 1;
        const work = left.get(d.key) ?? 0;
        const urgency = work / (daysLeft * len) + 1 / daysLeft; // pressure: work left per day left
        const review = d.reviewDays.has(day) && !d.reviewDone.has(day) ? 3 : 0;
        const repeat = d.subjectId && d.subjectId === lastSubject && open.length > 1 ? 0.45 : 1;
        return (urgency * d.importance + review) * repeat;
      };
      open.sort((a, b) => score(b) - score(a));
      const d = open[0];
      const minutes = Math.min(len, Math.max(20, left.get(d.key) ?? 0));
      const isReview = d.kind === 'exam' && d.reviewDays.has(day) && !d.reviewDone.has(day);
      if (isReview) d.reviewDone.add(day);
      left.set(d.key, Math.max(0, (left.get(d.key) ?? 0) - minutes));
      const until = d.examId ? daysBetween(day, d.deadline) + 1 : null;
      const reason = isReview
        ? `Spaced review ${until} day${until === 1 ? '' : 's'} before the exam: ${d.base}`
        : d.kind === 'task'
          ? `${d.base}; about ${d.minutes} min of work`
          : d.kind === 'exam'
            ? `Exam prep: ${d.base}`
            : d.base;
      blocks.push({
        id: uuid(),
        date: day,
        start: fromMin(s),
        end: fromMin(s + minutes),
        subjectId: d.subjectId,
        kind: isReview ? 'review' : d.kind === 'task' ? 'task' : 'study',
        taskId: d.taskId,
        examId: d.examId,
        title: d.kind === 'task' ? d.title : isReview ? `Review: ${name(d.subjectId)}` : d.kind === 'exam' ? `Prepare: ${d.title}` : `Study ${d.title}`,
        reason,
        done: false,
        updatedAt: Date.now(),
      });
      used.push([s, s + minutes]);
      perDay[day] += minutes;
      if (d.subjectId) perSubject[d.subjectId] = (perSubject[d.subjectId] ?? 0) + minutes;
      lastSubject = d.subjectId;
    }
  }

  blocks.sort((a, b) => (a.date === b.date ? toMin(a.start) - toMin(b.start) : a.date < b.date ? -1 : 1));
  const shortfalls: Shortfall[] = demands
    .filter((d) => d.kind !== 'subject' && (left.get(d.key) ?? 0) >= 20 && d.deadline <= to)
    .map((d) => ({ kind: d.kind, id: (d.taskId ?? d.examId)!, title: d.title, missingMinutes: left.get(d.key) ?? 0 }));
  const totalMinutes = blocks.reduce((a, b) => a + toMin(b.end) - toMin(b.start), 0);
  const busiest = Object.entries(perDay).sort((a, b) => b[1] - a[1])[0];
  const summary = !blocks.length
    ? demands.length
      ? 'No free time fits a study session in this range. Widen your study hours in Settings.'
      : 'Nothing to plan yet: add tasks with due dates, exams or weekly subject goals.'
    : `${blocks.length} sessions, ${Math.round(totalMinutes / 6) / 10} h over ${days} days. ` +
      `Busiest day ${fmtDate(busiest[0])} (${Math.round(busiest[1] / 6) / 10} h).` +
      (shortfalls.length ? ` ${shortfalls.length} item${shortfalls.length > 1 ? 's' : ''} won't fully fit before the deadline.` : ' Everything due fits before its deadline.');
  return { blocks, from, to, totalMinutes, perSubject, perDay, shortfalls, summary };
}

/** Which period of the day a block falls in (for display). */
export const blockPeriod = (b: PlanBlock) => timeOfDay(b.start);
