// Small helpers shared by screens.
import { addDays, daysBetween, toMin, todayKey, weekdayOf } from '../shared/dates';
import { publicHoliday } from '../shared/holidays';
import type { QuickAdd } from '../shared/ai/nlp';
import { uuid } from '../shared/id';
import type { Assessment, Data, Exam, Task } from '../shared/types';

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export type Tone = 'bad' | 'warn' | 'accent' | 'neutral' | 'good';
export function taskTone(t: Task, today = todayKey()): Tone {
  if (t.done) return 'good';
  if (!t.due) return 'neutral';
  if (t.due < today) return 'bad';
  if (t.due === today) return 'warn';
  if (daysBetween(today, t.due) <= 2) return 'accent';
  return 'neutral';
}

export function examCountdown(e: Exam, today = todayKey()) {
  const n = daysBetween(today, e.date);
  if (n < 0) return 'Done';
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return `${n} days`;
}

export const topicProgress = (e: Exam) => (e.topics.length ? e.topics.filter((t) => t.done).length / e.topics.length : null);

export function minutesInRange(d: Data, from: string, to: string, subjectId?: string) {
  return d.sessions.filter((s) => s.date >= from && s.date <= to && (!subjectId || s.subjectId === subjectId)).reduce((a, s) => a + s.minutes, 0);
}

export function weekMinutes(d: Data, today = todayKey()) {
  return minutesInRange(d, addDays(today, -weekdayOf(today)), today);
}

/** Today's agenda: classes, plan blocks and exams in time order. */
export interface AgendaItem {
  key: string;
  start: string;
  end: string | null;
  title: string;
  detail: string;
  kind: 'class' | 'study' | 'exam';
  subjectId: string | null;
  done?: boolean;
  blockId?: string;
}
export function agendaFor(d: Data, date: string): AgendaItem[] {
  const wd = weekdayOf(date);
  const name = (id: string | null) => d.subjects.find((s) => s.id === id)?.name;
  const items: AgendaItem[] = [
    ...d.classes
      .filter((c) => c.day === wd && !publicHoliday(date))
      .map((c) => ({ key: `c${c.id}`, start: c.start, end: c.end, title: name(c.subjectId) ?? c.title, detail: `${c.kind}${c.location ? ` · ${c.location}` : ''}`, kind: 'class' as const, subjectId: c.subjectId })),
    ...d.plan
      .filter((b) => b.date === date)
      .map((b) => ({ key: `p${b.id}`, start: b.start, end: b.end, title: b.title, detail: b.reason, kind: 'study' as const, subjectId: b.subjectId, done: b.done, blockId: b.id })),
    ...d.exams
      .filter((e) => e.date === date)
      .map((e) => ({ key: `e${e.id}`, start: e.time ?? '09:00', end: null, title: e.title, detail: `Exam${e.venue ? ` · ${e.venue}` : ''}`, kind: 'exam' as const, subjectId: e.subjectId })),
  ];
  return items.sort((a, b) => toMin(a.start) - toMin(b.start));
}

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Go back, or home when the screen was opened directly (web link, notification). */
export function goBack() {
  // Imported lazily so this file stays usable in unit tests without the router.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { router } = require('expo-router') as typeof import('expo-router');
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** First error message from a validator, for a summary line above the Save button. */
export const firstError = (e: Record<string, string>) => Object.values(e)[0] ?? '';

/** Average mark weighted by each assessment's weight (weight 0 counts as 1). */
export function weightedAverage(list: Assessment[]) {
  if (!list.length) return null;
  const w = list.reduce((a, x) => a + (x.weight || 1), 0);
  return list.reduce((a, x) => a + x.score * (x.weight || 1), 0) / w;
}

/** Turn a parsed quick-add (typed line or assistant suggestion) into a task or exam record. */
export function recordFromQuickAdd(q: QuickAdd, now = Date.now()): { collection: 'tasks'; record: Task } | { collection: 'exams'; record: Exam } {
  if (q.kind === 'exam')
    return {
      collection: 'exams',
      record: { id: uuid(), subjectId: q.subjectId, title: q.title, date: q.due ?? todayKey(), time: q.dueTime, venue: '', durationMin: 120, weight: 50, confidence: 3, topics: [], reminders: [10080, 1440, 120], score: null, createdAt: now, updatedAt: now },
    };
  return {
    collection: 'tasks',
    record: { id: uuid(), title: q.title, subjectId: q.subjectId, due: q.due, dueTime: q.dueTime, priority: q.priority, estMinutes: q.estMinutes ?? 60, done: false, doneAt: null, notes: '', createdAt: now, updatedAt: now },
  };
}
