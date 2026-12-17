import request from 'supertest';
import { createApp } from '../src/app';
import { openDb } from '../src/db';

process.env.NODE_ENV = 'test';
process.env.AI_DISABLED = '1';

export function makeApp() {
  const db = openDb(':memory:');
  return { db, app: createApp(db) };
}

export async function register(app: ReturnType<typeof makeApp>['app'], email: string, password = 'Password1') {
  const r = await request(app).post('/api/auth/register').send({ name: email.split('@')[0], email, password, consent: true });
  return { token: r.body.token as string, user: r.body.user, res: r };
}
