// API audit: about 100 checks against a running server with an EMPTY database (the first account
// registered becomes the admin). Covers validation, sanitising, ownership isolation, roles, sync,
// cascades, the AI endpoints, import/export and the login rate limit.
//   (cd server && DB_FILE=/tmp/api-audit.db PORT=4000 npm start)
//   node e2e/api-audit.mjs                                         # exits 1 if anything fails
const A = 'http://localhost:4000/api';
let pass = 0, fail = 0;
const req = async (method, path, { token, body, raw } = {}) => {
  const r = await fetch(A + path, { method, headers: { ...(body !== undefined || raw ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  let j = null; const t = await r.text(); try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { s: r.status, j, h: r.headers };
};
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const uuid = () => crypto.randomUUID();
const t0 = Date.now();
// accounts
const adminEmail = `admin${t0}@example.com`, stuEmail = `stu${t0}@example.com`, stu2Email = `stu2${t0}@example.com`;
const h = await req('GET', '/health'); check('health', h.s === 200 && h.j.ok);
check('no consent 400', (await req('POST', '/auth/register', { body: { name: 'X', email: `x${t0}@e.com`, password: 'Password1' } })).s === 400);
check('weak password 400', (await req('POST', '/auth/register', { body: { name: 'X', email: `y${t0}@e.com`, password: 'abc', consent: true } })).s === 400);
check('bad email 400', (await req('POST', '/auth/register', { body: { name: 'X', email: 'nope', password: 'Password1', consent: true } })).s === 400);
const reg = async (e) => (await req('POST', '/auth/register', { body: { name: '<b>Thandi</b>', email: e, password: 'Password1', consent: true } }));
const ra = await reg(adminEmail); check('register 201', ra.s === 201, ra.s + JSON.stringify(ra.j));
const admin = (await req('POST', '/auth/login', { body: { email: adminEmail, password: 'Password1' } })).j;
check('name sanitised', !String(ra.j.user?.name).includes('<'), ra.j.user?.name);
const rs = await reg(stuEmail); const stu = rs.j; const stu2 = (await reg(stu2Email)).j;
check('dup email 409', (await reg(stuEmail)).s === 409);
check('email case-insensitive login', (await req('POST', '/auth/login', { body: { email: stuEmail.toUpperCase(), password: 'Password1' } })).s === 200);
const wrongPw = await req('POST', '/auth/login', { body: { email: stuEmail, password: 'Wrong1234' } });
const noUser = await req('POST', '/auth/login', { body: { email: 'none@e.com', password: 'Wrong1234' } });
check('login 401 same msg', wrongPw.s === 401 && noUser.s === 401 && wrongPw.j.error.message === noUser.j.error.message);
check('me', (await req('GET', '/auth/me', { token: stu.token })).j?.user?.email === stuEmail || (await req('GET', '/auth/me', { token: stu.token })).j?.email === stuEmail);
check('me update', [200, 204].includes((await req('PUT', '/auth/me', { token: stu.token, body: { name: 'Thandi M' } })).s));
check('no token 401', (await req('GET', '/data')).s === 401);
check('bad token 401', (await req('GET', '/data', { token: 'abc.def.ghi' })).s === 401);
check('bad json 400', (await req('POST', '/auth/login', { raw: '{bad' })).s === 400);
check('unknown route 404', (await req('GET', '/nope', { token: stu.token })).s === 404);
// CRUD across every collection
const subj = { id: uuid(), name: 'Databases', code: 'DBMS301', color: '#00A3A3', difficulty: 3, targetHours: 3 };
let r = await req('POST', '/subjects', { token: stu.token, body: subj }); check('POST subject 201+Location', r.s === 201 && r.h.get('location'), r.s + JSON.stringify(r.j));
const recs = {
  classes: { id: uuid(), subjectId: subj.id, title: '', kind: 'lecture', day: 0, start: '08:00', end: '09:45', location: 'B201' },
  tasks: { id: uuid(), title: 'ERD', subjectId: subj.id, due: '2027-01-20', dueTime: '23:59', priority: 'high', estMinutes: 120, done: false, doneAt: null, notes: '', createdAt: Date.now() },
  exams: { id: uuid(), subjectId: subj.id, title: 'Test 2', date: '2027-01-25', time: '09:00', venue: 'Hall', durationMin: 120, weight: 50, confidence: 3, topics: [{ id: uuid(), name: 'SQL', done: false }], reminders: [1440, 120], score: null },
  notes: { id: uuid(), subjectId: subj.id, title: 'Norm', body: 'Primary key: a column that identifies a row.\n1NF: atomic values.', tags: ['exam'], pinned: false },
  sessions: { id: uuid(), subjectId: subj.id, taskId: null, date: '2026-12-18', start: '10:00', minutes: 50, focus: 4, source: 'timer' },
  assessments: { id: uuid(), subjectId: subj.id, title: 'A1', kind: 'assignment', date: '2026-12-01', score: 72, weight: 10 },
  plan: { id: uuid(), date: '2026-12-21', start: '10:00', end: '10:50', subjectId: subj.id, kind: 'task', taskId: null, examId: null, title: 'Study', reason: 'x', done: false },
};
for (const [c, rec] of Object.entries(recs)) {
  r = await req('PUT', `/${c}/${rec.id}`, { token: stu.token, body: rec }); check(`PUT ${c} 201`, r.s === 201, r.s + JSON.stringify(r.j));
  r = await req('PUT', `/${c}/${rec.id}`, { token: stu.token, body: rec }); check(`PUT ${c} again 200`, r.s === 200, String(r.s));
  r = await req('GET', `/${c}/${rec.id}`, { token: stu.token }); check(`GET ${c}`, r.s === 200, String(r.s));
  r = await req('GET', `/${c}`, { token: stu.token }); check(`LIST ${c}`, r.s === 200 && JSON.stringify(r.j).includes(rec.id), String(r.s));
  r = await req('GET', `/${c}/${rec.id}`, { token: stu2.token }); check(`other user cannot read ${c}`, r.s === 404, String(r.s));
  r = await req('PUT', `/${c}/${rec.id}`, { token: stu2.token, body: rec }); check(`other user cannot overwrite ${c}`, r.s === 409 || r.s === 404, String(r.s));
}
r = await req('PATCH', `/tasks/${recs.tasks.id}`, { token: stu.token, body: { done: true } }); check('PATCH task', r.s === 200 && r.j.done === true, r.s + JSON.stringify(r.j));
r = await req('PATCH', `/tasks/${uuid()}`, { token: stu.token, body: { done: true } }); check('PATCH missing 404', r.s === 404, String(r.s));
r = await req('GET', `/exams/${recs.exams.id}`, { token: stu.token }); check('exam topics/reminders kept', r.j.topics?.length === 1 && r.j.reminders?.length === 2, JSON.stringify(r.j));
r = await req('PUT', `/tasks/${uuid()}`, { token: stu.token, body: { title: '' } }); check('invalid task 400 fields', r.s === 400 && r.j.error.fields, JSON.stringify(r.j));
r = await req('PUT', `/tasks/not-a-uuid`, { token: stu.token, body: recs.tasks }); check('bad id 400', r.s === 400, String(r.s));
r = await req('PUT', `/classes/${uuid()}`, { token: stu.token, body: { ...recs.classes, id: undefined, start: '10:00', end: '09:00' } }); check('class end<start 400', r.s === 400, String(r.s));
r = await req('POST', `/tasks`, { token: stu.token, body: { ...recs.tasks, id: uuid(), title: "'; DROP TABLE tasks; --" } }); check('sql-ish title stored safely', r.s === 201, String(r.s));
r = await req('GET', `/tasks?from=2027-01-01&to=2027-12-31`, { token: stu.token }); check('list filter', r.s === 200 && Array.isArray(r.j?.items ?? r.j), JSON.stringify(r.j).slice(0,80));
r = await req('GET', `/data`, { token: stu.token }); check('snapshot', r.s === 200 && r.j.tasks?.length >= 2, JSON.stringify(r.j).slice(0, 100));
r = await req('GET', `/prefs`, { token: stu.token }); check('prefs get', r.s === 200);
r = await req('PUT', `/prefs`, { token: stu.token, body: { ...r.j, weeklyGoalHours: 15 } }); check('prefs put', r.s === 200, r.s + JSON.stringify(r.j));
r = await req('PUT', `/prefs`, { token: stu.token, body: { weeklyGoalHours: -5 } }); check('prefs invalid 400', r.s === 400, String(r.s));
// AI
r = await req('POST', '/ai/schedule', { token: stu.token, body: { days: 7 } }); check('ai schedule', r.s === 200 && Array.isArray(r.j.plan ?? r.j.blocks), r.s + JSON.stringify(r.j).slice(0, 120));
r = await req('POST', '/ai/schedule', { token: stu.token, body: { days: 9999 } }); check('ai schedule bad days 400', r.s === 400, String(r.s));
r = await req('GET', '/ai/insights', { token: stu.token }); check('ai insights', r.s === 200, String(r.s));
r = await req('POST', '/ai/assistant', { token: stu.token, body: { message: "What's due this week?" } }); check('ai assistant', r.s === 200 && (r.j.reply || r.j.text), JSON.stringify(r.j).slice(0, 100));
r = await req('POST', '/ai/assistant', { token: stu.token, body: { message: '' } }); check('ai assistant empty 400', r.s === 400, String(r.s));
r = await req('POST', '/ai/quick-add', { token: stu.token, body: { text: 'Essay for DBMS301 fri 17:00 !high 2h' } }); check('ai quick-add', r.s === 200 && JSON.stringify(r.j).includes('17:00'), JSON.stringify(r.j).slice(0, 160));
r = await req('POST', `/ai/notes/${recs.notes.id}/summary`, { token: stu.token }); check('ai note summary', r.s === 200, String(r.s));
r = await req('POST', `/ai/notes/${uuid()}/summary`, { token: stu.token }); check('ai note summary 404', r.s === 404, String(r.s));
r = await req('GET', '/ai/status', { token: stu.token }); check('ai status', r.s === 200);
// import / export / delete
r = await req('GET', '/auth/export', { token: stu.token }); check('export', r.s === 200 && JSON.stringify(r.j).includes(stuEmail), String(r.s));
r = await req('POST', '/data/import', { token: stu2.token, body: { data: (await req('GET', '/data', { token: stu.token })).j, mode: 'merge' } }); check('import other ids (owned elsewhere)', [200, 409].includes(r.s), r.s + JSON.stringify(r.j).slice(0, 120));
r = await req('POST', '/data/import', { token: stu.token, body: { data: { tasks: [{ ...recs.tasks, id: uuid(), title: 'Imported' }] }, mode: 'merge' } }); check('import merge', r.s === 200, r.s + JSON.stringify(r.j).slice(0,120));
r = await req('DELETE', `/notes/${recs.notes.id}`, { token: stu.token }); check('DELETE 204', r.s === 204, String(r.s));
r = await req('DELETE', `/notes/${recs.notes.id}`, { token: stu.token }); check('DELETE again 404', r.s === 404, String(r.s));
r = await req('DELETE', `/subjects/${subj.id}`, { token: stu.token }); check('DELETE subject unlinks', r.s === 204, String(r.s));
r = await req('GET', `/tasks/${recs.tasks.id}`, { token: stu.token }); check('task kept, subject cleared', r.s === 200 && r.j.subjectId === null, JSON.stringify(r.j));
// admin
check('student admin 403', (await req('GET', '/admin/stats', { token: stu.token })).s === 403);
r = await req('GET', '/admin/stats', { token: admin.token }); check('admin stats', r.s === 200, String(r.s));
r = await req('GET', `/admin/users?q=stu${t0}`, { token: admin.token }); check('admin users search', r.s === 200 && JSON.stringify(r.j).includes(stuEmail), JSON.stringify(r.j).slice(0,100));
const stuId = (await req('GET', '/auth/me', { token: stu.token })).j; const sid = stuId.user?.id ?? stuId.id;
r = await req('PATCH', `/admin/users/${sid}`, { token: admin.token, body: { disabled: true } }); check('admin disable', r.s === 200, String(r.s));
check('disabled user 403', (await req('GET', '/data', { token: stu.token })).s === 403);
check('disabled login 403', (await req('POST', '/auth/login', { body: { email: stuEmail, password: 'Password1' } })).s === 403);
r = await req('PATCH', `/admin/users/${sid}`, { token: admin.token, body: { disabled: false } }); check('admin enable', r.s === 200);
const meA = (await req('GET', '/auth/me', { token: admin.token })).j; const aid = meA.user?.id ?? meA.id;
check('admin cannot demote self 409', (await req('PATCH', `/admin/users/${aid}`, { token: admin.token, body: { role: 'student' } })).s === 409);
r = await req('GET', '/admin/audit', { token: admin.token }); check('admin audit', r.s === 200, String(r.s));
const s2 = (await req('GET', '/auth/me', { token: stu2.token })).j; 
r = await req('DELETE', `/admin/users/${s2.user?.id ?? s2.id}`, { token: admin.token }); check('admin delete user', r.s === 204, String(r.s));
check('deleted user token 401', (await req('GET', '/data', { token: stu2.token })).s === 401);
// account
check('password change wrong current 401/400', [400, 401].includes((await req('PUT', '/auth/password', { token: stu.token, body: { current: 'nope', next: 'Password2' } })).s));
check('password change 204', (await req('PUT', '/auth/password', { token: stu.token, body: { current: 'Password1', next: 'Password2' } })).s === 204);
check('delete data 204', [200, 204].includes((await req('DELETE', '/data', { token: stu.token })).s));
check('delete me wrong pw 401', (await req('DELETE', '/auth/me', { token: stu.token, body: { password: 'nope' } })).s === 401);
check('delete me 204', (await req('DELETE', '/auth/me', { token: stu.token, body: { password: 'Password2' } })).s === 204);
// rate limit
let last = 0; for (let i = 0; i < 25; i++) last = (await req('POST', '/auth/login', { body: { email: 'none@e.com', password: 'x' } })).s;
check('rate limit 429', last === 429, String(last));
console.log(`${pass}/${pass + fail} API checks passed`);
if (fail) process.exit(1);
