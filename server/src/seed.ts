// Creates an admin and a demo student with a semester of example data.
//   npm run seed            (uses DB_FILE or ./data/study-planner.db)
// Passwords come from SEED_ADMIN_PASSWORD / SEED_DEMO_PASSWORD, or the defaults printed below.
import { uuid } from '../../shared/id';
import { exampleSemester } from '../../shared/sample';
import { IMPORT_ORDER, savePrefs, upsert } from './repo';
import { hashPassword } from './auth';
import { openDb, tx, type DB } from './db';

export async function seed(db: DB, opts: { adminPassword?: string; demoPassword?: string } = {}) {
  const adminPassword = opts.adminPassword ?? process.env.SEED_ADMIN_PASSWORD ?? 'Admin12345';
  const demoPassword = opts.demoPassword ?? process.env.SEED_DEMO_PASSWORD ?? 'Student123';
  const now = Date.now();
  const make = async (email: string, name: string, role: string, pw: string) => {
    const row = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (row) return { id: row.id, created: false };
    const id = uuid();
    db.prepare('INSERT INTO users (id, email, name, password_hash, role, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, email, name, await hashPassword(pw), role, now, now);
    return { id, created: true };
  };
  const admin = await make('admin@studyplanner.local', 'Admin', 'admin', adminPassword);
  const demo = await make('demo@studyplanner.local', 'Thandi', 'student', demoPassword);
  if (demo.created) {
    const data = exampleSemester();
    tx(db, () => {
      for (const c of IMPORT_ORDER) for (const item of data[c] as { id: string }[]) upsert(db, c, demo.id, item);
      savePrefs(db, demo.id, data.prefs);
    });
  }
  return { admin, demo, adminPassword, demoPassword };
}

if (process.argv[1]?.endsWith('seed.ts')) {
  const db = openDb(process.env.DB_FILE ?? 'data/study-planner.db');
  seed(db).then((r) => {
    console.log(r.admin.created ? `Admin:   admin@studyplanner.local / ${r.adminPassword}` : 'Admin already exists');
    console.log(r.demo.created ? `Student: demo@studyplanner.local / ${r.demoPassword} (with example data)` : 'Demo student already exists');
  });
}
