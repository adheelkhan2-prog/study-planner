import { easterSunday, holidaysBetween, publicHoliday } from '../holidays';

describe('South African public holidays', () => {
  it('works out Easter', () => {
    expect(easterSunday(2025)).toBe('2025-04-20');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
  });
  it('names fixed and Easter-based holidays', () => {
    expect(publicHoliday('2026-04-27')).toBe('Freedom Day');
    expect(publicHoliday('2026-06-16')).toBe('Youth Day');
    expect(publicHoliday('2026-12-16')).toBe('Day of Reconciliation');
    expect(publicHoliday('2026-04-03')).toBe('Good Friday');
    expect(publicHoliday('2026-04-06')).toBe('Family Day');
    expect(publicHoliday('2026-12-17')).toBeNull();
  });
  it('moves a Sunday holiday to Monday', () => {
    // 9 August 2026 is a Sunday.
    expect(publicHoliday('2026-08-10')).toBe("National Women's Day (observed)");
    // 27 April 2025 was a Sunday.
    expect(publicHoliday('2025-04-28')).toBe('Freedom Day (observed)');
  });
  it('lists 12 or more holidays a year in order', () => {
    const list = holidaysBetween('2026-01-01', '2026-12-31');
    expect(list.length).toBeGreaterThanOrEqual(12);
    expect(list[0]).toEqual({ date: '2026-01-01', name: "New Year's Day" });
    expect(list.map((h) => h.date)).toEqual([...list.map((h) => h.date)].sort());
  });
});
