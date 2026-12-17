// Data access for the user-owned collections: maps the shared data model to the normalised tables
// and back. Every query is scoped to one user (user_id = ?), so one student can never read or change
// another's rows. All SQL uses bound parameters (no string-built queries).
import type { Assessment, ClassSlot, Collection, Data, Exam, Note, PlanBlock, Prefs, StudySession, Subject, Task } from '../../shared/types';
import { DEFAULT_PREFS, emptyData } from '../../shared/types';
import { validatePrefs } from '../../shared/validate';
import { tx, type DB } from './db';
import { HttpError } from './errors';

type Row = Record<string, unknown>;
const b = (v: unknown) => v === 1 || v === true;
const n = (v: unknown) => (v == null ? null : Number(v));

interface Mapper<T> {
  table: string;
  order: string;
  /** Columns (other than id, user_id) and the value for each. */
  toRow: (v: T) => Row;
  fromRow: (r: Row, db: DB) => T;
  /** Foreign keys to check: column -> table. */
  refs: Record<string, string>;
  /** Child rows written after the main row (topics, tags). */
  children?: (db: DB, v: T) => void;
  /** Optional date column used by ?from=&to= filters. */
  dateCol?: string;
}

const subjects: Mapper<Subject> = {
  table: 'subjects',
  order: 'name COLLATE NOCASE',
  refs: {},
  toRow: (v) => ({ name: v.name, code: v.code, color: v.color, difficulty: v.difficulty, target_hours: v.targetHours, updated_at: v.updatedAt }),
  fromRow: (r) => ({ id: r.id as string, name: r.name as string, code: r.code as string, color: r.color as string, difficulty: Number(r.difficulty), targetHours: Number(r.target_hours), updatedAt: Number(r.updated_at) }),
};

const classes: Mapper<ClassSlot> = {
  table: 'class_slots',
  order: 'day, start_time',
  refs: { subject_id: 'subjects' },
  toRow: (v) => ({ subject_id: v.subjectId, title: v.title, kind: v.kind, day: v.day, start_time: v.start, end_time: v.end, location: v.location, updated_at: v.updatedAt }),
  fromRow: (r) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    title: r.title as string,
    kind: r.kind as ClassSlot['kind'],
    day: Number(r.day),
    start: r.start_time as string,
    end: r.end_time as string,
    location: r.location as string,
    updatedAt: Number(r.updated_at),
  }),
};

const tasks: Mapper<Task> = {
  table: 'tasks',
  order: 'done, due IS NULL, due, created_at',
  refs: { subject_id: 'subjects' },
  dateCol: 'due',
  toRow: (v) => ({
    subject_id: v.subjectId,
    title: v.title,
    due: v.due,
    due_time: v.dueTime,
    priority: v.priority,
    est_minutes: v.estMinutes,
    done: v.done ? 1 : 0,
    done_at: v.doneAt,
    notes: v.notes,
    created_at: v.createdAt,
    updated_at: v.updatedAt,
  }),
  fromRow: (r) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    title: r.title as string,
    due: (r.due as string) ?? null,
    dueTime: (r.due_time as string) ?? null,
    priority: r.priority as Task['priority'],
    estMinutes: Number(r.est_minutes),
    done: b(r.done),
    doneAt: n(r.done_at),
    notes: r.notes as string,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }),
};

const exams: Mapper<Exam> = {
  table: 'exams',
  order: 'date, time',
  refs: { subject_id: 'subjects' },
  dateCol: 'date',
  toRow: (v) => ({
    subject_id: v.subjectId,
    title: v.title,
    date: v.date,
    time: v.time,
    venue: v.venue,
    duration_min: v.durationMin,
    weight: v.weight,
    confidence: v.confidence,
    score: v.score,
    created_at: v.createdAt,
    updated_at: v.updatedAt,
  }),
  fromRow: (r, db) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    title: r.title as string,
    date: r.date as string,
    time: (r.time as string) ?? null,
    venue: r.venue as string,
    durationMin: Number(r.duration_min),
    weight: Number(r.weight),
    confidence: Number(r.confidence),
    score: n(r.score),
    topics: db
      .prepare('SELECT id, name, done FROM exam_topics WHERE exam_id = ? ORDER BY position')
      .all(r.id as string)
      .map((t) => ({ id: t.id as string, name: t.name as string, done: b(t.done) })),
    reminders: db
      .prepare('SELECT minutes_before FROM exam_reminders WHERE exam_id = ? ORDER BY minutes_before DESC')
      .all(r.id as string)
      .map((x) => Number(x.minutes_before)),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }),
  children: (db, v) => {
    db.prepare('DELETE FROM exam_topics WHERE exam_id = ?').run(v.id);
    db.prepare('DELETE FROM exam_reminders WHERE exam_id = ?').run(v.id);
    const t = db.prepare('INSERT INTO exam_topics (id, exam_id, name, done, position) VALUES (?, ?, ?, ?, ?)');
    v.topics.forEach((x, i) => {
      // Topic ids are unique across all exams; a clash (copied exam) gets a suffix-free fresh row.
      const owner = db.prepare('SELECT exam_id FROM exam_topics WHERE id = ?').get(x.id) as Row | undefined;
      if (owner && owner.exam_id !== v.id) throw new HttpError(409, 'conflict', 'A topic id is already used by another exam');
      t.run(x.id, v.id, x.name, x.done ? 1 : 0, i);
    });
    const r = db.prepare('INSERT INTO exam_reminders (exam_id, minutes_before) VALUES (?, ?)');
    for (const m of v.reminders) r.run(v.id, m);
  },
};

const notes: Mapper<Note> = {
  table: 'notes',
  order: 'pinned DESC, updated_at DESC',
  refs: { subject_id: 'subjects' },
  toRow: (v) => ({ subject_id: v.subjectId, title: v.title, body: v.body, pinned: v.pinned ? 1 : 0, created_at: v.createdAt, updated_at: v.updatedAt }),
  fromRow: (r, db) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    title: r.title as string,
    body: r.body as string,
    pinned: b(r.pinned),
    tags: db
      .prepare('SELECT tag FROM note_tags WHERE note_id = ? ORDER BY tag')
      .all(r.id as string)
      .map((t) => t.tag as string),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }),
  children: (db, v) => {
    db.prepare('DELETE FROM note_tags WHERE note_id = ?').run(v.id);
    const s = db.prepare('INSERT INTO note_tags (note_id, tag) VALUES (?, ?)');
    for (const t of v.tags) s.run(v.id, t);
  },
};

const sessions: Mapper<StudySession> = {
  table: 'study_sessions',
  order: 'date DESC, start_time DESC',
  refs: { subject_id: 'subjects', task_id: 'tasks' },
  dateCol: 'date',
  toRow: (v) => ({ subject_id: v.subjectId, task_id: v.taskId, date: v.date, start_time: v.start, minutes: v.minutes, focus: v.focus, source: v.source, created_at: v.createdAt, updated_at: v.updatedAt }),
  fromRow: (r) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    taskId: (r.task_id as string) ?? null,
    date: r.date as string,
    start: r.start_time as string,
    minutes: Number(r.minutes),
    focus: n(r.focus),
    source: r.source as StudySession['source'],
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }),
};

const assessments: Mapper<Assessment> = {
  table: 'assessments',
  order: 'date DESC',
  refs: { subject_id: 'subjects' },
  dateCol: 'date',
  toRow: (v) => ({ subject_id: v.subjectId, title: v.title, kind: v.kind, date: v.date, score: v.score, weight: v.weight, updated_at: v.updatedAt }),
  fromRow: (r) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    title: r.title as string,
    kind: r.kind as Assessment['kind'],
    date: r.date as string,
    score: Number(r.score),
    weight: Number(r.weight),
    updatedAt: Number(r.updated_at),
  }),
};

const plan: Mapper<PlanBlock> = {
  table: 'plan_blocks',
  order: 'date, start_time',
  refs: { subject_id: 'subjects', task_id: 'tasks', exam_id: 'exams' },
  dateCol: 'date',
  toRow: (v) => ({
    subject_id: v.subjectId,
    task_id: v.taskId,
    exam_id: v.examId,
    date: v.date,
    start_time: v.start,
    end_time: v.end,
    kind: v.kind,
    title: v.title,
    reason: v.reason,
    done: v.done ? 1 : 0,
    updated_at: v.updatedAt,
  }),
  fromRow: (r) => ({
    id: r.id as string,
    subjectId: (r.subject_id as string) ?? null,
    taskId: (r.task_id as string) ?? null,
    examId: (r.exam_id as string) ?? null,
    date: r.date as string,
    start: r.start_time as string,
    end: r.end_time as string,
    kind: r.kind as PlanBlock['kind'],
    title: r.title as string,
    reason: r.reason as string,
    done: b(r.done),
    updatedAt: Number(r.updated_at),
  }),
};

// Order matters for import: referenced collections first.
export const MAPPERS = { subjects, classes, tasks, exams, notes, sessions, assessments, plan } as unknown as Record<Collection, Mapper<{ id: string }>>;
export const IMPORT_ORDER: Collection[] = ['subjects', 'classes', 'tasks', 'exams', 'notes', 'sessions', 'assessments', 'plan'];

export interface ListFilter {
  from?: string;
  to?: string;
  subjectId?: string;
  limit?: number;
}

export function list(db: DB, c: Collection, userId: string, f: ListFilter = {}) {
  const m = MAPPERS[c];
  const where = ['user_id = ?'];
  const args: (string | number)[] = [userId];
  if (m.dateCol && f.from) {
    where.push(`${m.dateCol} >= ?`);
    args.push(f.from);
  }
  if (m.dateCol && f.to) {
    where.push(`${m.dateCol} <= ?`);
    args.push(f.to);
  }
  if (f.subjectId && 'subject_id' in m.refs) {
    where.push('subject_id = ?');
    args.push(f.subjectId);
  }
  const limit = Math.min(5000, Math.max(1, f.limit ?? 5000));
  return db
    .prepare(`SELECT * FROM ${m.table} WHERE ${where.join(' AND ')} ORDER BY ${m.order} LIMIT ${limit}`)
    .all(...args)
    .map((r) => m.fromRow(r, db));
}

export function get(db: DB, c: Collection, userId: string, id: string) {
  const m = MAPPERS[c];
  const r = db.prepare(`SELECT * FROM ${m.table} WHERE id = ? AND user_id = ?`).get(id, userId);
  return r ? m.fromRow(r, db) : null;
}

/** Insert or replace one record. Returns 'created' or 'updated'. */
export function upsert(db: DB, c: Collection, userId: string, v: { id: string } & Record<string, unknown>): 'created' | 'updated' {
  const m = MAPPERS[c];
  const owner = db.prepare(`SELECT user_id FROM ${m.table} WHERE id = ?`).get(v.id) as Row | undefined;
  if (owner && owner.user_id !== userId) throw new HttpError(409, 'conflict', 'This id is already in use');
  const row = m.toRow(v);
  for (const [col, table] of Object.entries(m.refs)) {
    const ref = row[col];
    if (ref == null) continue;
    const ok = db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND user_id = ?`).get(ref as string, userId);
    if (!ok) throw new HttpError(400, 'validation_failed', 'A linked record does not exist', { [camel(col)]: 'Not found' });
  }
  const cols = Object.keys(row);
  return tx(db, () => {
    if (owner) {
      db.prepare(`UPDATE ${m.table} SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ? AND user_id = ?`).run(...(cols.map((k) => row[k]) as never[]), v.id, userId);
    } else {
      db.prepare(`INSERT INTO ${m.table} (id, user_id, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`).run(v.id, userId, ...(cols.map((k) => row[k]) as never[]));
    }
    m.children?.(db, v);
    return owner ? 'updated' : 'created';
  });
}

export function remove(db: DB, c: Collection, userId: string, id: string): boolean {
  const m = MAPPERS[c];
  return Number(db.prepare(`DELETE FROM ${m.table} WHERE id = ? AND user_id = ?`).run(id, userId).changes) > 0;
}

export function getPrefs(db: DB, userId: string): Prefs {
  const r = db.prepare('SELECT prefs_json FROM user_prefs WHERE user_id = ?').get(userId) as Row | undefined;
  if (!r) return { ...DEFAULT_PREFS, notify: { ...DEFAULT_PREFS.notify } };
  const parsed = validatePrefs(JSON.parse(r.prefs_json as string));
  return parsed.ok ? parsed.value : { ...DEFAULT_PREFS, notify: { ...DEFAULT_PREFS.notify } };
}

export function savePrefs(db: DB, userId: string, p: Prefs) {
  db.prepare('INSERT INTO user_prefs (user_id, prefs_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET prefs_json = excluded.prefs_json, updated_at = excluded.updated_at').run(
    userId,
    JSON.stringify(p),
    Date.now(),
  );
}

/** Everything the user owns, in the app's Data shape. */
export function snapshot(db: DB, userId: string): Data {
  const d = emptyData();
  for (const c of IMPORT_ORDER) (d as unknown as Record<string, unknown>)[c] = list(db, c, userId);
  d.prefs = getPrefs(db, userId);
  return d;
}

/** Delete all of a user's study data (keeps the account). */
export function wipe(db: DB, userId: string) {
  tx(db, () => {
    for (const c of [...IMPORT_ORDER].reverse()) db.prepare(`DELETE FROM ${MAPPERS[c].table} WHERE user_id = ?`).run(userId);
  });
}

const camel = (s: string) => s.replace(/_(\w)/g, (_, x: string) => x.toUpperCase());
