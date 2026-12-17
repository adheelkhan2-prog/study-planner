// SQLite database (Node's built-in node:sqlite, no native build step). Normalised schema (3NF):
// every user-owned table has user_id -> users(id) ON DELETE CASCADE, so deleting an account erases
// all of its data (POPIA: right to erasure). Lists that belong to one row (exam topics, exam
// reminders, note tags) are child tables rather than packed columns.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type DB = DatabaseSync;

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  disabled      INTEGER NOT NULL DEFAULT 0,
  consent_at    INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS user_prefs (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  prefs_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subjects (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  code         TEXT NOT NULL DEFAULT '',
  color        TEXT NOT NULL,
  difficulty   INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  target_hours REAL NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS class_slots (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  title      TEXT NOT NULL DEFAULT '',
  kind       TEXT NOT NULL CHECK (kind IN ('lecture', 'tutorial', 'practical', 'study', 'other')),
  day        INTEGER NOT NULL CHECK (day BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  location   TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id  TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  due         TEXT,
  due_time    TEXT,
  priority    TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  est_minutes INTEGER NOT NULL DEFAULT 60,
  done        INTEGER NOT NULL DEFAULT 0,
  done_at     INTEGER,
  notes       TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS exams (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id   TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  date         TEXT NOT NULL,
  time         TEXT,
  venue        TEXT NOT NULL DEFAULT '',
  duration_min INTEGER NOT NULL DEFAULT 120,
  weight       INTEGER NOT NULL DEFAULT 50,
  confidence   INTEGER NOT NULL CHECK (confidence BETWEEN 1 AND 5),
  score        REAL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_topics (
  id       TEXT PRIMARY KEY,
  exam_id  TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  done     INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_reminders (
  exam_id        TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  minutes_before INTEGER NOT NULL,
  PRIMARY KEY (exam_id, minutes_before)
);

CREATE TABLE IF NOT EXISTS notes (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  title      TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL DEFAULT '',
  pinned     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS note_tags (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (note_id, tag)
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  task_id    TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  date       TEXT NOT NULL,
  start_time TEXT NOT NULL,
  minutes    INTEGER NOT NULL CHECK (minutes > 0),
  focus      INTEGER CHECK (focus BETWEEN 1 AND 5),
  source     TEXT NOT NULL CHECK (source IN ('timer', 'manual', 'plan')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS assessments (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  title      TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('test', 'assignment', 'exam', 'quiz', 'project')),
  date       TEXT NOT NULL,
  score      REAL NOT NULL CHECK (score BETWEEN 0 AND 100),
  weight     REAL NOT NULL DEFAULT 10,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_blocks (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  task_id    TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  exam_id    TEXT REFERENCES exams(id) ON DELETE SET NULL,
  date       TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('study', 'review', 'task')),
  title      TEXT NOT NULL,
  reason     TEXT NOT NULL DEFAULT '',
  done       INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  action  TEXT NOT NULL,
  detail  TEXT NOT NULL DEFAULT '',
  ip      TEXT NOT NULL DEFAULT '',
  at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subjects_user ON subjects(user_id);
CREATE INDEX IF NOT EXISTS idx_classes_user ON class_slots(user_id, day);
CREATE INDEX IF NOT EXISTS idx_tasks_user_due ON tasks(user_id, due);
CREATE INDEX IF NOT EXISTS idx_exams_user_date ON exams(user_id, date);
CREATE INDEX IF NOT EXISTS idx_topics_exam ON exam_topics(exam_id, position);
CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON study_sessions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_assessments_user_date ON assessments(user_id, date);
CREATE INDEX IF NOT EXISTS idx_plan_user_date ON plan_blocks(user_id, date);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at);
`;

/** Open (or create) the database. Pass ':memory:' for tests. */
export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}

const depth = new WeakMap<DB, number>();
/** Run fn inside a transaction (rolled back if it throws). Nested calls become savepoints. */
export function tx<T>(db: DB, fn: () => T): T {
  const d = depth.get(db) ?? 0;
  const name = `sp${d}`;
  db.exec(d === 0 ? 'BEGIN' : `SAVEPOINT ${name}`);
  depth.set(db, d + 1);
  try {
    const out = fn();
    db.exec(d === 0 ? 'COMMIT' : `RELEASE ${name}`);
    return out;
  } catch (e) {
    db.exec(d === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
    throw e;
  } finally {
    depth.set(db, d);
  }
}

export function audit(db: DB, userId: string | null, action: string, detail = '', ip = '') {
  db.prepare('INSERT INTO audit_log (user_id, action, detail, ip, at) VALUES (?, ?, ?, ?, ?)').run(userId, action, detail.slice(0, 300), ip, Date.now());
}
