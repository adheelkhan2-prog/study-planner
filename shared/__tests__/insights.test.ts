import { addDays } from '../dates';
import { computeInsights, fitGradeModel } from '../ai/insights';
import { linearFit } from '../ai/regression';
import { sampleData } from '../sample';
import { emptyData } from '../types';
import { uuid } from '../id';

const NOW = new Date(2026, 2, 4, 15, 0); // Wed

describe('linearFit', () => {
  it('fits a perfect line', () => {
    const f = linearFit([0, 1, 2, 3], [1, 3, 5, 7])!;
    expect(f.slope).toBeCloseTo(2);
    expect(f.intercept).toBeCloseTo(1);
    expect(f.r2).toBeCloseTo(1);
  });
  it('needs different x values', () => {
    expect(linearFit([1, 1], [2, 3])).toBeNull();
  });
});

describe('computeInsights', () => {
  it('works on empty data and suggests logging', () => {
    const r = computeInsights(emptyData(), NOW);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.insights[0].id).toBe('start');
    expect(r.daily).toHaveLength(28);
  });

  it('measures streak, week minutes, overdue and risk from sample data', () => {
    const d = sampleData(NOW);
    const r = computeInsights(d, NOW);
    expect(r.minutesThisWeek).toBeGreaterThan(0);
    expect(r.overdue).toBe(1);
    expect(r.subjects.find((s) => s.name === 'Statistics')!.risk).not.toBe('low');
    expect(r.forecasts.length).toBe(3);
    for (const f of r.forecasts) {
      expect(f.predicted).toBeGreaterThanOrEqual(5);
      expect(f.low).toBeLessThanOrEqual(f.predicted);
      expect(f.high).toBeGreaterThanOrEqual(f.predicted);
    }
    expect(r.bestTime).not.toBeNull();
  });

  it('learns that more study goes with higher marks', () => {
    const d = emptyData();
    const s = uuid();
    d.subjects.push({ id: s, name: 'X', code: '', color: '#000000', difficulty: 3, targetHours: 2, updatedAt: 0 });
    const hours = [1, 3, 5, 8];
    hours.forEach((h, i) => {
      const date = addDays('2026-01-01', i * 20);
      d.assessments.push({ id: uuid(), subjectId: s, title: 't', kind: 'test', date, score: 40 + h * 6, weight: 10, updatedAt: 0 });
      d.sessions.push({ id: uuid(), subjectId: s, taskId: null, date: addDays(date, -3), start: '10:00', minutes: h * 60, focus: 4, source: 'manual', createdAt: 0, updatedAt: 0 });
    });
    const f = fitGradeModel(d)!;
    expect(f.slope).toBeCloseTo(6, 0);
  });

  it('flags last-minute habits', () => {
    const d = emptyData();
    for (let i = 0; i < 4; i++)
      d.tasks.push({ id: uuid(), title: 't', subjectId: null, due: '2026-02-20', dueTime: null, priority: 'medium', estMinutes: 30, done: true, doneAt: new Date(2026, 1, 21, 12).getTime(), notes: '', createdAt: 0, updatedAt: 0 });
    expect(computeInsights(d, NOW).insights.map((i) => i.id)).toContain('procrastination');
  });
});
