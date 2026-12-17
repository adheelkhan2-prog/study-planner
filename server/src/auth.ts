// Authentication and authorisation.
// - Passwords: bcrypt (cost 12), never stored or logged in plain text.
// - Sessions: signed JWT (HS256), 7-day expiry, sent as "Authorization: Bearer <token>".
// - Every request re-reads the user, so disabling an account or changing a role applies at once.
// - Roles: 'student' (own data only) and 'admin' (also the /api/admin routes).
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { Role, User } from '../../shared/types';
import type { DB } from './db';
import { HttpError } from './errors';

export interface AuthedRequest extends Request {
  user: User;
}

const TOKEN_TTL = '7d';
let devSecret: string | null = null;

export function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('Set JWT_SECRET (at least 32 characters) in production');
  if (!devSecret) {
    devSecret = crypto.randomBytes(48).toString('hex');
    if (process.env.NODE_ENV !== 'test') console.warn('JWT_SECRET not set: using a random secret (tokens reset when the server restarts).');
  }
  return devSecret;
}

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash);

export function signToken(user: Pick<User, 'id' | 'role'>): string {
  return jwt.sign({ sub: user.id, role: user.role }, jwtSecret(), { algorithm: 'HS256', expiresIn: TOKEN_TTL });
}

export const userFromRow = (r: Record<string, unknown>): User => ({
  id: r.id as string,
  email: r.email as string,
  name: r.name as string,
  role: r.role as Role,
  createdAt: Number(r.created_at),
});

/** Require a valid token; puts the user on req.user. */
export const requireAuth = (db: DB) => (req: Request, _res: Response, next: NextFunction) => {
  const h = req.headers.authorization ?? '';
  const m = h.match(/^Bearer (.+)$/);
  if (!m) return next(new HttpError(401, 'unauthenticated', 'Sign in first'));
  let sub: string;
  try {
    const p = jwt.verify(m[1], jwtSecret(), { algorithms: ['HS256'] }) as { sub: string };
    sub = p.sub;
  } catch {
    return next(new HttpError(401, 'invalid_token', 'Your session has expired. Sign in again.'));
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(sub) as Record<string, unknown> | undefined;
  if (!row) return next(new HttpError(401, 'invalid_token', 'This account no longer exists'));
  if (row.disabled) return next(new HttpError(403, 'account_disabled', 'This account has been disabled'));
  (req as AuthedRequest).user = userFromRow(row);
  next();
};

export const requireRole = (role: Role) => (req: Request, _res: Response, next: NextFunction) => {
  if ((req as AuthedRequest).user?.role !== role) return next(new HttpError(403, 'forbidden', 'You do not have access to this'));
  next();
};
