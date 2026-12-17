import { emptyData, type Data, type PlanBlock, type Subject, type Task } from '../../shared/types';
import { applyPlan, compactOutbox, removeRecord, upsertRecord, type OutboxOp } from '../model';

const subject = (id: string): Subject => ({ id, name: `S ${id}`, code: '', color: '#6C5CE7', difficulty: 3, targetHours: 3, updatedAt: 1 });
const task = (id: string, subjectId: string | null = null): Task => ({ id, title: `T ${id}`, subjectId, due: null, dueTime: null, priority: 'medium', estMinutes: 60, done: false, doneAt: null, notes: '', createdAt: 1, updatedAt: 1 });
const block = (id: string, date: string, done = false, taskId: string | null = null): PlanBlock => ({ id, date, start: '09:00', end: '10:00', subjectId: null, kind: 'study', taskId, examId: null, title: 'b', reason: '', done, updatedAt: 1 });

describe('upsertRecord', () => {
  it('adds new records and replaces existing ones by id, stamping updatedAt', () => {
    let d = upsertRecord(emptyData(), 'subjects', subject('a'), 100);
    expect(d.subjects).toHaveLength(1);
    expect(d.subjects[0].updatedAt).toBe(100);
    d = upsertRecord(d, 'subjects', { ...subject('a'), name: 'Renamed' }, 200);
    expect(d.subjects).toHaveLength(1);
    expect(d.subjects[0]).toMatchObject({ name: 'Renamed', updatedAt: 200 });
  });
});

describe('removeRecord', () => {
  it('unlinks what pointed at a deleted subject and reports the changed records', () => {
    const d: Data = { ...emptyData(), subjects: [subject('s')], tasks: [task('t1', 's'), task('t2', null)] };
    const r = removeRecord(d, 'subjects', 's', 5);
    expect(r.data.subjects).toHaveLength(0);
    expect(r.data.tasks.map((t) => t.subjectId)).toEqual([null, null]);
    expect(r.touched).toEqual([expect.objectContaining({ kind: 'put', collection: 'tasks', id: 't1' })]);
  });
  it('unlinks plan blocks and sessions from a deleted task', () => {
    const d: Data = { ...emptyData(), tasks: [task('t')], plan: [block('b', '2026-12-01', false, 't')] };
    const r = removeRecord(d, 'tasks', 't');
    expect(r.data.plan[0].taskId).toBeNull();
    expect(r.touched.map((o) => (o.kind === 'put' ? o.collection : ''))).toEqual(['plan']);
  });
});

describe('applyPlan', () => {
  it('replaces unfinished blocks in range, keeps finished ones and those outside', () => {
    const d: Data = { ...emptyData(), plan: [block('old', '2026-12-02'), block('done', '2026-12-02', true), block('later', '2026-12-20')] };
    const r = applyPlan(d, [block('new', '2026-12-03')], '2026-12-01', '2026-12-07');
    expect(r.data.plan.map((b) => b.id).sort()).toEqual(['done', 'later', 'new']);
    expect(r.ops).toEqual([
      { kind: 'delete', collection: 'plan', id: 'old' },
      expect.objectContaining({ kind: 'put', collection: 'plan', id: 'new' }),
    ]);
  });
});

describe('compactOutbox', () => {
  it('keeps only the last operation per record', () => {
    const ops: OutboxOp[] = [
      { kind: 'put', collection: 'tasks', id: 'a', body: 1 },
      { kind: 'put', collection: 'tasks', id: 'a', body: 2 },
      { kind: 'prefs' },
      { kind: 'prefs' },
    ];
    const out = compactOutbox(ops);
    expect(out).toHaveLength(2);
    expect(out).toContainEqual({ kind: 'put', collection: 'tasks', id: 'a', body: 2 });
  });
  it('sends parents before children and deletes children before parents', () => {
    const out = compactOutbox([
      { kind: 'put', collection: 'plan', id: 'p', body: {} },
      { kind: 'put', collection: 'tasks', id: 't', body: {} },
      { kind: 'put', collection: 'subjects', id: 's', body: {} },
      { kind: 'delete', collection: 'subjects', id: 'x' },
      { kind: 'delete', collection: 'plan', id: 'y' },
    ]);
    expect(out.map((o) => (o.kind === 'prefs' ? 'prefs' : `${o.kind}:${o.collection}`))).toEqual(['put:subjects', 'put:tasks', 'put:plan', 'delete:plan', 'delete:subjects']);
  });
  it('a delete after a put wins', () => {
    const out = compactOutbox([
      { kind: 'put', collection: 'notes', id: 'n', body: {} },
      { kind: 'delete', collection: 'notes', id: 'n' },
    ]);
    expect(out).toEqual([{ kind: 'delete', collection: 'notes', id: 'n' }]);
  });
});
