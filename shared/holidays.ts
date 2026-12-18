// South African public holidays (Public Holidays Act 36 of 1994). When a holiday falls on a Sunday,
// the Monday after it is a public holiday too. Good Friday and Family Day follow Easter.
// Classes don't run on these days, so the timetable, today's agenda and the AI planner skip them.
import { addDays, keyOf } from './dates';
import type { DateKey } from './types';

const FIXED: [number, number, string][] = [
  [1, 1, "New Year's Day"],
  [3, 21, 'Human Rights Day'],
  [4, 27, 'Freedom Day'],
  [5, 1, "Workers' Day"],
  [6, 16, 'Youth Day'],
  [8, 9, "National Women's Day"],
  [9, 24, 'Heritage Day'],
  [12, 16, 'Day of Reconciliation'],
  [12, 25, 'Christmas Day'],
  [12, 26, 'Day of Goodwill'],
];

/** Easter Sunday (Gregorian), anonymous computus. */
export function easterSunday(year: number): DateKey {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return keyOf(new Date(year, month - 1, day, 12));
}

const cache = new Map<number, Map<DateKey, string>>();

/** Every public holiday in a year, keyed by date (observed Mondays included). */
export function holidaysIn(year: number): Map<DateKey, string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const out = new Map<DateKey, string>();
  const easter = easterSunday(year);
  const all: [DateKey, string][] = [...FIXED.map(([m, d, n]) => [keyOf(new Date(year, m - 1, d, 12)), n] as [DateKey, string]), [addDays(easter, -2), 'Good Friday'], [addDays(easter, 1), 'Family Day']];
  for (const [k, n] of all) out.set(k, n);
  for (const [k, n] of all) {
    if (new Date(k.replace(/-/g, '/')).getDay() === 0) {
      const mon = addDays(k, 1);
      if (!out.has(mon)) out.set(mon, `${n} (observed)`);
    }
  }
  cache.set(year, out);
  return out;
}

/** The holiday's name, or null on an ordinary day. */
export const publicHoliday = (k: DateKey): string | null => holidaysIn(Number(k.slice(0, 4))).get(k) ?? null;

/** Holidays from `from` to `to` inclusive, in date order. */
export function holidaysBetween(from: DateKey, to: DateKey): { date: DateKey; name: string }[] {
  const out: { date: DateKey; name: string }[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) for (const [date, name] of holidaysIn(y)) if (date >= from && date <= to) out.push({ date, name });
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
