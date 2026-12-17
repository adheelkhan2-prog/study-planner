import { uuid } from '../id';
import { passwordProblem, validateClass, validateExam, validateNote, validatePrefs, validateTask } from '../validate';

describe('validation', () => {
  it('accepts and cleans a task', () => {
    const r = validateTask({ id: uuid(), title: '  <b>Essay</b>  ', due: '2026-03-01', priority: 'high' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ title: 'bEssay/b', priority: 'high', estMinutes: 60, done: false });
  });
  it('rejects bad fields with messages', () => {
    const r = validateTask({ id: 'nope', title: '', due: '2026-02-30', priority: 'urgent' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['due', 'id', 'priority', 'title']);
  });
  it('checks class times', () => {
    const r = validateClass({ id: uuid(), title: 'Lab', day: 2, start: '10:00', end: '09:00' });
    expect(!r.ok && r.errors.end).toBeTruthy();
  });
  it('validates exam topics and reminders', () => {
    const r = validateExam({ id: uuid(), title: 'Final', date: '2026-06-01', topics: [{ id: uuid(), name: 'Joins' }], reminders: [60, 1440, 60, -5] });
    expect(r.ok && r.value.reminders).toEqual([1440, 60]);
  });
  it('needs a title or body for a note', () => {
    expect(validateNote({ id: uuid() }).ok).toBe(false);
    expect(validateNote({ id: uuid(), body: 'x < y' }).ok).toBe(true);
  });
  it('keeps prefs sane', () => {
    const r = validatePrefs({ dayStart: '20:00', dayEnd: '20:30', studyDays: [] });
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(['dayEnd', 'studyDays']);
  });
  it('checks passwords', () => {
    expect(passwordProblem('short1')).toBeTruthy();
    expect(passwordProblem('longenough')).toBeTruthy();
    expect(passwordProblem('longenough1')).toBeNull();
  });
});
