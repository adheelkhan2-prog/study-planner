import { addDays, toMin, weekdayOf } from '../dates';
import { examNeedMinutes, freeWindows, generateSchedule } from '../ai/scheduler';
import { sampleData } from '../sample';
import { emptyData, type Data } from '../types';
import { uuid } from '../id';

// A fixed Monday morning so tests don't depend on the clock.
const NOW = new Date(2026, 2, 2, 7, 0); // Mon 2 Mar 2026, 07:00
const TODAY = '2026-03-02';

function withSubject(): Data {
  const d = emptyData();
  d.subjects.push({ id: uuid(), name: 'Maths', code: 'MAT1', color: '#6C5CE7', difficulty: 4, targetHours: 0, updatedAt: 0 });
  return d;
}

describe('freeWindows', () => {
  it('removes classes (with a buffer) from the study day', () => {
    const d = withSubject();
    d.prefs.dayStart = '08:00';
    d.prefs.dayEnd = '18:00';
    d.classes.push({ id: uuid(), subjectId: d.subjects[0].id, title: '', kind: 'lecture', day: 0, start: '10:00', end: '12:00', location: '', updatedAt: 0 });
    expect(freeWindows(d, TODAY, null)).toEqual([
      [480, 590],
      [730, 1080],
    ]);
  });
  it('starts after "earliest" on today', () => {
    const d = withSubject();
    expect(freeWindows(d, TODAY, 13 * 60 + 2)[0][0]).toBe(13 * 60 + 5);
  });
});

describe('generateSchedule', () => {
  it('plans nothing without demand and says why', () => {
    const r = generateSchedule(withSubject(), { now: NOW });
    expect(r.blocks).toHaveLength(0);
    expect(r.summary).toMatch(/Nothing to plan/);
  });

  it('schedules a task before its due date and never in a class', () => {
    const d = withSubject();
    d.classes.push({ id: uuid(), subjectId: d.subjects[0].id, title: '', kind: 'lecture', day: 0, start: '08:00', end: '13:00', location: '', updatedAt: 0 });
    d.tasks.push({ id: uuid(), title: 'Assignment', subjectId: d.subjects[0].id, due: addDays(TODAY, 2), dueTime: null, priority: 'high', estMinutes: 150, done: false, doneAt: null, notes: '', createdAt: 0, updatedAt: 0 });
    const r = generateSchedule(d, { now: NOW });
    const mins = r.blocks.filter((b) => b.taskId).reduce((a, b) => a + toMin(b.end) - toMin(b.start), 0);
    expect(mins).toBeGreaterThanOrEqual(150);
    for (const b of r.blocks) {
      expect(b.date <= addDays(TODAY, 2)).toBe(true);
      if (weekdayOf(b.date) === 0) expect(toMin(b.start) >= 13 * 60 + 10 || toMin(b.end) <= 8 * 60 - 10).toBe(true);
    }
    expect(r.shortfalls).toHaveLength(0);
  });

  it('adds spaced reviews before an exam and reports work that cannot fit', () => {
    const d = withSubject();
    d.prefs.maxDailyMinutes = 60;
    d.prefs.weeklyGoalHours = 7;
    d.exams.push({ id: uuid(), subjectId: d.subjects[0].id, title: 'Maths exam', date: addDays(TODAY, 8), time: '09:00', venue: '', durationMin: 120, weight: 60, confidence: 1, topics: [], reminders: [], score: null, createdAt: 0, updatedAt: 0 });
    const r = generateSchedule(d, { now: NOW, days: 8 });
    const reviews = r.blocks.filter((b) => b.kind === 'review').map((b) => b.date);
    expect(reviews).toEqual(expect.arrayContaining([addDays(TODAY, 7), addDays(TODAY, 5), addDays(TODAY, 1)]));
    expect(r.blocks.every((b) => b.date < addDays(TODAY, 8))).toBe(true);
    expect(r.shortfalls[0]?.title).toBe('Maths exam');
  });

  it('respects study days and the daily maximum', () => {
    const d = sampleData(NOW);
    d.prefs.studyDays = [0, 2, 4];
    d.prefs.maxDailyMinutes = 120;
    const r = generateSchedule(d, { now: NOW, days: 7 });
    for (const b of r.blocks) expect([0, 2, 4]).toContain(weekdayOf(b.date));
    for (const m of Object.values(r.perDay)) expect(m).toBeLessThanOrEqual(120);
  });

  it('interleaves subjects instead of repeating one all day', () => {
    const r = generateSchedule(sampleData(NOW), { now: NOW, days: 7 });
    expect(r.blocks.length).toBeGreaterThan(5);
    const byDay = new Map<string, (string | null)[]>();
    for (const b of r.blocks) byDay.set(b.date, [...(byDay.get(b.date) ?? []), b.subjectId]);
    const days = [...byDay.values()].filter((s) => s.length >= 3);
    expect(days.some((s) => new Set(s).size > 1)).toBe(true);
  });

  it('needs more prep for hard exams you feel unready for', () => {
    const base = { id: 'x', subjectId: null, title: 'E', date: TODAY, time: null, venue: '', durationMin: 120, weight: 50, topics: [], reminders: [], score: null, createdAt: 0, updatedAt: 0 };
    expect(examNeedMinutes({ ...base, confidence: 1 }, undefined)).toBeGreaterThan(examNeedMinutes({ ...base, confidence: 5 }, undefined));
  });
});
