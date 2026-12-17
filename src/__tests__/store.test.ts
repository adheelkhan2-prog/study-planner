import { sampleData } from '../../shared/sample';
import { DEFAULT_PREFS } from '../../shared/types';
import { migrate } from '../store';

describe('migrate (loading saved state)', () => {
  it('turns nothing into a clean default state', () => {
    const s = migrate(null);
    expect(s.onboarded).toBe(false);
    expect(s.theme).toBe('system');
    expect(s.data.subjects).toEqual([]);
    expect(s.data.prefs).toEqual(DEFAULT_PREFS);
  });
  it('mends damaged fields instead of throwing data away', () => {
    const s = migrate({ onboarded: true, theme: 'neon', data: { subjects: 'oops', exams: [{ id: 'e', title: 'x', topics: null }], prefs: { weeklyGoalHours: 9, notify: { exams: false } } }, chat: Array(100).fill({ id: 'c', role: 'user', text: 'hi' }) });
    expect(s.onboarded).toBe(true);
    expect(s.theme).toBe('system');
    expect(s.data.subjects).toEqual([]);
    expect(s.data.exams[0].topics).toEqual([]);
    expect(s.data.exams[0].reminders).toEqual([]);
    expect(s.data.prefs.weeklyGoalHours).toBe(9);
    expect(s.data.prefs.notify).toEqual({ ...DEFAULT_PREFS.notify, exams: false });
    expect(s.chat).toHaveLength(60);
  });
  it('drops an account without a server address', () => {
    expect(migrate({ account: { user: { id: 'u' } } }).account).toBeNull();
  });
  it('keeps a full sample semester intact', () => {
    const data = sampleData(new Date(2026, 2, 10, 9));
    const s = migrate({ data, onboarded: true });
    expect(s.data).toEqual(data);
  });
});
