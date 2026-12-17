import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp, register } from './helpers';

describe('auth', () => {
  it('registers (first user is admin), logs in and reads /me', async () => {
    const { app } = makeApp();
    const a = await register(app, 'first@uni.ac.za');
    assert.equal(a.res.status, 201);
    assert.equal(a.user.role, 'admin');
    const b = await register(app, 'second@uni.ac.za');
    assert.equal(b.user.role, 'student');
    const login = await request(app).post('/api/auth/login').send({ email: 'SECOND@uni.ac.za', password: 'Password1' });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    assert.equal(me.body.user.email, 'second@uni.ac.za');
    assert.equal(me.body.user.password_hash, undefined);
  });

  it('validates registration', async () => {
    const { app } = makeApp();
    const r = await request(app).post('/api/auth/register').send({ name: '', email: 'bad', password: 'short' });
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['consent', 'email', 'name', 'password']);
  });

  it('rejects duplicate emails with 409', async () => {
    const { app } = makeApp();
    await register(app, 'x@uni.ac.za');
    assert.equal((await register(app, 'X@uni.ac.za')).res.status, 409);
  });

  it('gives one message for a wrong email or password (401)', async () => {
    const { app } = makeApp();
    await register(app, 'x@uni.ac.za');
    const a = await request(app).post('/api/auth/login').send({ email: 'x@uni.ac.za', password: 'Wrong1234' });
    const b = await request(app).post('/api/auth/login').send({ email: 'nobody@uni.ac.za', password: 'Wrong1234' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error.message, b.body.error.message);
  });

  it('stores only a bcrypt hash', async () => {
    const { app, db } = makeApp();
    await register(app, 'x@uni.ac.za', 'Secret12345');
    const row = db.prepare('SELECT password_hash FROM users').get() as { password_hash: string };
    assert.match(row.password_hash, /^\$2[aby]\$12\$/);
    assert.ok(!row.password_hash.includes('Secret12345'));
  });

  it('refuses missing and forged tokens', async () => {
    const { app } = makeApp();
    assert.equal((await request(app).get('/api/tasks')).status, 401);
    const forged = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.';
    assert.equal((await request(app).get('/api/tasks').set('Authorization', `Bearer ${forged}`)).status, 401);
  });

  it('changes password and deletes the account with all its data', async () => {
    const { app, db } = makeApp();
    await register(app, 'admin@uni.ac.za');
    const { token } = await register(app, 'x@uni.ac.za');
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).post('/api/tasks').set(auth).send({ title: 'Essay' }).expect(201);
    await request(app).put('/api/auth/password').set(auth).send({ current: 'nope', next: 'Newpass123' }).expect(401);
    await request(app).put('/api/auth/password').set(auth).send({ current: 'Password1', next: 'Newpass123' }).expect(204);
    await request(app).post('/api/auth/login').send({ email: 'x@uni.ac.za', password: 'Newpass123' }).expect(200);
    const exp = await request(app).get('/api/auth/export').set(auth).expect(200);
    assert.equal(exp.body.data.tasks.length, 1);
    await request(app).delete('/api/auth/me').set(auth).send({ password: 'Newpass123' }).expect(204);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM tasks').get() as { n: number }).n, 0);
    await request(app).get('/api/auth/me').set(auth).expect(401);
  });
});
