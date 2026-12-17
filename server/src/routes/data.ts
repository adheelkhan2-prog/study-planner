// /api/data, /api/prefs and /api/:collection - the student's own records.
// GET list / GET one / POST create / PUT upsert (idempotent, used by the app's offline sync queue)
// / PATCH partial update / DELETE. Bodies are validated with the same rules the app uses.
import { Router } from 'express';
import { isDateKey } from '../../../shared/dates';
import { uuid, isUuid } from '../../../shared/id';
import { COLLECTIONS, type Collection, type Data } from '../../../shared/types';
import { validatePrefs, VALIDATORS } from '../../../shared/validate';
import { requireAuth, type AuthedRequest } from '../auth';
import { audit, tx, type DB } from '../db';
import { badRequest, HttpError, notFound } from '../errors';
import { get, getPrefs, IMPORT_ORDER, list, MAPPERS, remove, savePrefs, snapshot, upsert, wipe } from '../repo';

const tableOf = (c: Collection) => MAPPERS[c].table;

const isCollection = (c: string): c is Collection => (COLLECTIONS as readonly string[]).includes(c);

export function dataRoutes(db: DB) {
  const r = Router();
  r.use(requireAuth(db));
  const uid = (req: unknown) => (req as AuthedRequest).user.id;

  // Everything at once (the app's first load after sign-in).
  r.get('/data', (req, res) => {
    res.json(snapshot(db, uid(req)));
  });

  // Upload the phone's data into the account. mode=merge keeps newer records; replace wipes first.
  r.post('/data/import', (req, res) => {
    const userId = uid(req);
    const input = (req.body?.data ?? {}) as Partial<Data>;
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const counts: Record<string, number> = {};
    const problems: string[] = [];
    tx(db, () => {
      if (mode === 'replace') {
        for (const c of [...IMPORT_ORDER].reverse()) db.prepare(`DELETE FROM ${tableOf(c)} WHERE user_id = ?`).run(userId);
      }
      for (const c of IMPORT_ORDER) {
        counts[c] = 0;
        const items = Array.isArray(input[c]) ? (input[c] as unknown[]).slice(0, 5000) : [];
        for (const raw of items) {
          const v = VALIDATORS[c]((raw ?? {}) as Record<string, unknown>);
          if (!v.ok) {
            problems.push(`${c}: ${Object.entries(v.errors).map(([k, m]) => `${k} ${m}`).join(', ')}`);
            continue;
          }
          const value = v.value as { id: string; updatedAt: number };
          const existing = get(db, c, userId, value.id) as { updatedAt: number } | null;
          if (existing && existing.updatedAt > value.updatedAt) continue;
          try {
            upsert(db, c, userId, value as never);
            counts[c]++;
          } catch (e) {
            problems.push(`${c}: ${(e as Error).message}`);
          }
        }
      }
      if (input.prefs) {
        const p = validatePrefs(input.prefs as unknown as Record<string, unknown>);
        if (p.ok) savePrefs(db, userId, p.value);
      }
    });
    audit(db, userId, 'import', `${mode} ${JSON.stringify(counts)}`, req.ip);
    res.json({ mode, imported: counts, skipped: problems.slice(0, 50) });
  });

  // Delete all study data but keep the account.
  r.delete('/data', (req, res) => {
    wipe(db, uid(req));
    audit(db, uid(req), 'wipe', '', req.ip);
    res.status(204).end();
  });

  r.get('/prefs', (req, res) => {
    res.json(getPrefs(db, uid(req)));
  });
  r.put('/prefs', (req, res) => {
    const v = validatePrefs({ ...(req.body ?? {}), updatedAt: Date.now() });
    if (!v.ok) throw badRequest(v.errors);
    savePrefs(db, uid(req), v.value);
    res.json(v.value);
  });

  r.get('/:collection', (req, res) => {
    const c = req.params.collection as string;
    if (!isCollection(c)) throw notFound('No such collection');
    const q = req.query as Record<string, string | undefined>;
    for (const k of ['from', 'to'] as const) if (q[k] && !isDateKey(q[k])) throw badRequest({ [k]: 'Use YYYY-MM-DD' });
    if (q.subjectId && !isUuid(q.subjectId)) throw badRequest({ subjectId: 'Must be an id' });
    const limit = q.limit ? Number(q.limit) : undefined;
    if (limit != null && (!Number.isInteger(limit) || limit < 1)) throw badRequest({ limit: 'Must be a positive whole number' });
    res.json(list(db, c, uid(req), { from: q.from, to: q.to, subjectId: q.subjectId, limit }));
  });

  r.get('/:collection/:id', (req, res) => {
    const c = req.params.collection as string;
    if (!isCollection(c)) throw notFound('No such collection');
    const item = get(db, c, uid(req), String(req.params.id).toLowerCase());
    if (!item) throw notFound();
    res.json(item);
  });

  r.post('/:collection', (req, res) => {
    const c = req.params.collection as string;
    if (!isCollection(c)) throw notFound('No such collection');
    const body = { ...(req.body ?? {}), id: req.body?.id ?? uuid() };
    const v = VALIDATORS[c](body);
    if (!v.ok) throw badRequest(v.errors);
    const value = v.value as { id: string };
    if (get(db, c, uid(req), value.id)) throw new HttpError(409, 'conflict', 'A record with this id already exists. Use PUT to replace it.');
    upsert(db, c, uid(req), value);
    res.status(201).location(`/api/${c}/${value.id}`).json(get(db, c, uid(req), value.id));
  });

  r.put('/:collection/:id', (req, res) => {
    const c = req.params.collection as string;
    if (!isCollection(c)) throw notFound('No such collection');
    const id = String(req.params.id).toLowerCase();
    if (req.body?.id && String(req.body.id).toLowerCase() !== id) throw badRequest({ id: 'Does not match the URL' });
    const v = VALIDATORS[c]({ ...(req.body ?? {}), id });
    if (!v.ok) throw badRequest(v.errors);
    const how = upsert(db, c, uid(req), v.value as { id: string });
    res.status(how === 'created' ? 201 : 200).json(get(db, c, uid(req), id));
  });

  r.patch('/:collection/:id', (req, res) => {
    const c = req.params.collection as string;
    if (!isCollection(c)) throw notFound('No such collection');
    const id = String(req.params.id).toLowerCase();
    const current = get(db, c, uid(req), id);
    if (!current) throw notFound();
    const v = VALIDATORS[c]({ ...current, ...(req.body ?? {}), id, updatedAt: Date.now() });
    if (!v.ok) throw badRequest(v.errors);
    upsert(db, c, uid(req), v.value as { id: string });
    res.json(get(db, c, uid(req), id));
  });

  r.delete('/:collection/:id', (req, res) => {
    const c = req.params.collection as string;
    if (!isCollection(c)) throw notFound('No such collection');
    if (!remove(db, c, uid(req), String(req.params.id).toLowerCase())) throw notFound();
    res.status(204).end();
  });

  return r;
}

