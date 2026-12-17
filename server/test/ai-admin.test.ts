import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { sampleData } from '../../shared/sample';
import { seed } from '../src/seed';
import { makeApp, register } from './helpers';

describe('AI endpoints', () => {
  it('generates and saves a schedule, gives insights, answers the assistant', async () => {
    const { app } = makeApp();
    await register(app, 'admin@uni.ac.za');
    const { token } = await register(app, 'me@uni.ac.za');
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).post('/api/data/import').set(auth).send({ data: sampleData() }).expect(200);

    const plan = await request(app).post('/api/ai/schedule').set(auth).send({ days: 7, save: true });
    assert.equal(plan.status, 200);
    assert.ok(plan.body.blocks.length > 0);
    assert.equal(plan.body.engine, 'local');
    const saved = await request(app).get('/api/plan').set(auth);
    assert.equal(saved.body.length, plan.body.blocks.length);
    // Running it again replaces (not duplicates) the unfinished blocks.
    await request(app).post('/api/ai/schedule').set(auth).send({ days: 7, save: true });
    assert.equal((await request(app).get('/api/plan').set(auth)).body.length, plan.body.blocks.length);
    assert.equal((await request(app).post('/api/ai/schedule').set(auth).send({ days: 99 })).status, 400);

    const ins = await request(app).get('/api/ai/insights').set(auth);
    assert.equal(ins.status, 200);
    assert.ok(ins.body.score >= 0 && ins.body.score <= 100);
    assert.equal(ins.body.subjects.length, 5);

    const a = await request(app).post('/api/ai/assistant').set(auth).send({ message: "what's due this week?" });
    assert.equal(a.body.intent, 'due');
    const add = await request(app).post('/api/ai/assistant').set(auth).send({ message: 'add revise OSPF tomorrow !high' });
    assert.equal(add.body.action.item.priority, 'high');
    const q = await request(app).post('/api/ai/quick-add').set(auth).send({ text: 'Networks test on 20 June 9am' });
    assert.equal(q.body.kind, 'exam');

    const note = (await request(app).get('/api/notes').set(auth)).body.find((n: { title: string }) => n.title === 'Normalisation cheat sheet');
    const sum = await request(app).post(`/api/ai/notes/${note.id}/summary`).set(auth);
    assert.equal(sum.body.summary.length, 3);
    assert.ok(sum.body.flashcards.length >= 4);
  });
});

describe('admin', () => {
  it('is admin-only and can disable and re-enable a user', async () => {
    const { app } = makeApp();
    const admin = await register(app, 'admin@uni.ac.za');
    const st = await register(app, 'me@uni.ac.za');
    const A = { Authorization: `Bearer ${admin.token}` };
    const S = { Authorization: `Bearer ${st.token}` };
    assert.equal((await request(app).get('/api/admin/stats').set(S)).status, 403);
    const stats = await request(app).get('/api/admin/stats').set(A);
    assert.equal(stats.body.users, 2);
    const users = await request(app).get('/api/admin/users').set(A);
    assert.equal(users.body.length, 2);
    assert.equal(users.body[0].password_hash, undefined);
    await request(app).patch(`/api/admin/users/${st.user.id}`).set(A).send({ disabled: true }).expect(200);
    assert.equal((await request(app).get('/api/tasks').set(S)).status, 403);
    assert.equal((await request(app).post('/api/auth/login').send({ email: 'me@uni.ac.za', password: 'Password1' })).status, 403);
    await request(app).patch(`/api/admin/users/${st.user.id}`).set(A).send({ disabled: false }).expect(200);
    assert.equal((await request(app).get('/api/tasks').set(S)).status, 200);
    assert.equal((await request(app).patch(`/api/admin/users/${admin.user.id}`).set(A).send({ role: 'student' })).status, 409);
    const log = await request(app).get('/api/admin/audit').set(A);
    assert.ok(log.body.some((e: { action: string }) => e.action === 'admin_update_user'));
    await request(app).delete(`/api/admin/users/${st.user.id}`).set(A).expect(204);
  });

  it('seeds an admin and a demo student', async () => {
    const { app, db } = makeApp();
    await seed(db, { adminPassword: 'Admin12345', demoPassword: 'Student123' });
    const r = await request(app).post('/api/auth/login').send({ email: 'demo@studyplanner.local', password: 'Student123' });
    assert.equal(r.status, 200);
    const snap = await request(app).get('/api/data').set({ Authorization: `Bearer ${r.body.token}` });
    assert.equal(snap.body.subjects.length, 5);
  });
});

describe('misc', () => {
  it('health, 404 and bad JSON', async () => {
    const { app } = makeApp();
    assert.equal((await request(app).get('/api/health')).body.ok, true);
    assert.equal((await request(app).get('/nope')).status, 404);
    assert.equal((await request(app).get('/api/nope/x/y')).status, 401); // sign-in is checked before routes are revealed
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'bad_json');
  });
});
