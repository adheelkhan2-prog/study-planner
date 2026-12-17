// /api/ai: schedule generator, performance insights, study assistant, quick-add parsing and note
// summaries. The built-in engine (shared/ai) always runs; a language model, when configured, adds a
// written coaching note or answers the assistant (engine: 'llm' in the response).
import { Router } from 'express';
import { addDays, isDateKey, toMin, todayKey } from '../../../shared/dates';
import { assistantReply, computeInsights, flashcards, generateSchedule, keyTerms, parseQuickAdd, summarize } from '../../../shared/ai';
import { clean } from '../../../shared/validate';
import { requireAuth, type AuthedRequest } from '../auth';
import { tx, type DB } from '../db';
import { badRequest, notFound } from '../errors';
import { chat, coachInsights, coachSchedule, llmEnabled } from '../llm';
import { get, snapshot, upsert } from '../repo';
import type { Note, PlanBlock } from '../../../shared/types';

export function aiRoutes(db: DB) {
  const r = Router();
  r.use(requireAuth(db));
  const uid = (req: unknown) => (req as AuthedRequest).user.id;

  r.get('/status', (_req, res) => {
    res.json({ engine: llmEnabled() ? 'llm' : 'local' });
  });

  /** Make a plan. save=true replaces the not-done blocks in the range with the new ones. */
  r.post('/schedule', async (req, res) => {
    const from = req.body?.from ?? todayKey();
    const days = req.body?.days ?? 7;
    if (!isDateKey(from)) throw badRequest({ from: 'Use YYYY-MM-DD' });
    if (!Number.isInteger(days) || days < 1 || days > 28) throw badRequest({ days: 'Must be 1 to 28' });
    const userId = uid(req);
    const data = snapshot(db, userId);
    const result = generateSchedule(data, { from, days });
    if (req.body?.save === true) {
      tx(db, () => {
        db.prepare('DELETE FROM plan_blocks WHERE user_id = ? AND done = 0 AND date >= ? AND date <= ?').run(userId, result.from, result.to);
        for (const b of result.blocks) upsert(db, 'plan', userId, b as unknown as { id: string });
      });
    }
    let coach: string | null = null;
    if (req.body?.coach !== false && result.blocks.length && llmEnabled()) {
      const subjects = Object.fromEntries(data.subjects.map((s) => [s.id, s.name]));
      coach = await coachSchedule(
        JSON.stringify({
          today: todayKey(),
          summary: result.summary,
          shortfalls: result.shortfalls,
          blocks: result.blocks.slice(0, 40).map((b) => ({ date: b.date, start: b.start, minutes: toMin(b.end) - toMin(b.start), subject: subjects[b.subjectId ?? ''] ?? null, title: b.title, why: b.reason })),
        }),
      );
    }
    res.json({ ...result, saved: req.body?.save === true, coach, engine: coach ? 'llm' : 'local' });
  });

  r.get('/insights', async (req, res) => {
    const data = snapshot(db, uid(req));
    const ins = computeInsights(data);
    let coach: string | null = null;
    if (req.query.coach !== 'false' && llmEnabled()) {
      coach = await coachInsights(
        JSON.stringify({
          today: todayKey(),
          summary: ins.summary,
          score: ins.score,
          streak: ins.streak,
          weekMinutes: ins.minutesThisWeek,
          goalMinutes: ins.goalMinutes,
          onTimeRate: ins.onTimeRate,
          bestTime: ins.bestTime,
          subjects: ins.subjects.map((s) => ({ name: s.name, minutes7: s.minutes7, target: s.targetMinutes7, average: s.average, trend: s.trend, risk: s.risk })),
          forecasts: ins.forecasts.map((f) => ({ exam: f.title, daysLeft: f.daysLeft, predicted: f.predicted })),
          findings: ins.insights.map((i) => i.title),
        }),
      );
    }
    res.json({ ...ins, coach, engine: coach ? 'llm' : 'local' });
  });

  /** The study assistant. history: earlier turns [{role, content}] (last 8 are used). */
  r.post('/assistant', async (req, res) => {
    const message = clean(req.body?.message, 1000);
    if (!message) throw badRequest({ message: 'Required' });
    const data = snapshot(db, uid(req));
    const local = assistantReply(message, data);
    // "Add ..." stays with the local parser so the app can show its confirm-and-save card.
    if (local.action || !llmEnabled()) return void res.json({ ...local, engine: 'local' });
    const history = (Array.isArray(req.body?.history) ? req.body.history : [])
      .filter((h: { role?: string; content?: unknown }) => (h?.role === 'user' || h?.role === 'assistant') && typeof h.content === 'string')
      .map((h: { role: 'user' | 'assistant'; content: string }) => ({ role: h.role, content: h.content.slice(0, 2000) }));
    const today = todayKey();
    const name = (id: string | null) => data.subjects.find((s) => s.id === id)?.name ?? null;
    const context = JSON.stringify({
      today,
      weekday: new Date().toLocaleDateString('en-ZA', { weekday: 'long' }),
      subjects: data.subjects.map((s) => ({ name: s.name, code: s.code, difficulty: s.difficulty, weeklyTargetHours: s.targetHours })),
      timetable: data.classes.map((c) => ({ day: c.day, start: c.start, end: c.end, subject: name(c.subjectId) ?? c.title, kind: c.kind, where: c.location })),
      openTasks: data.tasks.filter((t) => !t.done).slice(0, 40).map((t) => ({ title: t.title, subject: name(t.subjectId), due: t.due, priority: t.priority, minutes: t.estMinutes })),
      exams: data.exams.filter((e) => e.date >= addDays(today, -1)).map((e) => ({ title: e.title, subject: name(e.subjectId), date: e.date, time: e.time, venue: e.venue, confidence: e.confidence, topicsLeft: e.topics.filter((t) => !t.done).map((t) => t.name) })),
      planToday: data.plan.filter((b) => b.date === today).map((b) => ({ start: b.start, end: b.end, title: b.title, done: b.done })),
      insights: computeInsights(data).summary,
    });
    const text = await chat(message, context, history);
    res.json(text ? { text, intent: local.intent, suggestions: local.suggestions, engine: 'llm' } : { ...local, engine: 'local' });
  });

  r.post('/quick-add', (req, res) => {
    const text = clean(req.body?.text, 300);
    if (!text) throw badRequest({ text: 'Required' });
    res.json(parseQuickAdd(text, snapshot(db, uid(req)).subjects));
  });

  r.post('/notes/:id/summary', (req, res) => {
    const note = get(db, 'notes', uid(req), String(req.params.id).toLowerCase()) as Note | null;
    if (!note) throw notFound();
    res.json({ summary: summarize(note.body, 3), keyTerms: keyTerms(note.body), flashcards: flashcards(note.body) });
  });

  return r;
}

export type { PlanBlock };
