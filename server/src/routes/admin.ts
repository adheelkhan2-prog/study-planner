// /api/admin (admin role only): usage overview, user management and the audit log. Admins see
// counts and account details, never a student's notes, tasks or marks (data minimisation).
import { Router } from 'express';
import { isUuid } from '../../../shared/id';
import { requireAuth, requireRole, type AuthedRequest } from '../auth';
import { audit, type DB } from '../db';
import { badRequest, HttpError, notFound } from '../errors';

export function adminRoutes(db: DB) {
  const r = Router();
  r.use(requireAuth(db), requireRole('admin'));
  const count = (sql: string, ...a: (string | number)[]) => Number((db.prepare(sql).get(...a) as { n: number }).n);

  r.get('/stats', (_req, res) => {
    const weekAgo = Date.now() - 7 * 86400000;
    res.json({
      users: count('SELECT COUNT(*) n FROM users'),
      admins: count("SELECT COUNT(*) n FROM users WHERE role = 'admin'"),
      disabled: count('SELECT COUNT(*) n FROM users WHERE disabled = 1'),
      activeThisWeek: count('SELECT COUNT(*) n FROM users WHERE last_login_at >= ?', weekAgo),
      newThisWeek: count('SELECT COUNT(*) n FROM users WHERE created_at >= ?', weekAgo),
      tasks: count('SELECT COUNT(*) n FROM tasks'),
      tasksDone: count('SELECT COUNT(*) n FROM tasks WHERE done = 1'),
      exams: count('SELECT COUNT(*) n FROM exams'),
      notes: count('SELECT COUNT(*) n FROM notes'),
      studyMinutes: count('SELECT COALESCE(SUM(minutes), 0) n FROM study_sessions'),
      planBlocks: count('SELECT COUNT(*) n FROM plan_blocks'),
    });
  });

  r.get('/users', (req, res) => {
    const q = typeof req.query.q === 'string' ? `%${req.query.q.slice(0, 60)}%` : '%';
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.role, u.disabled, u.created_at, u.last_login_at,
          (SELECT COUNT(*) FROM tasks t WHERE t.user_id = u.id) AS tasks,
          (SELECT COALESCE(SUM(minutes), 0) FROM study_sessions s WHERE s.user_id = u.id) AS minutes
         FROM users u WHERE u.email LIKE ? OR u.name LIKE ? ORDER BY u.created_at DESC LIMIT 500`,
      )
      .all(q, q);
    res.json(rows.map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, disabled: u.disabled === 1, createdAt: Number(u.created_at), lastLoginAt: u.last_login_at == null ? null : Number(u.last_login_at), tasks: Number(u.tasks), studyMinutes: Number(u.minutes) })));
  });

  r.patch('/users/:id', (req, res) => {
    const me = (req as unknown as AuthedRequest).user;
    const id = String(req.params.id);
    if (!isUuid(id)) throw badRequest({ id: 'Must be an id' });
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) throw notFound('User not found');
    const { role, disabled } = req.body ?? {};
    if (role != null && role !== 'student' && role !== 'admin') throw badRequest({ role: 'Must be student or admin' });
    if (disabled != null && typeof disabled !== 'boolean') throw badRequest({ disabled: 'Must be true or false' });
    if (id === me.id && (role === 'student' || disabled === true)) throw new HttpError(409, 'conflict', "You can't remove your own admin access");
    if (role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
    if (disabled != null) db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, id);
    audit(db, me.id, 'admin_update_user', `${id} ${JSON.stringify({ role, disabled })}`, req.ip);
    const u = db.prepare('SELECT id, email, name, role, disabled, created_at FROM users WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ id: u.id, email: u.email, name: u.name, role: u.role, disabled: u.disabled === 1, createdAt: Number(u.created_at) });
  });

  r.delete('/users/:id', (req, res) => {
    const me = (req as unknown as AuthedRequest).user;
    const id = String(req.params.id);
    if (id === me.id) throw new HttpError(409, 'conflict', "You can't delete your own account here");
    if (!Number(db.prepare('DELETE FROM users WHERE id = ?').run(id).changes)) throw notFound('User not found');
    audit(db, me.id, 'admin_delete_user', id, req.ip);
    res.status(204).end();
  });

  r.get('/audit', (_req, res) => {
    res.json(db.prepare('SELECT a.id, a.action, a.detail, a.at, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 200').all());
  });

  return r;
}
