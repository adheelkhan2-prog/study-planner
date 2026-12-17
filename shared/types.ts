// The data model shared by the mobile app (local mode) and the REST API (server mode).
// Every record carries a client-made `id` (UUID), so the same record can be created offline on the
// phone and later upserted on the server with PUT (idempotent).

export type ID = string;
/** 'YYYY-MM-DD' in the user's local time. */
export type DateKey = string;
/** 'HH:MM', 24 h. */
export type HHMM = string;

export type Priority = 'low' | 'medium' | 'high';
export type ClassKind = 'lecture' | 'tutorial' | 'practical' | 'study' | 'other';
export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';
export type AssessmentKind = 'test' | 'assignment' | 'exam' | 'quiz' | 'project';
export type SessionSource = 'timer' | 'manual' | 'plan';
export type PlanKind = 'study' | 'review' | 'task';

export interface Subject {
  id: ID;
  name: string;
  code: string;
  color: string;
  /** 1 (easy) .. 5 (hard): how much effort this subject takes you. */
  difficulty: number;
  /** Study hours a week you aim for outside class. */
  targetHours: number;
  updatedAt: number;
}

/** A weekly timetable slot. day: 0 = Monday .. 6 = Sunday. */
export interface ClassSlot {
  id: ID;
  subjectId: ID | null;
  title: string;
  kind: ClassKind;
  day: number;
  start: HHMM;
  end: HHMM;
  location: string;
  updatedAt: number;
}

export interface Task {
  id: ID;
  title: string;
  subjectId: ID | null;
  due: DateKey | null;
  dueTime: HHMM | null;
  priority: Priority;
  estMinutes: number;
  done: boolean;
  doneAt: number | null;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExamTopic {
  id: ID;
  name: string;
  done: boolean;
}

export interface Exam {
  id: ID;
  subjectId: ID | null;
  title: string;
  date: DateKey;
  time: HHMM | null;
  venue: string;
  durationMin: number;
  /** Share of the final mark, 0..100. */
  weight: number;
  /** How ready you feel, 1..5. */
  confidence: number;
  topics: ExamTopic[];
  /** Reminders, in minutes before the exam starts. */
  reminders: number[];
  /** Your result in %, once you have it. */
  score: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface Note {
  id: ID;
  subjectId: ID | null;
  title: string;
  body: string;
  pinned: boolean;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface StudySession {
  id: ID;
  subjectId: ID | null;
  taskId: ID | null;
  date: DateKey;
  start: HHMM;
  minutes: number;
  /** How focused you felt, 1..5 (null when not rated). */
  focus: number | null;
  source: SessionSource;
  createdAt: number;
  updatedAt: number;
}

/** A mark you got: tests, assignments, exams. score is a percentage. */
export interface Assessment {
  id: ID;
  subjectId: ID | null;
  title: string;
  kind: AssessmentKind;
  date: DateKey;
  score: number;
  weight: number;
  updatedAt: number;
}

/** A study block made by the AI schedule generator (or added by hand). */
export interface PlanBlock {
  id: ID;
  date: DateKey;
  start: HHMM;
  end: HHMM;
  subjectId: ID | null;
  kind: PlanKind;
  taskId: ID | null;
  examId: ID | null;
  title: string;
  reason: string;
  done: boolean;
  updatedAt: number;
}

export interface NotifyPrefs {
  exams: boolean;
  tasks: boolean;
  classes: boolean;
  plan: boolean;
  daily: boolean;
}

export interface Prefs {
  displayName: string;
  institution: string;
  weeklyGoalHours: number;
  sessionMinutes: number;
  breakMinutes: number;
  maxDailyMinutes: number;
  dayStart: HHMM;
  dayEnd: HHMM;
  preferred: TimeOfDay[];
  /** 0 = Monday .. 6 = Sunday */
  studyDays: number[];
  notify: NotifyPrefs;
  dailyTime: HHMM;
  updatedAt: number;
}

export interface Data {
  subjects: Subject[];
  classes: ClassSlot[];
  tasks: Task[];
  exams: Exam[];
  notes: Note[];
  sessions: StudySession[];
  assessments: Assessment[];
  plan: PlanBlock[];
  prefs: Prefs;
}

export const COLLECTIONS = ['subjects', 'classes', 'tasks', 'exams', 'notes', 'sessions', 'assessments', 'plan'] as const;
export type Collection = (typeof COLLECTIONS)[number];
export type RecordOf<C extends Collection> = Data[C][number];

export const DEFAULT_PREFS: Prefs = {
  displayName: '',
  institution: '',
  weeklyGoalHours: 15,
  sessionMinutes: 50,
  breakMinutes: 10,
  maxDailyMinutes: 240,
  dayStart: '08:00',
  dayEnd: '21:00',
  preferred: ['morning', 'evening'],
  studyDays: [0, 1, 2, 3, 4, 5, 6],
  notify: { exams: true, tasks: true, classes: true, plan: true, daily: true },
  dailyTime: '07:30',
  updatedAt: 0,
};

export const emptyData = (): Data => ({
  subjects: [],
  classes: [],
  tasks: [],
  exams: [],
  notes: [],
  sessions: [],
  assessments: [],
  plan: [],
  prefs: { ...DEFAULT_PREFS, notify: { ...DEFAULT_PREFS.notify } },
});

export type Role = 'student' | 'admin';
export interface User {
  id: ID;
  email: string;
  name: string;
  role: Role;
  createdAt: number;
}

/** Subject colours (all readable with white text, distinct for colour-blind users in pairs). */
export const SUBJECT_COLORS = ['#6C5CE7', '#00A3A3', '#E67E22', '#D63A6A', '#2E86DE', '#27AE60', '#B7950B', '#8E44AD', '#C0392B', '#16A085'];
