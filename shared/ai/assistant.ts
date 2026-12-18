// The study assistant that works offline: understands the question (classifyIntent), looks the
// answer up in your own data and replies in plain words. "Add ..." messages become a task (or exam)
// the app offers to save. With a server and an AI key configured, the server's language model
// answers instead and this is the fallback.
import { addDays, daysBetween, fmtDate, fmtMinutes, fmtTime, nowHHMM, relDay, toMin, todayKey, weekdayOf } from '../dates';
import type { Data } from '../types';
import { computeInsights } from './insights';
import { classifyIntent, parseQuickAdd, type QuickAdd } from './nlp';
import { generateSchedule } from './scheduler';
import { summarize } from './summarize';

export interface AssistantReply {
  text: string;
  intent: string;
  action?: { type: 'add'; item: QuickAdd };
  suggestions: string[];
}

const TECHNIQUES = [
  'Active recall: close your notes and write down everything you remember, then check. It beats re-reading.',
  'Spaced repetition: review a topic 1, 3 and 7 days after learning it. The AI planner schedules these reviews before exams.',
  'Pomodoro: 25 minutes of focus, 5 minutes break; after four, take 20. Start one from the Focus timer.',
  'Interleaving: mix subjects or problem types in a session instead of doing one thing for hours.',
  'Feynman technique: explain the idea in simple words as if teaching a friend; gaps show where to study.',
  'Past papers: practise under exam conditions, then mark yourself honestly.',
];

export function assistantReply(message: string, data: Data, now: Date = new Date()): AssistantReply {
  const today = todayKey(now);
  // "tomorrow", "Friday", "in 9 days": lower-case only the words that start a sentence otherwise.
  const relLow = (k: string) => {
    const r = relDay(k, today);
    return /^(Today|Tomorrow|Yesterday)$/.test(r) ? r.toLowerCase() : r;
  };
  const inDays = (k: string) => {
    const n = daysBetween(today, k);
    return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
  };
  const { intent } = classifyIntent(message);
  const subj = (id: string | null) => data.subjects.find((s) => s.id === id)?.name;
  const open = data.tasks.filter((t) => !t.done);
  const reply = (text: string, suggestions: string[] = []): AssistantReply => ({ text, intent, suggestions });

  switch (intent) {
    case 'greeting': {
      const name = data.prefs.displayName ? `, ${data.prefs.displayName}` : '';
      const dueToday = open.filter((t) => t.due === today).length;
      const next = data.exams.filter((e) => e.score == null && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      return reply(
        `Hi${name}! ${dueToday ? `You have ${dueToday} task${dueToday > 1 ? 's' : ''} due today.` : 'Nothing is due today.'}` +
          (next ? ` Your next exam is ${next.title}, ${relLow(next.date)}.` : ''),
        ['What should I study now?', "What's due this week?", 'How am I doing?'],
      );
    }
    case 'thanks':
      return reply('Any time. Good luck with your studies!', ['What should I study now?']);
    case 'help':
      return reply(
        'I can tell you what is due, when your exams and classes are, what to study next, and how you are doing. ' +
          'I can also add tasks: try "Add COS301 assignment due Friday 17:00 !high 3h".',
        ["What's due this week?", 'When is my next exam?', 'Study tips'],
      );
    case 'add': {
      const item = parseQuickAdd(message.replace(/^(please\s+)?(add|create|new)\s+(a\s+)?(task\s*:?\s*)?/i, ''), data.subjects, today);
      return {
        text: `Got it: ${item.kind} "${item.title}"${item.due ? `, due ${fmtDate(item.due)}` : ''}${item.dueTime ? ` at ${fmtTime(item.dueTime)}` : ''}${item.priority !== 'medium' ? `, ${item.priority} priority` : ''}. Save it?`,
        intent,
        action: { type: 'add', item },
        suggestions: [],
      };
    }
    case 'overdue': {
      const late = open.filter((t) => t.due && t.due < today).sort((a, b) => (a.due! < b.due! ? -1 : 1));
      if (!late.length) return reply('Nothing is overdue. Nice work!', ["What's due this week?"]);
      return reply(`${late.length} overdue:\n` + late.slice(0, 8).map((t) => `• ${t.title}${subj(t.subjectId) ? ` (${subj(t.subjectId)})` : ''}, was due ${relLow(t.due!)}`).join('\n'), ['Plan my week']);
    }
    case 'due': {
      const end = addDays(today, 6);
      const soon = open.filter((t) => t.due && t.due >= today && t.due <= end).sort((a, b) => (a.due! < b.due! ? -1 : a.due === b.due ? (a.priority === 'high' ? -1 : 1) : 1));
      const late = open.filter((t) => t.due && t.due < today).length;
      if (!soon.length) return reply(`Nothing due in the next 7 days.${late ? ` (${late} overdue though.)` : ''}`, ['What should I study now?']);
      return reply(
        `Due in the next 7 days:\n` +
          soon.slice(0, 10).map((t) => `• ${relDay(t.due!, today)}: ${t.title}${subj(t.subjectId) ? ` (${subj(t.subjectId)})` : ''}${t.priority === 'high' ? ' ‼' : ''}`).join('\n') +
          (late ? `\nPlus ${late} overdue.` : ''),
        ['Plan my week', 'What is overdue?'],
      );
    }
    case 'exams': {
      const up = data.exams.filter((e) => e.score == null && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (!up.length) return reply('No upcoming exams saved. Add one in Tasks → Exams to get reminders and a study plan.');
      const ins = computeInsights(data, now);
      return reply(
        up
          .slice(0, 5)
          .map((e) => {
            const f = ins.forecasts.find((x) => x.examId === e.id);
            const topics = e.topics.length ? `, ${e.topics.filter((t) => t.done).length}/${e.topics.length} topics done` : '';
            return `• ${e.title}: ${fmtDate(e.date)}${e.time ? ` ${fmtTime(e.time)}` : ''} (${inDays(e.date)})${e.venue ? `, ${e.venue}` : ''}${topics}${f ? `, forecast ~${f.predicted}%` : ''}`;
          })
          .join('\n'),
        ['Plan my week', 'Study tips'],
      );
    }
    case 'next_class': {
      const wd = weekdayOf(today);
      const nowM = toMin(nowHHMM(now));
      const all = data.classes.filter((c) => c.kind !== 'study');
      for (let i = 0; i < 7; i++) {
        const day = (wd + i) % 7;
        const c = all.filter((x) => x.day === day && (i > 0 || toMin(x.start) >= nowM)).sort((a, b) => toMin(a.start) - toMin(b.start))[0];
        if (c) {
          const when = i === 0 ? 'today' : i === 1 ? 'tomorrow' : relDay(addDays(today, i), today);
          return reply(`Next class: ${c.title || subj(c.subjectId) || 'Class'} (${c.kind}) ${when} at ${fmtTime(c.start)}${c.location ? ` in ${c.location}` : ''}.`, ["What's on today?"]);
        }
      }
      return reply('Your timetable is empty. Add your classes in the Timetable tab.');
    }
    case 'today': {
      const wd = weekdayOf(today);
      const classes = data.classes.filter((c) => c.day === wd).sort((a, b) => toMin(a.start) - toMin(b.start));
      const blocks = data.plan.filter((b) => b.date === today).sort((a, b) => toMin(a.start) - toMin(b.start));
      const due = open.filter((t) => t.due === today);
      const lines = [
        ...classes.map((c) => ({ t: c.start, s: `${fmtTime(c.start)} ${c.title || subj(c.subjectId) || 'Class'} (${c.kind})` })),
        ...blocks.map((b) => ({ t: b.start, s: `${fmtTime(b.start)} ${b.title}${b.done ? ' ✓' : ''}` })),
      ].sort((a, b) => toMin(a.t) - toMin(b.t));
      if (!lines.length && !due.length) return reply('Nothing scheduled today. Want a plan? Open the AI planner or ask "Plan my week".', ['Plan my week']);
      return reply([lines.length ? 'Today:' : '', ...lines.map((l) => `• ${l.s}`), due.length ? `Due today: ${due.map((t) => t.title).join(', ')}` : ''].filter(Boolean).join('\n'), ['What should I study now?']);
    }
    case 'what_to_study': {
      const plan = generateSchedule(data, { from: today, days: 7, now });
      const next = plan.blocks[0];
      if (!next) return reply(plan.summary, ['Study tips']);
      const nextDay = next.date === today ? `today at ${fmtTime(next.start)}` : `${relLow(next.date)} at ${fmtTime(next.start)}`;
      return reply(
        `Top priority: ${next.title} (${fmtMinutes(toMin(next.end) - toMin(next.start))}, ${nextDay}).\nWhy: ${next.reason}.\n\n${plan.summary} Open the AI planner to save the full plan.`,
        ['Plan my week', 'Study tips'],
      );
    }
    case 'progress': {
      const ins = computeInsights(data, now);
      const top = ins.insights.slice(0, 3).map((i) => `• ${i.title}`).join('\n');
      return reply(`${ins.summary}${top ? `\n${top}` : ''}`, ['When is my next exam?', 'Study tips']);
    }
    case 'notes': {
      const q = message.toLowerCase().replace(/\b(find|search|show|my|notes?|on|about|for|summari[sz]e|summary|of|the)\b/g, ' ').trim();
      const terms = q.split(/\s+/).filter((w) => w.length > 2);
      const hits = data.notes.filter((n) => terms.some((t) => `${n.title} ${n.body} ${n.tags.join(' ')}`.toLowerCase().includes(t)));
      if (!terms.length) return reply(`You have ${data.notes.length} note${data.notes.length === 1 ? '' : 's'}. Ask "find notes on normalisation" to search them.`);
      if (!hits.length) return reply(`No notes mention "${terms.join(' ')}".`);
      const first = hits[0];
      const sum = summarize(first.body, 2).join(' ');
      return reply(`${hits.length} note${hits.length > 1 ? 's' : ''} found: ${hits.slice(0, 5).map((n) => `"${n.title || 'Untitled'}"`).join(', ')}.${sum ? `\n\nIn short (${first.title || 'Untitled'}): ${sum}` : ''}`);
    }
    case 'technique': {
      const i = Math.abs(hash(message + today)) % TECHNIQUES.length;
      return reply(`${TECHNIQUES[i]}\n\nAlso: ${TECHNIQUES[(i + 2) % TECHNIQUES.length]}`, ['Another tip', 'What should I study now?']);
    }
    case 'stress': {
      const next = data.exams.filter((e) => e.score == null && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      return reply(
        "That sounds hard. Break it down: pick one small task you can finish in 25 minutes and start the focus timer. Sleep, food and short walks really do help memory." +
          (next ? ` You have ${daysBetween(today, next.date)} days until ${next.title}: let the AI planner spread the work so it's manageable.` : '') +
          ' If it feels like too much, talk to someone you trust or your campus Student Counselling Centre. You can also call the SADAG Student Helpline on 0800 567 567 or Lifeline South Africa on 0861 322 322, any time.',
        ['Plan my week', 'Study tips'],
      );
    }
    default:
      return reply("I'm not sure what you mean. I can help with deadlines, exams, classes, what to study, your progress and notes.", [
        "What's due this week?",
        'When is my next exam?',
        'What should I study now?',
        'How am I doing?',
      ]);
  }
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
