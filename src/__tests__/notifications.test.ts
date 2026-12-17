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
});
