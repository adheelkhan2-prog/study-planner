// AI performance insights: learns from your own history (study sessions, tasks, marks, exams) and
// turns it into measurements, predictions and advice.
// - Grade prediction: a least-squares line of mark vs. hours studied for that subject in the 14 days
//   before each assessment (your own data across all subjects, so it improves as you log more),
//   blended with the subject's weighted average and your stated readiness for the exam.
// - Patterns: best time of day and weekday (minutes x focus rating), procrastination (share of tasks
//   finished late or on the last day), consistency (streak, active days), neglected subjects (study
//   time vs. weekly target vs. difficulty), trend (this week vs. last week).
// - A productivity score 0..100 from goal progress, on-time rate, consistency and focus.
import { addDays, daysBetween, timeOfDay, todayKey, weekdayOf, DAY_LONG, keyOf } from '../dates';
import type { Data, DateKey, TimeOfDay } from '../types';
import { clamp, linearFit, mean, predict, type Fit } from './regression';

export type InsightTone = 'positive' | 'warning' | 'tip';
export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  detail: string;
}
export interface SubjectStat {
  subjectId: string;
  name: string;
  color: string;
  minutes7: number;
  minutes28: number;
  targetMinutes7: number;
  average: number | null;
  trend: number | null;
  risk: 'low' | 'medium' | 'high';
}
export interface ExamForecast {
  examId: string;
  title: string;
  date: DateKey;
  daysLeft: number;
  predicted: number;
  low: number;
  high: number;
  prepMinutes: number;
  basis: string;
}
export interface Insights {
  score: number;
  streak: number;
  minutesThisWeek: number;
  minutesLastWeek: number;
  goalMinutes: number;
  trendPct: number | null;
  completionRate: number | null;
  onTimeRate: number | null;
  overdue: number;
  bestTime: TimeOfDay | null;
  bestDay: string | null;
  averageFocus: number | null;
  daily: { date: DateKey; minutes: number }[];
  subjects: SubjectStat[];
  forecasts: ExamForecast[];
  model: { slopePerHour: number; r2: number; n: number } | null;
  insights: Insight[];
  summary: string;
}

const minutesBetween = (data: Data, subjectId: string | null, from: DateKey, to: DateKey) =>
  data.sessions.filter((s) => (subjectId == null || s.subjectId === subjectId) && s.date >= from && s.date <= to).reduce((a, s) => a + s.minutes, 0);

/** Learn mark ~ hours studied in the 14 days before, from every assessment with a subject. */
export function fitGradeModel(data: Data): Fit | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const a of data.assessments) {
    if (!a.subjectId) continue;
    xs.push(minutesBetween(data, a.subjectId, addDays(a.date, -14), addDays(a.date, -1)) / 60);
    ys.push(a.score);
  }
  for (const e of data.exams) {
    if (e.score == null || !e.subjectId) continue;
    xs.push(minutesBetween(data, e.subjectId, addDays(e.date, -14), addDays(e.date, -1)) / 60);
    ys.push(e.score);
  }
  if (xs.length < 3) return null;
  const f = linearFit(xs, ys);
  return f && Number.isFinite(f.slope) ? f : null;
}

export function computeInsights(data: Data, now: Date = new Date()): Insights {
  const today = todayKey(now);
  const subjects = new Map(data.subjects.map((s) => [s.id, s]));
  const wk0 = addDays(today, -weekdayOf(today));
  const minutesThisWeek = minutesBetween(data, null, wk0, today);
  const minutesLastWeek = minutesBetween(data, null, addDays(wk0, -7), addDays(wk0, -1));
  // Compare like with like: last week up to the same weekday.
  const lastWeekSoFar = minutesBetween(data, null, addDays(wk0, -7), addDays(today, -7));
  const trendPct = lastWeekSoFar > 0 ? Math.round(((minutesThisWeek - lastWeekSoFar) / lastWeekSoFar) * 100) : null;
  const goalMinutes = Math.round(data.prefs.weeklyGoalHours * 60);

  const daily: { date: DateKey; minutes: number }[] = [];
  for (let i = 27; i >= 0; i--) {
    const d = addDays(today, -i);
    daily.push({ date: d, minutes: minutesBetween(data, null, d, d) });
  }
  let streak = 0;
  for (let i = daily.length - 1; i >= 0; i--) {
    if (daily[i].minutes > 0) streak++;
    else if (i === daily.length - 1) continue; // today not started yet doesn't break the streak
    else break;
  }

  // Tasks
  const finished = data.tasks.filter((t) => t.done);
  const withDue = finished.filter((t) => t.due && t.doneAt);
  const onTime = withDue.filter((t) => keyOf(new Date(t.doneAt!)) <= t.due!).length;
  const lastMinute = withDue.filter((t) => keyOf(new Date(t.doneAt!)) === t.due).length;
  const late = withDue.length - onTime;
  const dueSoFar = data.tasks.filter((t) => t.due && t.due <= today);
  const completionRate = dueSoFar.length ? dueSoFar.filter((t) => t.done).length / dueSoFar.length : null;
  const onTimeRate = withDue.length ? onTime / withDue.length : null;
  const overdue = data.tasks.filter((t) => !t.done && t.due && t.due < today).length;

  // When you study best: minutes x focus per time of day / weekday (last 28 days).
  const recent = data.sessions.filter((s) => s.date >= addDays(today, -27));
  const byTime = new Map<TimeOfDay, { m: number; f: number[] }>();
  const byDay = new Map<number, number>();
  for (const s of recent) {
    const k = timeOfDay(s.start);
    const e = byTime.get(k) ?? { m: 0, f: [] };
    e.m += s.minutes;
    if (s.focus) e.f.push(s.focus);
    byTime.set(k, e);
    byDay.set(weekdayOf(s.date), (byDay.get(weekdayOf(s.date)) ?? 0) + s.minutes);
  }
  const focusAll = recent.map((s) => s.focus).filter((f): f is number => !!f);
  const averageFocus = focusAll.length ? Math.round(mean(focusAll) * 10) / 10 : null;
  const timeScore = (e: { m: number; f: number[] }) => e.m * (e.f.length ? mean(e.f) / 3 : 1);
  const bestTime = [...byTime.entries()].sort((a, b) => timeScore(b[1]) - timeScore(a[1]))[0]?.[0] ?? null;
  const bestDayN = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const bestDay = bestDayN == null ? null : DAY_LONG[bestDayN];

  // Subjects
  const subjectStats: SubjectStat[] = data.subjects.map((s) => {
    const minutes7 = minutesBetween(data, s.id, addDays(today, -6), today);
    const minutes28 = minutesBetween(data, s.id, addDays(today, -27), today);
    const marks = [
      ...data.assessments.filter((a) => a.subjectId === s.id).map((a) => ({ d: a.date, v: a.score, w: a.weight || 1 })),
      ...data.exams.filter((e) => e.subjectId === s.id && e.score != null).map((e) => ({ d: e.date, v: e.score as number, w: e.weight || 1 })),
    ].sort((a, b) => (a.d < b.d ? -1 : 1));
    const wsum = marks.reduce((a, m) => a + m.w, 0);
    const average = marks.length ? Math.round((marks.reduce((a, m) => a + m.v * m.w, 0) / wsum) * 10) / 10 : null;
    const trendFit = marks.length >= 3 ? linearFit(marks.map((_, i) => i), marks.map((m) => m.v)) : null;
    const targetMinutes7 = Math.round(s.targetHours * 60);
    const gap = targetMinutes7 ? minutes7 / targetMinutes7 : 1;
    const upcoming = data.exams.some((e) => e.subjectId === s.id && e.score == null && e.date >= today && daysBetween(today, e.date) <= 14);
    let riskPts = 0;
    if (average != null && average < 50) riskPts += 2;
    else if (average != null && average < 60) riskPts += 1;
    if (gap < 0.5) riskPts += 1;
    if (trendFit && trendFit.slope < -3) riskPts += 1;
    if (upcoming && gap < 0.8) riskPts += 1;
    if (s.difficulty >= 4 && gap < 0.8) riskPts += 1;
    return {
      subjectId: s.id,
      name: s.name,
      color: s.color,
      minutes7,
      minutes28,
      targetMinutes7,
      average,
      trend: trendFit ? Math.round(trendFit.slope * 10) / 10 : null,
      risk: riskPts >= 3 ? 'high' : riskPts >= 1 ? 'medium' : 'low',
    };
  });

  // Exam forecasts
  const model = fitGradeModel(data);
  const forecasts: ExamForecast[] = data.exams
    .filter((e) => e.score == null && e.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(0, 6)
    .map((e) => {
      const daysLeft = daysBetween(today, e.date);
      const done = minutesBetween(data, e.subjectId, addDays(today, -13), today);
      const plannedAhead = data.plan.filter((b) => b.subjectId === e.subjectId && b.date >= today && b.date < e.date).reduce((a, b) => a + (toMinutes(b.end) - toMinutes(b.start)), 0);
      // Study you'll likely do before the exam: past pace for the remaining days, or the plan.
      const pace = minutesBetween(data, e.subjectId, addDays(today, -13), today) / 14;
      const prepMinutes = Math.round(Math.min(14 * 60 * 8, done + Math.max(plannedAhead, pace * Math.min(daysLeft, 14))));
      const stat = subjectStats.find((s) => s.subjectId === e.subjectId);
      const avg = stat?.average ?? null;
      let predicted: number;
      let basis: string;
      if (model && model.r2 >= 0.15) {
        const fromModel = predict(model, prepMinutes / 60);
        predicted = avg != null ? 0.6 * fromModel + 0.4 * avg : fromModel;
        basis = `Learned from ${model.n} of your marks (each study hour ≈ ${model.slope >= 0 ? '+' : ''}${Math.round(model.slope * 10) / 10}%)`;
      } else if (avg != null) {
        predicted = avg + (prepMinutes / 60 - 6) * 0.8;
        basis = `Your ${stat?.name ?? 'subject'} average, adjusted for prep time`;
      } else {
        predicted = 50 + (prepMinutes / 60) * 1.6;
        basis = 'Typical pattern (log marks to personalise this)';
      }
      predicted += (e.confidence - 3) * 3;
      const coverage = e.topics.length ? e.topics.filter((t) => t.done).length / e.topics.length : null;
      if (coverage != null) predicted += (coverage - 0.5) * 10;
      predicted = clamp(Math.round(predicted), 5, 98);
      const spread = model ? Math.round(clamp(14 - model.n - model.r2 * 8, 5, 15)) : 15;
      return { examId: e.id, title: e.title, date: e.date, daysLeft, predicted, low: clamp(predicted - spread, 0, 100), high: clamp(predicted + spread, 0, 100), prepMinutes, basis };
    });

  // Productivity score
  const goalPart = goalMinutes ? clamp(minutesThisWeek / (goalMinutes * ((weekdayOf(today) + 1) / 7)), 0, 1) : 0.5;
  const activeDays = daily.slice(-14).filter((d) => d.minutes > 0).length / 14;
  const score = Math.round(
    100 * (0.35 * goalPart + 0.25 * (onTimeRate ?? 0.7) + 0.2 * clamp(activeDays * 1.4, 0, 1) + 0.2 * (averageFocus ? averageFocus / 5 : 0.6)),
  );

  // Advice
  const insights: Insight[] = [];
  if (!data.sessions.length) {
    insights.push({ id: 'start', tone: 'tip', title: 'Start logging study time', detail: 'Use the focus timer or log a session after studying. Insights get sharper with every session you log.' });
  }
  if (trendPct != null && trendPct >= 15)
    insights.push({ id: 'trend-up', tone: 'positive', title: `Up ${trendPct}% on last week`, detail: `You've studied ${fmtH(minutesThisWeek)} so far this week, more than at this point last week.` });
  if (trendPct != null && trendPct <= -25)
    insights.push({ id: 'trend-down', tone: 'warning', title: `Down ${-trendPct}% on last week`, detail: `You've studied ${fmtH(minutesThisWeek)} this week vs ${fmtH(lastWeekSoFar)} by now last week. A short session today keeps you on track.` });
  if (streak >= 3) insights.push({ id: 'streak', tone: 'positive', title: `${streak}-day study streak`, detail: 'Consistency beats cramming: small daily sessions build long-term memory.' });
  if (bestTime)
    insights.push({
      id: 'best-time',
      tone: 'tip',
      title: `You focus best in the ${bestTime}`,
      detail: `Most of your productive study happens in the ${bestTime}${bestDay ? `, and ${bestDay} is your strongest day` : ''}. The schedule generator puts hard subjects there when you pick it as a preferred time.`,
    });
  if (withDue.length >= 3 && (late + lastMinute) / withDue.length >= 0.5)
    insights.push({
      id: 'procrastination',
      tone: 'warning',
      title: 'Lots of last-minute finishes',
      detail: `${late + lastMinute} of your last ${withDue.length} tasks were done on or after the due date. Break big tasks into parts and let the AI planner spread them out.`,
    });
  else if (onTimeRate != null && onTimeRate >= 0.85 && withDue.length >= 3)
    insights.push({ id: 'on-time', tone: 'positive', title: 'Deadlines under control', detail: `${Math.round(onTimeRate * 100)}% of your tasks were finished on time.` });
  if (overdue) insights.push({ id: 'overdue', tone: 'warning', title: `${overdue} overdue task${overdue > 1 ? 's' : ''}`, detail: 'Finish or reschedule them so they stop weighing on the rest of your plan.' });
  for (const s of subjectStats) {
    if (s.risk === 'high')
      insights.push({
        id: `risk-${s.subjectId}`,
        tone: 'warning',
        title: `${s.name} needs attention`,
        detail: `${s.average != null ? `Average ${s.average}%. ` : ''}${fmtH(s.minutes7)} studied this week${s.targetMinutes7 ? ` of a ${fmtH(s.targetMinutes7)} goal` : ''}. Add focused sessions with active recall.`,
      });
    else if (s.trend != null && s.trend >= 4) insights.push({ id: `rise-${s.subjectId}`, tone: 'positive', title: `${s.name} marks rising`, detail: `Your marks are improving by about ${s.trend}% per assessment.` });
  }
  const neglected = subjectStats.filter((s) => s.targetMinutes7 > 0 && s.minutes7 === 0 && s.minutes28 < s.targetMinutes7);
  if (neglected.length)
    insights.push({ id: 'neglected', tone: 'tip', title: `Not studied lately: ${neglected.map((s) => s.name).join(', ')}`, detail: 'Interleave subjects: switching between them improves long-term recall.' });
  for (const f of forecasts.slice(0, 2))
    if (f.daysLeft <= 14 && f.predicted < 55)
      insights.push({ id: `exam-${f.examId}`, tone: 'warning', title: `${f.title}: forecast ${f.predicted}%`, detail: `${f.daysLeft} days left. More practice sessions and completing its topic list raise the forecast.` });
  if (averageFocus != null && averageFocus < 3)
    insights.push({ id: 'focus', tone: 'tip', title: 'Focus is low', detail: 'Try shorter sessions (25 min) with phone out of reach, and plan hard subjects at your best time of day.' });

  const order = { warning: 0, positive: 1, tip: 2 } as const;
  insights.sort((a, b) => order[a.tone] - order[b.tone]);
  const summary =
    `Productivity ${score}/100. ${fmtH(minutesThisWeek)} studied this week` +
    (goalMinutes ? ` (${Math.round((minutesThisWeek / goalMinutes) * 100)}% of your ${fmtH(goalMinutes)} goal)` : '') +
    `. ${streak ? `${streak}-day streak. ` : ''}${overdue ? `${overdue} overdue. ` : ''}`;

  return {
    score,
    streak,
    minutesThisWeek,
    minutesLastWeek,
    goalMinutes,
    trendPct,
    completionRate,
    onTimeRate,
    overdue,
    bestTime,
    bestDay,
    averageFocus,
    daily,
    subjects: subjectStats,
    forecasts,
    model: model ? { slopePerHour: Math.round(model.slope * 10) / 10, r2: Math.round(model.r2 * 100) / 100, n: model.n } : null,
    insights,
    summary: summary.trim(),
  };
}

function toMinutes(t: string) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}
const fmtH = (m: number) => (m < 60 ? `${m} min` : `${Math.round(m / 6) / 10} h`);
