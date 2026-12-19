// Local reminders (no server needed): exams (at each reminder offset), tasks (morning of the due date
// and an hour before a due time), classes (weekly, 10 minutes before), study blocks from the AI plan,
// and a daily summary. The schedule is rebuilt whenever the data changes; only the next ~60 one-off
// reminders are kept (phones cap how many an app may hold).
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, fmtTime, parseKey, toMin, todayKey, weekdayOf } from '../shared/dates';
import { publicHoliday } from '../shared/holidays';
import type { Data } from '../shared/types';

const CHANNEL = 'reminders';
const isWeb = Platform.OS === 'web';

export async function setupNotifications(): Promise<boolean> {
  if (isWeb) return false;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Study reminders', importance: AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200] });
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

const at = (date: string, hhmm: string, minusMin = 0) => {
  const d = parseKey(date);
  const m = toMin(hhmm) - minusMin;
  d.setHours(0, 0, 0, 0);
  return new Date(d.getTime() + m * 60000);
};

export interface Planned {
  when: Date;
  title: string;
  body: string;
}

/** Everything to remind about (pure; tested). */
export function plannedReminders(data: Data, now: Date = new Date()): { once: Planned[]; weekly: { weekday: number; hour: number; minute: number; title: string; body: string }[] } {
  const p = data.prefs;
  const today = todayKey(now);
  const once: Planned[] = [];
  const subject = (id: string | null) => data.subjects.find((s) => s.id === id);
  const horizon = addDays(today, 30);

  if (p.notify.exams)
    for (const e of data.exams) {
      if (e.score != null || e.date < today || e.date > horizon) continue;
      const start = at(e.date, e.time ?? '09:00');
      for (const m of e.reminders) {
        const when = new Date(start.getTime() - m * 60000);
        const lead = m >= 1440 ? `${Math.round(m / 1440)} day${m >= 2880 ? 's' : ''}` : m >= 60 ? `${Math.round(m / 60)} hour${m >= 120 ? 's' : ''}` : `${m} minutes`;
        const left = e.topics.filter((t) => !t.done).length;
        once.push({ when, title: `📚 ${e.title} in ${lead}`, body: `${e.time ? fmtTime(e.time) : 'Exam day'}${e.venue ? ` · ${e.venue}` : ''}${left ? ` · ${left} topic${left > 1 ? 's' : ''} left to revise` : ''}` });
      }
    }
  if (p.notify.tasks)
    for (const t of data.tasks) {
      if (t.done || !t.due || t.due < today || t.due > horizon) continue;
      once.push({ when: at(t.due, '08:00'), title: `Due today: ${t.title}`, body: `${subject(t.subjectId)?.name ?? 'Task'}${t.dueTime ? ` · by ${fmtTime(t.dueTime)}` : ''}` });
      if (t.dueTime && toMin(t.dueTime) > 9 * 60) once.push({ when: at(t.due, t.dueTime, 60), title: `1 hour left: ${t.title}`, body: `Due at ${fmtTime(t.dueTime)}` });
    }
  if (p.notify.plan)
    for (const b of data.plan) {
      if (b.done || b.date < today || b.date > addDays(today, 7)) continue;
      once.push({ when: at(b.date, b.start, 5), title: `Study block: ${b.title}`, body: `${fmtTime(b.start)}–${fmtTime(b.end)} · tap to start a focus session` });
    }
  if (p.notify.daily)
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      const due = data.tasks.filter((t) => !t.done && t.due === d).length;
      const blocks = data.plan.filter((b) => b.date === d && !b.done).length;
      const holiday = publicHoliday(d);
      const classes = holiday ? 0 : data.classes.filter((c) => c.day === weekdayOf(d) && c.kind !== 'study').length;
      const next = data.exams.filter((e) => e.score == null && e.date >= d).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      const parts = [classes && `${classes} class${classes > 1 ? 'es' : ''}`, blocks && `${blocks} study block${blocks > 1 ? 's' : ''}`, due && `${due} due`].filter(Boolean);
      const examLine = next ? ` Next exam: ${next.title} in ${Math.round((parseKey(next.date).getTime() - parseKey(d).getTime()) / 86400000)} days.` : '';
      const holidayLine = holiday ? `${holiday}: public holiday, no classes. ` : '';
      once.push({ when: at(d, p.dailyTime), title: holiday ? `${holiday} 🇿🇦` : 'Your study day', body: holidayLine + (parts.length ? `Today: ${parts.join(', ')}.` : holiday ? 'A good day to catch up.' : 'Nothing scheduled: a good day to get ahead.') + examLine });
    }
  // Classes repeat weekly. A class whose next three weeks include a public holiday gets one-off
  // reminders that skip the holiday instead (the schedule is rebuilt whenever the app opens or data
  // changes, so it goes back to a weekly reminder after the holiday).
  const weekly: { weekday: number; hour: number; minute: number; title: string; body: string }[] = [];
  if (p.notify.classes)
    for (const c of data.classes) {
      const m = toMin(c.start) - 10;
      if (c.kind === 'study' || m < 0) continue;
      const title = `${subject(c.subjectId)?.name ?? c.title} in 10 min`;
      const body = `${c.kind}${c.location ? ` · ${c.location}` : ''}`;
      const next = [0, 1, 2].map((w) => addDays(today, ((c.day - weekdayOf(today) + 7) % 7) + w * 7));
      if (next.some((d) => publicHoliday(d))) {
        for (const d of next) if (!publicHoliday(d)) once.push({ when: at(d, c.start, 10), title, body });
      } else weekly.push({ weekday: ((c.day + 1) % 7) + 1, hour: Math.floor(m / 60), minute: m % 60, title, body });
    }
  // iPhones keep at most 64 pending notifications: stay within 60 in total, weekly ones first.
  const keepWeekly = weekly.slice(0, 30);
  return { once: once.filter((o) => o.when.getTime() > now.getTime() + 30000).sort((a, b) => a.when.getTime() - b.when.getTime()).slice(0, 60 - keepWeekly.length), weekly: keepWeekly };
}

let running: Promise<void> | null = null;
export async function syncReminders(data: Data) {
  if (isWeb) return;
  // Run one rebuild at a time; a later call waits for the earlier one.
  while (running) await running;
  running = (async () => {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;
    // Rebuild everything except a running focus timer's alarm.
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) if (n.identifier !== TIMER_ID) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    const { once, weekly } = plannedReminders(data);
    for (const o of once)
      await Notifications.scheduleNotificationAsync({
        content: { title: o.title, body: o.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: o.when, channelId: CHANNEL },
      });
    for (const w of weekly)
      await Notifications.scheduleNotificationAsync({
        content: { title: w.title, body: w.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: w.weekday, hour: w.hour, minute: w.minute, channelId: CHANNEL },
      });
  })().finally(() => {
    running = null;
  });
  await running;
}

const TIMER_ID = 'focus-timer';
/** Alarm for the end of a focus/break period (the app may be in the background by then). */
export async function timerAlarm(endsAt: number | null, title = 'Time is up', body = '') {
  if (isWeb) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(TIMER_ID);
    if (endsAt && endsAt > Date.now() + 1000)
      await Notifications.scheduleNotificationAsync({
        identifier: TIMER_ID,
        content: { title, body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endsAt), channelId: CHANNEL },
      });
  } catch {}
}
