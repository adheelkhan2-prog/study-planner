// Natural-language understanding that runs on the phone (no network needed):
// - parseQuickAdd: "Finish COS301 report by friday 5pm !high 2h" -> a task (or an exam).
// - parseDate: relative and absolute dates ("tomorrow", "next tue", "in 3 days", "12 Jan", "12/01").
// - classifyIntent: what a message to the study assistant is asking for (keyword + phrase scoring).
import { addDays, DAY_LONG, MONTH_NAMES, parseKey, todayKey, weekdayOf, keyOf } from '../dates';
import type { DateKey, HHMM, Priority, Subject } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');
const DAY_ALIASES: Record<string, number> = {};
DAY_LONG.forEach((d, i) => {
  const l = d.toLowerCase();
  DAY_ALIASES[l] = i;
  DAY_ALIASES[l.slice(0, 3)] = i;
});
Object.assign(DAY_ALIASES, { tues: 1, weds: 2, thur: 3, thurs: 3 });

export interface DateMatch {
  date: DateKey;
  /** The matched text, so callers can remove it from the title. */
  text: string;
}

/** Find the first date phrase in text. */
export function parseDate(text: string, today: DateKey = todayKey()): DateMatch | null {
  const t = text.toLowerCase();
  const tests: [RegExp, (m: RegExpMatchArray) => DateKey | null][] = [
    [/\b(today|tonight|this evening)\b/, () => today],
    [/\b(tomorrow|tmrw|tmr|tomorow)\b/, () => addDays(today, 1)],
    [/\bday after tomorrow\b/, () => addDays(today, 2)],
    [/\bin (\d{1,3}) (day|days|week|weeks)\b/, (m) => addDays(today, Number(m[1]) * (m[2].startsWith('week') ? 7 : 1))],
    [/\bin a week\b/, () => addDays(today, 7)],
    [/\bnext week\b/, () => addDays(today, 7 - weekdayOf(today))],
    // Friday of this week (today once it's the weekend).
    [/\b(end of (the )?week|this weekend|weekend)\b/, () => addDays(today, Math.max(0, 4 - weekdayOf(today)))],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => valid(+m[1], +m[2], +m[3])],
    [/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/, (m) => withYear(today, +m[1], +m[2], m[3])],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH_NAMES.map((n) => n.slice(0, 3)).join('|')})[a-z]*\\b`), (m) => withYear(today, +m[1], monthIdx(m[2]))],
    [new RegExp(`\\b(${MONTH_NAMES.map((n) => n.slice(0, 3)).join('|')})[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b`), (m) => withYear(today, +m[2], monthIdx(m[1]))],
    [new RegExp(`\\b(next |this |on |by )?(${Object.keys(DAY_ALIASES).sort((a, b) => b.length - a.length).join('|')})\\b`), (m) => {
      const want = DAY_ALIASES[m[2]];
      const wd = weekdayOf(today);
      // "next friday": that day in next calendar week; otherwise the coming one (a week ahead when
      // it's today, unless "this" is said).
      if (m[1]?.trim() === 'next') return addDays(today, 7 - wd + want);
      const diff = (want - wd + 7) % 7;
      return addDays(today, diff === 0 && m[1]?.trim() !== 'this' ? 7 : diff);
    }],
    [/\bon the (\d{1,2})(?:st|nd|rd|th)\b/, (m) => {
      const d = parseKey(today);
      let k = valid(d.getFullYear(), d.getMonth() + 1, +m[1]);
      if (k && k < today) {
        const n = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12);
        k = valid(n.getFullYear(), n.getMonth() + 1, +m[1]);
      }
      return k;
    }],
  ];
  for (const [re, fn] of tests) {
    const m = t.match(re);
    if (m) {
      const date = fn(m);
      if (date) return { date, text: text.substr(m.index ?? 0, m[0].length) };
    }
  }
  return null;
}
const monthIdx = (s: string) => MONTH_NAMES.findIndex((n) => n.startsWith(s.slice(0, 3))) + 1;
function valid(y: number, m: number, d: number): DateKey | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const k = `${y}-${pad(m)}-${pad(d)}`;
  return keyOf(parseKey(k)) === k ? k : null;
}
/** Day/month (South African order) with an optional year; without one, the next such date. */
function withYear(today: DateKey, d: number, m: number, y?: string): DateKey | null {
  if (y) return valid(y.length === 2 ? 2000 + Number(y) : Number(y), m, d);
  const ty = parseKey(today).getFullYear();
  const k = valid(ty, m, d);
  if (k && k >= today) return k;
  return valid(ty + 1, m, d);
}

export interface TimeMatch {
  time: HHMM;
  text: string;
}
export function parseTime(text: string): TimeMatch | null {
  const t = text.toLowerCase();
  let m = t.match(/\b(?:at |by |@)?(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3] === 'pm') h += 12;
    const min = Number(m[2] ?? 0);
    if (h < 24 && min < 60) return { time: `${pad(h)}:${pad(min)}`, text: text.substr(m.index ?? 0, m[0].length) };
  }
  m = t.match(/\b(?:at |by |@)?([01]?\d|2[0-3])[:h]([0-5]\d)\b/);
  if (m) return { time: `${pad(Number(m[1]))}:${m[2]}`, text: text.substr(m.index ?? 0, m[0].length) };
  m = t.match(/\b(?:at |by )?(noon|midday|midnight)\b/);
  if (m) return { time: m[1] === 'midnight' ? '23:59' : '12:00', text: text.substr(m.index ?? 0, m[0].length) };
  return null;
}

export interface QuickAdd {
  kind: 'task' | 'exam';
  title: string;
  due: DateKey | null;
  dueTime: HHMM | null;
  priority: Priority;
  estMinutes: number | null;
  subjectId: string | null;
  /** Human-readable list of what was understood, for the confirmation chips. */
  understood: string[];
}

/** Parse a one-line quick add. Unrecognised words stay in the title. */
export function parseQuickAdd(input: string, subjects: Pick<Subject, 'id' | 'name' | 'code'>[], today: DateKey = todayKey()): QuickAdd {
  let rest = ` ${input.trim()} `;
  const understood: string[] = [];
  const cut = (s: string) => {
    const i = rest.toLowerCase().indexOf(s.toLowerCase());
    if (i >= 0) rest = rest.slice(0, i) + ' ' + rest.slice(i + s.length);
  };

  let priority: Priority = 'medium';
  const pr = rest.match(/(!!!|!!|!high|!low|!med(?:ium)?|\burgent\b|\bimportant\b|\bhigh priority\b|\blow priority\b|\bwhenever\b)/i);
  if (pr) {
    const p = pr[0].toLowerCase();
    priority = p.includes('low') || p === 'whenever' ? 'low' : p.includes('med') ? 'medium' : 'high';
    understood.push(`${priority} priority`);
    cut(pr[0]);
  }

  let estMinutes: number | null = null;
  const du = rest.match(/\b(?:for |takes |~)?(\d+(?:\.\d+)?) ?(h|hr|hrs|hour|hours|m|min|mins|minutes)\b/i);
  if (du) {
    const n = Number(du[1]);
    estMinutes = Math.round(du[2].toLowerCase().startsWith('h') ? n * 60 : n);
    if (estMinutes > 0 && estMinutes <= 24 * 60) {
      understood.push(`${estMinutes} min`);
      cut(du[0]);
    } else estMinutes = null;
  }

  const time = parseTime(rest);
  if (time) {
    understood.push(`at ${time.time}`);
    cut(time.text);
  }
  const date = parseDate(rest, today);
  if (date) {
    understood.push(date.date);
    cut(date.text);
  }

  let subjectId: string | null = null;
  const low = rest.toLowerCase();
  const tagged = low.match(/#([a-z0-9]+)/);
  const byCode = subjects.find((s) => (s.code && (tagged?.[1] === s.code.toLowerCase() || new RegExp(`\\b${esc(s.code.toLowerCase())}\\b`).test(low))));
  const byName = subjects
    .slice()
    .sort((a, b) => b.name.length - a.name.length)
    .find((s) => (tagged && s.name.toLowerCase().replace(/\s+/g, '').startsWith(tagged[1])) || new RegExp(`\\b${esc(s.name.toLowerCase())}\\b`).test(low));
  const subj = byCode ?? byName;
  if (subj) {
    subjectId = subj.id;
    understood.push(subj.name);
    if (tagged) cut(`#${tagged[1]}`);
  }

  const kind: 'task' | 'exam' = /\b(exam|test|quiz|midterm|final)\b/i.test(rest) && !/\b(study|revise|prepare|prep|practice)\b/i.test(rest) ? 'exam' : 'task';
  // Tidy: drop dangling connector words left behind by the cuts.
  let title = rest
    .replace(/\s+/g, ' ')
    .replace(/\b(due|by|on|at|for)\s*$/i, '')
    .replace(/^\s*(add|remind me to|todo|task:?|i need to|need to)\s+/i, '')
    .replace(/\s+(due|by|on|at)\s+(?=\s|$)/gi, ' ')
    .trim();
  title = title.replace(/\s+(due|by|on|at)$/i, '').trim();
  if (!title) title = subj ? `${subj.name} ${kind}` : 'New task';
  title = title.charAt(0).toUpperCase() + title.slice(1);
  return { kind, title, due: date?.date ?? null, dueTime: time?.time ?? null, priority, estMinutes, subjectId, understood };
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type Intent =
  | 'greeting'
  | 'help'
  | 'due'
  | 'overdue'
  | 'exams'
  | 'today'
  | 'next_class'
  | 'what_to_study'
  | 'progress'
  | 'notes'
  | 'add'
  | 'technique'
  | 'stress'
  | 'thanks'
  | 'unknown';

const INTENTS: [Intent, (string | RegExp)[]][] = [
  ['add', [/^(add|create|new|remind me)\b/, /\bremind me to\b/, /\badd (a )?task\b/]],
  ['greeting', [/^(hi|hey|hello|howzit|sawubona|good (morning|afternoon|evening))\b/]],
  ['thanks', [/\b(thanks|thank you|cheers|shot)\b/]],
  ['help', ['help', 'what can you do', 'how do i use', 'commands']],
  ['overdue', ['overdue', 'late', 'missed', 'behind']],
  ['due', ['due', 'deadline', 'deadlines', 'assignment', 'assignments', 'homework', 'tasks', 'to do', 'todo']],
  ['exams', ['exam', 'exams', 'test', 'tests', 'when is my', 'finals', 'countdown']],
  ['next_class', ['next class', 'class', 'lecture', 'tutorial', 'timetable', 'venue', 'where is']],
  ['what_to_study', ['what should i study', 'what to study', 'study now', 'focus on', 'priority', 'prioritise', 'prioritize', 'plan', 'schedule']],
  ['today', ['today', 'my day', 'this morning', 'tonight', 'agenda']],
  ['progress', ['progress', 'how am i doing', 'performance', 'marks', 'grades', 'average', 'streak', 'hours', 'stats', 'predict', 'forecast']],
  ['notes', ['note', 'notes', 'find', 'search', 'summary', 'summarise', 'summarize']],
  ['technique', ['how to study', 'technique', 'tips', 'tip', 'pomodoro', 'memorise', 'memorize', 'remember', 'active recall', 'spaced', 'procrastinat', 'motivat', 'concentrate', 'focus']],
  ['stress', ['stress', 'stressed', 'anxious', 'anxiety', 'overwhelmed', 'panic', 'tired', 'burnout', 'burnt out', 'give up']],
];

/** Score every intent by the phrases it contains; longer matches weigh more. */
export function classifyIntent(message: string): { intent: Intent; confidence: number } {
  const t = ` ${message.toLowerCase().replace(/[^\p{L}\p{N}\s?']/gu, ' ').replace(/\s+/g, ' ')} `;
  let best: Intent = 'unknown';
  let bestScore = 0;
  let total = 0;
  for (const [intent, keys] of INTENTS) {
    let score = 0;
    for (const k of keys) {
      if (typeof k === 'string') {
        if (t.includes(` ${k}`)) score += 1 + k.split(' ').length * 0.5;
      } else if (k.test(t.trim())) score += 3;
    }
    total += score;
    if (score > bestScore) {
      best = intent;
      bestScore = score;
    }
  }
  return { intent: best, confidence: total ? Math.round((bestScore / total) * 100) / 100 : 0 };
}
