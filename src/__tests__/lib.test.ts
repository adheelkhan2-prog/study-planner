import { emptyData } from '../../shared/types';
import { agendaFor, examCountdown, recordFromQuickAdd, taskTone, weightedAverage } from '../lib';

// Native modules replaced for Jest (jest.mock calls are hoisted above the imports).
jest.mock('expo-router', () => ({ router: { canGoBack: () => false, back: jest.fn(), replace: jest.fn() } }));

describe('screen helpers', () => {
  it('colours tasks by urgency', () => {
    const t = { id: 'a', title: 'x', subjectId: null, dueTime: null, priority: 'medium' as const, estMinutes: 30, done: false, doneAt: null, notes: '', createdAt: 0, updatedAt: 0 };
    expect(taskTone({ ...t, due: '2026-05-01' }, '2026-05-04')).toBe('bad');
    expect(taskTone({ ...t, due: '2026-05-04' }, '2026-05-04')).toBe('warn');
    expect(taskTone({ ...t, due: '2026-05-06' }, '2026-05-04')).toBe('accent');
    expect(taskTone({ ...t, due: null }, '2026-05-04')).toBe('neutral');
    expect(taskTone({ ...t, due: '2026-05-01', done: true }, '2026-05-04')).toBe('good');
  });
  it('counts down to exams', () => {
    const e = { date: '2026-05-10' } as Parameters<typeof examCountdown>[0];
    expect(examCountdown(e, '2026-05-10')).toBe('Today');
    expect(examCountdown(e, '2026-05-09')).toBe('Tomorrow');
    expect(examCountdown(e, '2026-05-01')).toBe('9 days');
  });
  it('builds a day agenda in time order', () => {
    const d = emptyData();
    d.classes.push({ id: 'c', subjectId: null, title: 'Lecture', kind: 'lecture', day: 0, start: '10:00', end: '11:00', location: '', updatedAt: 0 });
    d.plan.push({ id: 'p', date: '2026-05-04', start: '08:00', end: '09:00', subjectId: null, kind: 'study', taskId: null, examId: null, title: 'Study', reason: '', done: false, updatedAt: 0 });
    expect(agendaFor(d, '2026-05-04').map((a) => a.kind)).toEqual(['study', 'class']);
    expect(agendaFor(d, '2026-05-05')).toEqual([]);
  });
  it('weights marks', () => {
    const a = (score: number, weight: number) => ({ id: 'x', subjectId: null, title: '', kind: 'test' as const, date: '2026-01-01', score, weight, updatedAt: 0 });
    expect(weightedAverage([])).toBeNull();
    expect(weightedAverage([a(80, 30), a(50, 10)])).toBeCloseTo(72.5);
  });
  it('turns a quick-add into a task or an exam', () => {
    const base = { title: 'Essay', due: '2026-05-08', dueTime: '17:00', priority: 'high' as const, estMinutes: 120, subjectId: null, understood: [] };
    const t = recordFromQuickAdd({ ...base, kind: 'task' }, 5);
    expect(t.collection).toBe('tasks');
    expect(t.record).toMatchObject({ title: 'Essay', due: '2026-05-08', priority: 'high', estMinutes: 120, done: false, createdAt: 5 });
    const e = recordFromQuickAdd({ ...base, kind: 'exam' }, 5);
    expect(e.collection).toBe('exams');
    expect(e.record).toMatchObject({ title: 'Essay', date: '2026-05-08', time: '17:00', score: null });
  });
});
