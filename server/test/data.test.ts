import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { uuid } from '../../shared/id';
import { sampleData } from '../../shared/sample';
import { makeApp, register } from './helpers';

async function student() {
  const { app, db } = makeApp();
  await register(app, 'admin@uni.ac.za');
  const { token } = await register(app, 'me@uni.ac.za');
  return { app, db, auth: { Authorization: `Bearer ${token}` } };
}

describe('collections CRUD', () => {
  it('creates, reads, updates and deletes a task with proper status codes', async () => {
    const { app, auth } = await student();
    const s = await request(app).post('/api/subjects').set(auth).send({ name: 'Databases', code: 'DBMS301', color: '#00A3A3' });
    assert.equal(s.status, 201);
    const created = await request(app).post('/api/tasks').set(auth).send({ title: 'ERD', subjectId: s.body.id, due: '2026-05-01', priority: 'high' });
    assert.equal(created.status, 201);
    assert.match(created.headers.location, /\/api\/tasks\//);
    const id = created.body.id;
    assert.equal((await request(app).get(`/api/tasks/${id}`).set(auth)).body.title, 'ERD');
    const patched = await request(app).patch(`/api/tasks/${id}`).set(auth).send({ done: true });
    assert.equal(patched.body.done, true);
    assert.ok(patched.body.doneAt);
    const list = await request(app).get('/api/tasks?from=2026-04-01&to=2026-05-31').set(auth);
    assert.equal(list.body.length, 1);
    assert.equal((await request(app).delete(`/api/tasks/${id}`).set(auth)).status, 204);
    assert.equal((await request(app).get(`/api/tasks/${id}`).set(auth)).status, 404);
    assert.equal((await request(app).delete(`/api/tasks/${id}`).set(auth)).status, 404);
  });

  it('PUT upserts idempotently (201 then 200)', async () => {
    const { app, auth } = await student();
    const id = uuid();
    const body = { title: 'Read ch. 3', priority: 'low' };
    assert.equal((await request(app).put(`/api/tasks/${id}`).set(auth).send(body)).status, 201);
    assert.equal((await request(app).put(`/api/tasks/${id}`).set(auth).send(body)).status, 200);
    assert.equal((await request(app).get('/api/tasks').set(auth)).body.length, 1);
  });

  it('returns 400 with field errors and rejects unknown collections', async () => {
    const { app, auth } = await student();
    const r = await request(app).post('/api/exams').set(auth).send({ title: '', date: '2026-13-01', confidence: 9 });
    assert.equal(r.status, 400);
    assert.ok(r.body.error.fields.title && r.body.error.fields.date && r.body.error.fields.confidence);
    assert.equal((await request(app).get('/api/passwords').set(auth)).status, 404);
    assert.equal((await request(app).get('/api/tasks?from=yesterday').set(auth)).status, 400);
  });

  it('keeps exam topics, reminders and note tags in child tables', async () => {
    const { app, auth, db } = await student();
    const e = await request(app)
      .post('/api/exams')
      .set(auth)
      .send({ title: 'Networks', date: '2026-06-10', time: '09:00', topics: [{ id: uuid(), name: 'VLANs' }, { id: uuid(), name: 'OSPF', done: true }], reminders: [1440, 60] });
    assert.equal(e.status, 201);
    assert.deepEqual(e.body.topics.map((t: { name: string }) => t.name), ['VLANs', 'OSPF']);
    assert.deepEqual(e.body.reminders, [1440, 60]);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM exam_topics').get() as { n: number }).n, 2);
    const n = await request(app).post('/api/notes').set(auth).send({ title: 'OSI', body: 'Seven layers', tags: ['#Exam', 'theory', 'exam'] });
    assert.deepEqual(n.body.tags, ['exam', 'theory']);
  });

  it('never shows or changes another student\'s records', async () => {
    const { app, auth } = await student();
    const { token } = await register(app, 'other@uni.ac.za');
    const other = { Authorization: `Bearer ${token}` };
    const t = await request(app).post('/api/tasks').set(auth).send({ title: 'Mine' });
    assert.equal((await request(app).get(`/api/tasks/${t.body.id}`).set(other)).status, 404);
    assert.equal((await request(app).put(`/api/tasks/${t.body.id}`).set(other).send({ title: 'Hijack' })).status, 409);
    assert.equal((await request(app).delete(`/api/tasks/${t.body.id}`).set(other)).status, 404);
    assert.equal((await request(app).get('/api/tasks').set(other)).body.length, 0);
    // Linking to someone else's subject is refused too.
    const s = await request(app).post('/api/subjects').set(auth).send({ name: 'Private' });
    assert.equal((await request(app).post('/api/tasks').set(other).send({ title: 'x', subjectId: s.body.id })).status, 400);
  });

  it('imports a whole phone dataset and returns it as one snapshot', async () => {
    const { app, auth } = await student();
    const data = sampleData();
    const r = await request(app).post('/api/data/import').set(auth).send({ data, mode: 'merge' });
    assert.equal(r.status, 200);
    assert.equal(r.body.imported.subjects, data.subjects.length);
    assert.equal(r.body.imported.sessions, data.sessions.length);
    assert.deepEqual(r.body.skipped, []);
    const snap = await request(app).get('/api/data').set(auth);
    assert.equal(snap.body.tasks.length, data.tasks.length);
    assert.equal(snap.body.prefs.displayName, 'Thandi');
    // Deleting a subject keeps its tasks (subject becomes null), as the schema says.
    await request(app).delete(`/api/subjects/${data.subjects[0].id}`).set(auth).expect(204);
    const tasks = (await request(app).get('/api/tasks').set(auth)).body as { subjectId: string | null }[];
    assert.equal(tasks.length, data.tasks.length);
    assert.ok(tasks.some((t) => t.subjectId === null));
  });

  it('saves and validates preferences', async () => {
    const { app, auth } = await student();
    assert.equal((await request(app).put('/api/prefs').set(auth).send({ sessionMinutes: 5 })).status, 400);
    const ok = await request(app).put('/api/prefs').set(auth).send({ sessionMinutes: 25, studyDays: [0, 1, 2] });
    assert.equal(ok.status, 200);
    assert.equal((await request(app).get('/api/prefs').set(auth)).body.sessionMinutes, 25);
  });
});
