// Example data for the web demo, screenshots and the server's demo account: one semester of a
// 3rd-year ICT student, with dates relative to today so it always looks current.
import { addDays, todayKey, weekdayOf } from './dates';
import { uuid } from './id';
import type { Assessment, ClassSlot, Data, Exam, Note, PlanBlock, StudySession, Subject, Task } from './types';
import { DEFAULT_PREFS } from './types';
import { generateSchedule } from './ai/scheduler';

export function sampleData(now: Date = new Date()): Data {
  const today = todayKey(now);
  const t = now.getTime();
  const S = (name: string, code: string, color: string, difficulty: number, targetHours: number): Subject => ({ id: uuid(), name, code, color, difficulty, targetHours, updatedAt: t });
  const mob = S('Mobile Development', 'PBDV301', '#6C5CE7', 4, 5);
  const db = S('Databases', 'DBMS301', '#00A3A3', 3, 3);
  const se = S('Software Engineering', 'SENG301', '#E67E22', 3, 3);
  const net = S('Networks', 'NETW301', '#2E86DE', 4, 4);
  const maths = S('Statistics', 'STAT201', '#D63A6A', 5, 4);
  const subjects = [mob, db, se, net, maths];

  const C = (s: Subject, kind: ClassSlot['kind'], day: number, start: string, end: string, location: string): ClassSlot => ({ id: uuid(), subjectId: s.id, title: '', kind, day, start, end, location, updatedAt: t });
  const classes = [
    C(mob, 'lecture', 0, '08:00', '09:45', 'ML Sultan S4'),
    C(db, 'lecture', 0, '11:00', '12:45', 'Steve Biko B201'),
    C(net, 'lecture', 1, '09:00', '10:45', 'ML Sultan S2'),
    C(maths, 'tutorial', 1, '13:00', '14:00', 'Ritson R12'),
    C(se, 'lecture', 2, '08:00', '09:45', 'Steve Biko B105'),
    C(mob, 'practical', 2, '14:00', '16:00', 'IT Lab 3'),
    C(maths, 'lecture', 3, '10:00', '11:45', 'Ritson R1'),
    C(db, 'practical', 3, '14:00', '16:00', 'IT Lab 1'),
    C(net, 'practical', 4, '09:00', '11:00', 'Cisco Lab'),
    C(se, 'tutorial', 4, '12:00', '13:00', 'Steve Biko B105'),
  ];

  const T = (title: string, s: Subject | null, dueIn: number | null, priority: Task['priority'], est: number, done = false, doneLate = 0, dueTime: string | null = null): Task => ({
    id: uuid(),
    title,
    subjectId: s?.id ?? null,
    due: dueIn == null ? null : addDays(today, dueIn),
    dueTime,
    priority,
    estMinutes: est,
    done,
    doneAt: done ? new Date(addDays(today, (dueIn ?? 0) + doneLate).replace(/-/g, '/') + ' 18:00').getTime() : null,
    notes: '',
    createdAt: t - 86400000 * 14,
    updatedAt: t,
  });
  const tasks = [
    T('Sprint 3 review: demo the study planner', mob, 2, 'high', 120, false, 0, '10:00'),
    T('ERD and normalisation report', db, 4, 'high', 180, false, 0, '23:59'),
    T('Statistics tutorial 6 (hypothesis tests)', maths, 1, 'medium', 60),
    T('Read chapter 7: Agile estimation', se, 5, 'low', 45),
    T('Subnetting practice set', net, -1, 'medium', 60),
    T('Write unit tests for the scheduler', mob, 6, 'medium', 90),
    T('Book consultation with lecturer', null, 3, 'low', 15),
    T('Lab 4: SQL joins', db, -6, 'medium', 90, true, 0),
    T('Use-case diagrams', se, -9, 'high', 120, true, 1),
    T('Packet Tracer lab 3', net, -4, 'medium', 60, true, 0),
    T('Probability worksheet', maths, -11, 'medium', 60, true, -1),
    T('Wireframes for the planner', mob, -13, 'high', 120, true, 0),
    T('Sprint 2 retrospective notes', mob, -7, 'low', 30, true, 0),
  ];

  const E = (title: string, s: Subject, inDays: number, time: string, venue: string, weight: number, confidence: number, topics: [string, boolean][]): Exam => ({
    id: uuid(),
    subjectId: s.id,
    title,
    date: addDays(today, inDays),
    time,
    venue,
    durationMin: 120,
    weight,
    confidence,
    topics: topics.map(([name, done]) => ({ id: uuid(), name, done })),
    reminders: [60 * 24 * 7, 60 * 24, 120],
    score: null,
    createdAt: t,
    updatedAt: t,
  });
  const exams = [
    E('Statistics Test 2', maths, 4, '09:00', 'Ritson Hall', 25, 2, [['Hypothesis testing', true], ['Confidence intervals', false], ['Chi-square', false], ['Regression', false]]),
    E('Networks Semester Exam', net, 11, '13:30', 'Exam Venue 2', 60, 3, [['OSI & TCP/IP', true], ['Subnetting', true], ['Routing protocols', false], ['VLANs', false], ['Security', false]]),
    E('Databases Practical Test', db, 16, '14:00', 'IT Lab 1', 30, 4, [['SQL joins', true], ['Normalisation', true], ['Transactions', false]]),
  ];

  const A = (s: Subject, title: string, kind: Assessment['kind'], ago: number, score: number, weight: number): Assessment => ({ id: uuid(), subjectId: s.id, title, kind, date: addDays(today, -ago), score, weight, updatedAt: t });
  const assessments = [
    A(mob, 'Project 1', 'project', 40, 72, 20),
    A(mob, 'Theory test 1', 'test', 26, 68, 15),
    A(db, 'Test 1', 'test', 33, 81, 20),
    A(db, 'Assignment 1', 'assignment', 18, 77, 10),
    A(se, 'Test 1', 'test', 30, 64, 20),
    A(se, 'Use-case assignment', 'assignment', 9, 70, 10),
    A(net, 'Test 1', 'test', 29, 58, 20),
    A(net, 'Packet Tracer lab', 'assignment', 12, 66, 10),
    A(maths, 'Test 1', 'test', 35, 47, 25),
    A(maths, 'Quiz 3', 'quiz', 14, 55, 5),
  ];

  // Four weeks of study sessions with a realistic, improving pattern.
  const sessions: StudySession[] = [];
  const plan: Array<[Subject, string, number, number]> = [
    [mob, '19:00', 60, 4], [db, '20:15', 45, 4], [maths, '18:30', 50, 3], [net, '07:00', 40, 5], [se, '15:00', 45, 3], [mob, '08:00', 90, 5], [maths, '10:00', 60, 4],
  ];
  for (let back = 27; back >= 0; back--) {
    const d = addDays(today, -back);
    const wd = weekdayOf(d);
    if (back === 0 && now.getHours() < 12) continue;
    if ((back * 7) % 5 === 3) continue; // a few rest days
    const [s, start, min, focus] = plan[wd];
    const grow = back < 10 ? 1.25 : 1;
    sessions.push({ id: uuid(), subjectId: s.id, taskId: null, date: d, start, minutes: Math.round(min * grow), focus: Math.max(1, Math.min(5, focus - (back % 4 === 0 ? 1 : 0))), source: back % 3 ? 'timer' : 'manual', createdAt: t, updatedAt: t });
    if (wd < 5 && back % 2 === 0) {
      const extra = subjects[(back + wd) % subjects.length];
      sessions.push({ id: uuid(), subjectId: extra.id, taskId: null, date: d, start: '21:00', minutes: 30, focus: 3, source: 'timer', createdAt: t, updatedAt: t });
    }
  }

  const N = (s: Subject | null, title: string, body: string, tags: string[], pinned = false, ago = 1): Note => ({ id: uuid(), subjectId: s?.id ?? null, title, body, pinned, tags, createdAt: t - ago * 86400000, updatedAt: t - ago * 86400000 });
  const notes = [
    N(db, 'Normalisation cheat sheet', `Normalisation is the process of organising tables to reduce redundancy and avoid update anomalies.
1NF: every column holds atomic values and there are no repeating groups.
2NF: in 1NF and every non-key attribute depends on the whole primary key.
3NF: in 2NF and no non-key attribute depends on another non-key attribute (no transitive dependencies).
BCNF: every determinant is a candidate key.
A functional dependency is a relationship where one attribute uniquely determines another.
Denormalisation is sometimes used for read performance, at the cost of redundancy.`, ['exam', 'theory'], true, 2),
    N(net, 'Subnetting steps', `Subnetting splits one network into smaller networks to use addresses efficiently.
CIDR: the /n suffix is the number of network bits in the mask.
Hosts per subnet = 2^(host bits) - 2, because the network and broadcast addresses can't be used.
Step 1 - find how many subnets you need. Step 2 - borrow enough host bits. Step 3 - work out the block size (256 minus the interesting octet of the mask).
A default gateway is the router interface that hosts use to reach other networks.`, ['practice'], false, 4),
    N(mob, 'Expo Router notes', `Expo Router uses file-based routing: every file in the app folder becomes a screen.
Tabs live in a (tabs) group with their own _layout file.
A dynamic route like note/[id].tsx reads its id with useLocalSearchParams.
AsyncStorage keeps app data on the device; SecureStore encrypts small secrets like tokens.
Remember to request notification permission before scheduling reminders on Android 13 and later.`, ['react-native'], false, 6),
    N(maths, 'Hypothesis testing', `A null hypothesis (H0) is the claim of no effect that we try to find evidence against.
The p-value is the probability of seeing data at least this extreme if H0 is true.
If p < alpha (usually 0.05) we reject H0.
A Type I error is rejecting a true null hypothesis. A Type II error is failing to reject a false one.
Steps: state hypotheses - choose alpha - compute the test statistic - find the p-value - conclude in context.`, ['exam'], true, 3),
    N(se, 'Scrum roles', `Product Owner: owns the product backlog and maximises value.
Scrum Master: coaches the team and removes impediments.
Developers: build a usable increment every sprint.
Sprint review: inspect the increment with stakeholders. Retrospective: improve how the team works.`, ['agile'], false, 8),
  ];

  const plannedBlocks: PlanBlock[] = [];
  return { subjects, classes, tasks, exams, notes, sessions, assessments, plan: plannedBlocks, prefs: { ...DEFAULT_PREFS, displayName: 'Thandi', institution: 'Durban University of Technology', weeklyGoalHours: 14, updatedAt: t } };
}

/** The example semester plus a week of AI-planned study blocks (used by the demo and "Try example"). */
export function exampleSemester(now: Date = new Date()): Data {
  const data = sampleData(now);
  return { ...data, plan: generateSchedule(data, { from: todayKey(now), days: 7, now }).blocks };
}
