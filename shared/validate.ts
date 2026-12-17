// Input validation shared by the app (client-side, before saving) and the API (server-side, before
// writing to the database). No dependencies, so the server and the app both run it as-is.
// Every validator returns { ok: true, value } with a clean copy (trimmed, defaults filled, unknown
// fields dropped) or { ok: false, errors } with one message per bad field.
import { isDateKey, isHHMM, toMin } from './dates';
import { isUuid } from './id';
import type { Assessment, ClassSlot, Collection, Exam, Note, PlanBlock, Prefs, StudySession, Subject, Task } from './types';
import { DEFAULT_PREFS } from './types';

export type Result<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };
type In = Record<string, unknown>;

/** Strip control characters and angle brackets (stored text is never rendered as HTML, but other
 * clients might) and trim. */
export const clean = (s: unknown, max: number): string =>
  typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[<>]/g, '').trim().slice(0, max) : '';

class V {
  errors: Record<string, string> = {};
  constructor(public i: In) {}
  str(k: string, max: number, opts: { required?: boolean; min?: number } = {}) {
    const raw = this.i[k];
    if (raw != null && typeof raw !== 'string') this.errors[k] = 'Must be text';
    const v = clean(raw, max + 1);
    if (v.length > max) this.errors[k] = `At most ${max} characters`;
    if (opts.required && !v) this.errors[k] = 'Required';
    else if (opts.min && v.length < opts.min) this.errors[k] = `At least ${opts.min} characters`;
    return v.slice(0, max);
  }
  num(k: string, min: number, max: number, def: number, int = true) {
    const raw = this.i[k];
    if (raw == null || raw === '') return def;
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(n) || (int && !Number.isInteger(n))) {
      this.errors[k] = int ? 'Must be a whole number' : 'Must be a number';
      return def;
    }
    if (n < min || n > max) this.errors[k] = `Must be between ${min} and ${max}`;
    return Math.min(max, Math.max(min, n));
  }
  numOrNull(k: string, min: number, max: number) {
    const raw = this.i[k];
    if (raw == null || raw === '') return null;
    return this.num(k, min, max, min, false);
  }
  bool(k: string, def = false) {
    const raw = this.i[k];
    if (raw == null) return def;
    if (typeof raw !== 'boolean') this.errors[k] = 'Must be true or false';
    return raw === true;
  }
  oneOf<T extends string>(k: string, list: readonly T[], def: T): T {
    const raw = this.i[k];
    if (raw == null) return def;
    if (!list.includes(raw as T)) {
      this.errors[k] = `Must be one of: ${list.join(', ')}`;
      return def;
    }
    return raw as T;
  }
  date(k: string, required: boolean) {
    const raw = this.i[k];
    if (raw == null || raw === '') {
      if (required) this.errors[k] = 'Required';
      return null;
    }
    if (!isDateKey(raw)) {
      this.errors[k] = 'Use a real date as YYYY-MM-DD';
      return null;
    }
    return raw;
  }
  time(k: string, required: boolean) {
    const raw = this.i[k];
    if (raw == null || raw === '') {
      if (required) this.errors[k] = 'Required';
      return null;
    }
    if (!isHHMM(raw)) {
      this.errors[k] = 'Use a time as HH:MM';
      return null;
    }
    return raw;
  }
  ref(k: string) {
    const raw = this.i[k];
    if (raw == null || raw === '') return null;
    if (!isUuid(raw)) {
      this.errors[k] = 'Must be an id';
      return null;
    }
    return raw.toLowerCase();
  }
  id() {
    const raw = this.i.id;
    if (!isUuid(raw)) this.errors.id = 'Must be a UUID';
    return typeof raw === 'string' ? raw.toLowerCase() : '';
  }
  stamp(k: string) {
    const raw = this.i[k];
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : Date.now();
  }
  done<T>(value: T): Result<T> {
    return Object.keys(this.errors).length ? { ok: false, errors: this.errors } : { ok: true, value };
  }
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function validateSubject(i: In): Result<Subject> {
  const v = new V(i);
  const color = typeof i.color === 'string' && HEX.test(i.color) ? i.color : '#6C5CE7';
  if (i.color != null && !(typeof i.color === 'string' && HEX.test(i.color))) v.errors.color = 'Use a colour like #6C5CE7';
  return v.done({
    id: v.id(),
    name: v.str('name', 60, { required: true }),
    code: v.str('code', 16),
    color,
    difficulty: v.num('difficulty', 1, 5, 3),
    targetHours: v.num('targetHours', 0, 40, 3, false),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validateClass(i: In): Result<ClassSlot> {
  const v = new V(i);
  const start = v.time('start', true);
  const end = v.time('end', true);
  if (start && end && toMin(end) <= toMin(start)) v.errors.end = 'Must be after the start time';
  const out: ClassSlot = {
    id: v.id(),
    subjectId: v.ref('subjectId'),
    title: v.str('title', 60),
    kind: v.oneOf('kind', ['lecture', 'tutorial', 'practical', 'study', 'other'] as const, 'lecture'),
    day: v.num('day', 0, 6, 0),
    start: start ?? '08:00',
    end: end ?? '09:00',
    location: v.str('location', 60),
    updatedAt: v.stamp('updatedAt'),
  };
  if (!out.subjectId && !out.title) v.errors.title = 'Pick a subject or give the class a name';
  return v.done(out);
}

export function validateTask(i: In): Result<Task> {
  const v = new V(i);
  const done = v.bool('done');
  return v.done({
    id: v.id(),
    title: v.str('title', 120, { required: true }),
    subjectId: v.ref('subjectId'),
    due: v.date('due', false),
    dueTime: v.time('dueTime', false),
    priority: v.oneOf('priority', ['low', 'medium', 'high'] as const, 'medium'),
    estMinutes: v.num('estMinutes', 0, 24 * 60, 60),
    done,
    doneAt: done ? (typeof i.doneAt === 'number' ? i.doneAt : Date.now()) : null,
    notes: v.str('notes', 2000),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validateExam(i: In): Result<Exam> {
  const v = new V(i);
  const topicsIn = Array.isArray(i.topics) ? i.topics : [];
  if (i.topics != null && !Array.isArray(i.topics)) v.errors.topics = 'Must be a list';
  if (topicsIn.length > 50) v.errors.topics = 'At most 50 topics';
  const topics = topicsIn.slice(0, 50).map((t, n) => {
    const tv = new V((t ?? {}) as In);
    const out = { id: tv.id(), name: tv.str('name', 80, { required: true }), done: tv.bool('done') };
    if (Object.keys(tv.errors).length) v.errors[`topics.${n}`] = Object.values(tv.errors)[0];
    return out;
  });
  const remIn = Array.isArray(i.reminders) ? i.reminders : [];
  const reminders = [...new Set(remIn.filter((m): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 0 && m <= 60 * 24 * 30))].sort((a, b) => b - a).slice(0, 6);
  return v.done({
    id: v.id(),
    subjectId: v.ref('subjectId'),
    title: v.str('title', 120, { required: true }),
    date: v.date('date', true) ?? '1970-01-01',
    time: v.time('time', false),
    venue: v.str('venue', 80),
    durationMin: v.num('durationMin', 0, 600, 120),
    weight: v.num('weight', 0, 100, 50),
    confidence: v.num('confidence', 1, 5, 3),
    topics,
    reminders: i.reminders == null ? [60 * 24 * 7, 60 * 24, 120] : reminders,
    score: v.numOrNull('score', 0, 100),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validateNote(i: In): Result<Note> {
  const v = new V(i);
  const tags = (Array.isArray(i.tags) ? i.tags : [])
    .map((t) => clean(t, 24).toLowerCase().replace(/^#/, ''))
    .filter(Boolean);
  // Note bodies are free text: keep < and > (maths, arrows), only drop control characters.
  const body = typeof i.body === 'string' ? i.body.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') : '';
  if (body.length > 50000) v.errors.body = 'At most 50000 characters';
  const title = v.str('title', 120);
  if (!title && !body.trim()) v.errors.title = 'Give the note a title or some text';
  return v.done({
    id: v.id(),
    subjectId: v.ref('subjectId'),
    title,
    body: body.slice(0, 50000),
    pinned: v.bool('pinned'),
    tags: [...new Set(tags)].slice(0, 12),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validateSession(i: In): Result<StudySession> {
  const v = new V(i);
  return v.done({
    id: v.id(),
    subjectId: v.ref('subjectId'),
    taskId: v.ref('taskId'),
    date: v.date('date', true) ?? '1970-01-01',
    start: v.time('start', false) ?? '12:00',
    minutes: v.num('minutes', 1, 12 * 60, 25),
    focus: (() => {
      const f = v.numOrNull('focus', 1, 5);
      return f == null ? null : Math.round(f);
    })(),
    source: v.oneOf('source', ['timer', 'manual', 'plan'] as const, 'manual'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validateAssessment(i: In): Result<Assessment> {
  const v = new V(i);
  return v.done({
    id: v.id(),
    subjectId: v.ref('subjectId'),
    title: v.str('title', 120, { required: true }),
    kind: v.oneOf('kind', ['test', 'assignment', 'exam', 'quiz', 'project'] as const, 'test'),
    date: v.date('date', true) ?? '1970-01-01',
    score: (() => {
      if (i.score == null || i.score === '') {
        v.errors.score = 'Required';
        return 0;
      }
      return v.num('score', 0, 100, 0, false);
    })(),
    weight: v.num('weight', 0, 100, 10, false),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validatePlanBlock(i: In): Result<PlanBlock> {
  const v = new V(i);
  const start = v.time('start', true);
  const end = v.time('end', true);
  if (start && end && toMin(end) <= toMin(start)) v.errors.end = 'Must be after the start time';
  return v.done({
    id: v.id(),
    date: v.date('date', true) ?? '1970-01-01',
    start: start ?? '09:00',
    end: end ?? '10:00',
    subjectId: v.ref('subjectId'),
    kind: v.oneOf('kind', ['study', 'review', 'task'] as const, 'study'),
    taskId: v.ref('taskId'),
    examId: v.ref('examId'),
    title: v.str('title', 120, { required: true }),
    reason: v.str('reason', 300),
    done: v.bool('done'),
    updatedAt: v.stamp('updatedAt'),
  });
}

export function validatePrefs(i: In): Result<Prefs> {
  const v = new V(i);
  const dayStart = v.time('dayStart', false) ?? DEFAULT_PREFS.dayStart;
  const dayEnd = v.time('dayEnd', false) ?? DEFAULT_PREFS.dayEnd;
  if (toMin(dayEnd) - toMin(dayStart) < 60) v.errors.dayEnd = 'Leave at least an hour after the start of your day';
  const times = ['morning', 'afternoon', 'evening', 'night'] as const;
  const preferred = (Array.isArray(i.preferred) ? i.preferred : DEFAULT_PREFS.preferred).filter((t): t is (typeof times)[number] => times.includes(t as never));
  const studyDays = [...new Set((Array.isArray(i.studyDays) ? i.studyDays : DEFAULT_PREFS.studyDays).filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort();
  if (!studyDays.length) v.errors.studyDays = 'Pick at least one study day';
  const n = (i.notify ?? {}) as In;
  const b = (k: keyof Prefs['notify']) => (typeof n[k] === 'boolean' ? (n[k] as boolean) : DEFAULT_PREFS.notify[k]);
  return v.done({
    displayName: v.str('displayName', 40),
    institution: v.str('institution', 80),
    weeklyGoalHours: v.num('weeklyGoalHours', 0, 80, DEFAULT_PREFS.weeklyGoalHours, false),
    sessionMinutes: v.num('sessionMinutes', 15, 180, DEFAULT_PREFS.sessionMinutes),
    breakMinutes: v.num('breakMinutes', 0, 60, DEFAULT_PREFS.breakMinutes),
    maxDailyMinutes: v.num('maxDailyMinutes', 30, 16 * 60, DEFAULT_PREFS.maxDailyMinutes),
    dayStart,
    dayEnd,
    preferred,
    studyDays,
    notify: { exams: b('exams'), tasks: b('tasks'), classes: b('classes'), plan: b('plan'), daily: b('daily') },
    dailyTime: v.time('dailyTime', false) ?? DEFAULT_PREFS.dailyTime,
    updatedAt: v.stamp('updatedAt'),
  });
}

export const VALIDATORS: { [C in Collection]: (i: In) => Result<unknown> } = {
  subjects: validateSubject,
  classes: validateClass,
  tasks: validateTask,
  exams: validateExam,
  notes: validateNote,
  sessions: validateSession,
  assessments: validateAssessment,
  plan: validatePlanBlock,
};

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** At least 8 characters with a letter and a number. */
export const passwordProblem = (p: string): string | null => {
  if (p.length < 8) return 'Use at least 8 characters';
  if (p.length > 128) return 'Use at most 128 characters';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Use letters and at least one number';
  return null;
};
