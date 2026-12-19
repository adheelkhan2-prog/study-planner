import { emptyData, type Data, type Exam } from '../../shared/types';
import { plannedReminders } from '../notifications';

// Native modules replaced for Jest (jest.mock calls are hoisted above the imports).
jest.mock('expo-notifications', () => ({ AndroidImportance: { HIGH: 4 }, SchedulableTriggerInputTypes: { DATE: 'date', WEEKLY: 'weekly' } }));

const now = new Date(2026, 4, 4, 10, 0); // Mon 4 May 2026, 10:00
const exam = (p: Partial<Exam> = {}): Exam => ({ id: 'e', subjectId: null, title: 'DBMS test', date: '2026-05-08', time: '09:00', venue: 'Hall B', durationMin: 120, weight: 40, confidence: 3, topics: [{ id: 't', name: 'SQL', done: false }], reminders: [1440, 120], score: null, createdAt: 0, updatedAt: 0, ...p });

describe('plannedReminders', () => {
  it('schedules exam reminders at each chosen lead time', () => {
    const d: Data = { ...emptyData(), exams: [exam()] };
    d.prefs.notify.daily = false;
    const { once } = plannedReminders(d, now);
    expect(once.map((o) => o.when.toString())).toEqual([new Date(2026, 4, 7, 9, 0).toString(), new Date(2026, 4, 8, 7, 0).toString()]);
    expect(once[0].title).toContain('DBMS test in 1 day');
    expect(once[0].body).toContain('1 topic left');
  });
  it('skips marked exams, past reminders and switched-off kinds', () => {
    const d: Data = { ...emptyData(), exams: [exam({ score: 70 }), exam({ id: 'x', date: '2026-05-04', time: '11:00', reminders: [1440, 30] })] };
    d.prefs.notify.daily = false;
    const r = plannedReminders(d, now);
    expect(r.once).toHaveLength(1); // only the 10:30 one is still ahead
    d.prefs.notify.exams = false;
    expect(plannedReminders(d, now).once).toHaveLength(0);
  });
  it('maps weekly classes to the notification weekday (Sunday = 1) 10 minutes early', () => {
    const d: Data = { ...emptyData(), classes: [{ id: 'c', subjectId: null, title: 'Lab', kind: 'practical', day: 0, start: '08:00', end: '10:00', location: 'S4', updatedAt: 0 }] };
    const { weekly } = plannedReminders(d, now);
    expect(weekly).toEqual([expect.objectContaining({ weekday: 2, hour: 7, minute: 50, title: 'Lab in 10 min' })]);
  });
  it('adds a daily summary for the next 7 days and never more than 60 reminders', () => {
    const d: Data = { ...emptyData(), tasks: Array.from({ length: 80 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, subjectId: null, due: '2026-05-06', dueTime: '17:00', priority: 'medium' as const, estMinutes: 30, done: false, doneAt: null, notes: '', createdAt: 0, updatedAt: 0 })) };
    const { once } = plannedReminders(d, now);
    expect(once.length).toBe(60);
    const dailies = plannedReminders({ ...emptyData() }, now).once.filter((o) => o.title === 'Your study day');
    expect(dailies).toHaveLength(6); // today's 07:30 has passed
  });
  it('skips class reminders and class counts on South African public holidays', () => {
    const wed = new Date(2026, 3, 22, 10, 0); // Wed 22 Apr 2026; Mon 27 Apr is Freedom Day
    const d: Data = { ...emptyData(), classes: [{ id: 'c', subjectId: null, title: 'Lab', kind: 'practical', day: 0, start: '08:00', end: '10:00', location: 'S4', updatedAt: 0 }] };
    const r = plannedReminders(d, wed);
    expect(r.weekly).toHaveLength(0);
    const labs = r.once.filter((o) => o.title === 'Lab in 10 min').map((o) => o.when.toString());
    expect(labs).toEqual([new Date(2026, 4, 4, 7, 50).toString(), new Date(2026, 4, 11, 7, 50).toString()]); // not on 27 Apr
    const freedom = r.once.find((o) => o.when.getDate() === 27 && o.when.getMonth() === 3);
    expect(freedom?.title).toContain('Freedom Day');
    expect(freedom?.body).toContain('no classes');
    expect(freedom?.body).not.toMatch(/\d+ class/);
  });
  it('stays within 60 reminders in total, weekly ones included', () => {
    const classes = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, subjectId: null, title: `C${i}`, kind: 'lecture' as const, day: i % 5, start: '12:00', end: '13:00', location: '', updatedAt: 0 }));
    const tasks = Array.from({ length: 80 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, subjectId: null, due: '2026-05-06', dueTime: '17:00', priority: 'medium' as const, estMinutes: 30, done: false, doneAt: null, notes: '', createdAt: 0, updatedAt: 0 }));
    const r = plannedReminders({ ...emptyData(), classes, tasks }, now);
    expect(r.weekly.length).toBe(30);
    expect(r.weekly.length + r.once.length).toBeLessThanOrEqual(60);
  });
});
