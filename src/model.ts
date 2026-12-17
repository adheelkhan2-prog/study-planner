// Pure state changes on the app's data (no React, no storage), so they are easy to test.
import { toMin } from '../shared/dates';
import type { Collection, Data, PlanBlock, RecordOf } from '../shared/types';

export type OutboxOp =
  | { kind: 'put'; collection: Collection; id: string; body: unknown }
  | { kind: 'delete'; collection: Collection; id: string }
  | { kind: 'prefs' };

/** Insert or replace a record by id (stamps updatedAt). */
export function upsertRecord<C extends Collection>(data: Data, c: C, item: RecordOf<C>, now = Date.now()): Data {
  const list = data[c] as RecordOf<C>[];
  const stamped = { ...item, updatedAt: now } as RecordOf<C>;
  const i = list.findIndex((x) => x.id === item.id);
  const next = i >= 0 ? list.map((x, j) => (j === i ? stamped : x)) : [...list, stamped];
  return { ...data, [c]: next };
}

/**
 * Remove a record and fix what pointed at it, the same way the server's foreign keys do: a deleted
 * subject leaves its tasks/classes/... without a subject; a deleted task or exam unlinks plan blocks
 * and sessions. Returns the new data and the records that changed because of it (to sync).
 */
export function removeRecord(data: Data, c: Collection, id: string, now = Date.now()): { data: Data; touched: OutboxOp[] } {
  const next: Data = { ...data, [c]: (data[c] as { id: string }[]).filter((x) => x.id !== id) } as Data;
  const touched: OutboxOp[] = [];
  const unlink = <K extends Collection>(k: K, field: string) => {
    const list = next[k] as unknown as Record<string, unknown>[];
    let changed = false;
    const out = list.map((x) => {
      if (x[field] !== id) return x;
      changed = true;
      const y = { ...x, [field]: null, updatedAt: now };
      touched.push({ kind: 'put', collection: k, id: y.id as string, body: y });
      return y;
    });
    if (changed) (next as unknown as Record<string, unknown>)[k] = out;
  };
  if (c === 'subjects') for (const k of ['classes', 'tasks', 'exams', 'notes', 'sessions', 'assessments', 'plan'] as const) unlink(k, 'subjectId');
  if (c === 'tasks') {
    unlink('sessions', 'taskId');
    unlink('plan', 'taskId');
  }
  if (c === 'exams') unlink('plan', 'examId');
  return { data: next, touched };
}

/**
 * Put a generated plan in place: unfinished blocks in [from, to] are replaced; finished ones stay.
 * Returns the outbox operations needed to mirror the change on the server.
 */
export function applyPlan(data: Data, blocks: PlanBlock[], from: string, to: string): { data: Data; ops: OutboxOp[] } {
  const ops: OutboxOp[] = [];
  const keep = data.plan.filter((b) => b.done || b.date < from || b.date > to);
  for (const b of data.plan) if (!keep.includes(b)) ops.push({ kind: 'delete', collection: 'plan', id: b.id });
  for (const b of blocks) ops.push({ kind: 'put', collection: 'plan', id: b.id, body: b });
  const plan = [...keep, ...blocks].sort((a, b) => (a.date === b.date ? toMin(a.start) - toMin(b.start) : a.date < b.date ? -1 : 1));
  return { data: { ...data, plan }, ops };
}

/** Collapse an outbox: only the last operation per record matters. */
export function compactOutbox(ops: OutboxOp[]): OutboxOp[] {
  const seen = new Set<string>();
  const out: OutboxOp[] = [];
  for (let i = ops.length - 1; i >= 0; i--) {
    const o = ops[i];
    const key = o.kind === 'prefs' ? 'prefs' : `${o.collection}:${o.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.unshift(o);
  }
  // Records must reach the server after the ones they point at: subjects first, plan last.
  const rank: Record<string, number> = { subjects: 0, classes: 1, tasks: 1, exams: 1, notes: 2, sessions: 2, assessments: 2, plan: 3 };
  return out
    .map((o, i) => ({ o, i }))
    .sort((a, b) => {
      const ra = a.o.kind === 'put' ? rank[a.o.collection] : a.o.kind === 'delete' ? 4 - rank[a.o.collection] + 10 : -1;
      const rb = b.o.kind === 'put' ? rank[b.o.collection] : b.o.kind === 'delete' ? 4 - rank[b.o.collection] + 10 : -1;
      return ra - rb || a.i - b.i;
    })
    .map((x) => x.o);
}
