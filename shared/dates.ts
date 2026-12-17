// Date helpers on local-time 'YYYY-MM-DD' keys and 'HH:MM' times. Weekdays: 0 = Monday .. 6 = Sunday.
import type { DateKey, HHMM } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const keyOf = (d: Date): DateKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = (now: Date = new Date()): DateKey => keyOf(now);
/** Midday of the day, so DST shifts never move the date. */
export const parseKey = (k: DateKey): Date => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
};
export const addDays = (k: DateKey, n: number): DateKey => {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return keyOf(d);
};
/** Whole days from a to b (b - a). */
export const daysBetween = (a: DateKey, b: DateKey): number => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000);
/** 0 = Monday .. 6 = Sunday */
export const weekdayOf = (k: DateKey): number => (parseKey(k).getDay() + 6) % 7;
export const weekStart = (k: DateKey): DateKey => addDays(k, -weekdayOf(k));

export const toMin = (t: HHMM): number => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
export const fromMin = (m: number): HHMM => {
  const c = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)));
  return `${pad(Math.floor(c / 60))}:${pad(c % 60)}`;
};
export const nowHHMM = (now: Date = new Date()): HHMM => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

export const isDateKey = (s: unknown): s is DateKey => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) && keyOf(parseKey(s)) === s;
export const isHHMM = (s: unknown): s is HHMM => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** "Mon 12 Jan" */
export const fmtDate = (k: DateKey): string => {
  const d = parseKey(k);
  return `${DAY_SHORT[weekdayOf(k)]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
/** "Today", "Tomorrow", "Yesterday", "in 5 days", "3 days ago" */
export const relDay = (k: DateKey, today: DateKey): string => {
  const n = daysBetween(today, k);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return DAY_LONG[weekdayOf(k)];
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
};
/** "3:05 PM" */
export const fmtTime = (t: HHMM): string => {
  const m = toMin(t);
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m % 60)} ${h >= 12 ? 'PM' : 'AM'}`;
};
/** "1h 30m", "45m" */
export const fmtMinutes = (min: number): string => {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`;
};
export const timeOfDay = (t: HHMM): 'morning' | 'afternoon' | 'evening' | 'night' => {
  const m = toMin(t);
  if (m >= 5 * 60 && m < 12 * 60) return 'morning';
  if (m >= 12 * 60 && m < 17 * 60) return 'afternoon';
  if (m >= 17 * 60 && m < 21 * 60) return 'evening';
  return 'night';
};
