// /api/auth: register, sign in, profile, password, export and delete (POPIA rights).
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { uuid } from '../../../shared/id';
import { clean, EMAIL, passwordProblem } from '../../../shared/validate';
import { checkPassword, hashPassword, requireAuth, signToken, userFromRow, type AuthedRequest } from '../auth';
import { audit, type DB } from '../db';
import { badRequest, HttpError } from '../errors';
import { snapshot } from '../repo';

export function authRoutes(db: DB) {
  const r = Router();
  // Slow down password guessing: 20 tries per 15 minutes per IP.
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: process.env.NODE_ENV === 'test' ? 1000 : 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'rate_limited', message: 'Too many attempts. Try again in a few minutes.' } } });

  r.post('/register', limiter, async (req, res) => {
    const name = clean(req.body?.name, 60);
    const email = clean(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const errors: Record<string, string> = {};
    if (!name) errors.name = 'Required';
    if (!EMAIL.test(email)) errors.email = 'Enter a valid email address';
    const pw = passwordProblem(password);
    if (pw) errors.password = pw;
    if (req.body?.consent !== true) errors.consent = 'Please accept the privacy notice to create an account';
    if (Object.keys(errors).length) throw badRequest(errors);
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'email_taken', 'An account with this email already exists', { email: 'Already registered' });
    const id = uuid();
    const now = Date.now();
    // The very first account on a fresh server becomes the admin.
    const first = !(db.prepare('SELECT 1 FROM users LIMIT 1').get());
    db.prepare('INSERT INTO users (id, email, name, password_hash, role, consent_at, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, email, name, await hashPassword(password), first ? 'admin' : 'student', now, now, now);
    audit(db, id, 'register', first ? 'first user: admin' : '', req.ip);
    const user = userFromRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>);
    res.status(201).json({ token: signToken(user), user });
  });

  r.post('/login', limiter, async (req, res) => {
    const email = clean(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) throw badRequest({ ...(email ? {} : { email: 'Required' }), ...(password ? {} : { password: 'Required' }) });
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
    // Same message whether the email or the password is wrong (no account discovery).
    if (!row || !(await checkPassword(password, row.password_hash as string))) {
      audit(db, (row?.id as string) ?? null, 'login_failed', email, req.ip);
      throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect');
    }
    if (row.disabled) throw new HttpError(403, 'account_disabled', 'This account has been disabled. Contact your administrator.');
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(Date.now(), row.id as string);
    audit(db, row.id as string, 'login', '', req.ip);
    const user = userFromRow(row);
    res.json({ token: signToken(user), user });
  });

  const auth = requireAuth(db);
  r.get('/me', auth, (req, res) => {
    res.json({ user: (req as AuthedRequest).user });
  });

  r.put('/me', auth, (req, res) => {
    const name = clean(req.body?.name, 60);
    if (!name) throw badRequest({ name: 'Required' });
    const u = (req as AuthedRequest).user;
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, u.id);
    res.json({ user: { ...u, name } });
  });

  r.put('/password', auth, async (req, res) => {
    const u = (req as AuthedRequest).user;
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as { password_hash: string };
    if (!(await checkPassword(String(req.body?.current ?? ''), row.password_hash))) throw new HttpError(401, 'invalid_credentials', 'Current password is incorrect', { current: 'Incorrect' });
    const next = String(req.body?.next ?? '');
    const pw = passwordProblem(next);
    if (pw) throw badRequest({ next: pw });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(next), u.id);
    audit(db, u.id, 'password_changed', '', req.ip);
    res.status(204).end();
  });

  // POPIA: access to your information (a full copy, machine-readable).
  r.get('/export', auth, (req, res) => {
    const u = (req as AuthedRequest).user;
    audit(db, u.id, 'export', '', req.ip);
    res.setHeader('Content-Disposition', 'attachment; filename="study-planner-export.json"');
    res.json({ exportedAt: new Date().toISOString(), user: u, data: snapshot(db, u.id) });
  });

  // POPIA: deletion. Cascading foreign keys remove every row the user owns.
  r.delete('/me', auth, async (req, res) => {
    const u = (req as AuthedRequest).user;
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as { password_hash: string };
    if (!(await checkPassword(String(req.body?.password ?? ''), row.password_hash))) throw new HttpError(401, 'invalid_credentials', 'Password is incorrect', { password: 'Incorrect' });
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
    audit(db, null, 'account_deleted', u.id, req.ip);
    res.status(204).end();
  });

  return r;
}
