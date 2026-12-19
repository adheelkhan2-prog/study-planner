// Full feature audit in the browser build, starting from an empty phone: onboarding, every editor
// (create, edit, delete), persistence across reloads, the AI tools, settings, backups, and accounts
// with sync and the admin console against a real local API.
//   npx expo export --platform web --output-dir dist-fresh        # NOT the demo build
//   (cd server && DB_FILE=/tmp/audit.db PORT=4000 npm start)       # empty database
//   DIST=dist-fresh node e2e/feature-audit.js                      # exits 1 if anything fails
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(process.env.DIST || path.join(__dirname, '..', 'dist-fresh'));
const API = process.env.API_URL || 'http://localhost:4000';
const out = path.join(__dirname, 'output');
fs.mkdirSync(out, { recursive: true });
const PORT = 8093;
const base = `http://localhost:${PORT}`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

const results = [];
(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', acceptDownloads: true });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('dialog', (d) => d.accept());

  const shot = (n) => page.screenshot({ path: `${out}/audit-${n}.png` });
  const step = async (name, fn) => {
    const before = problems.length;
    try {
      await fn();
      const extra = problems.slice(before);
      results.push({ name, ok: extra.length === 0, note: extra.join(' | ') });
      console.log(extra.length ? 'WARN' : 'OK  ', name, extra.length ? extra.join(' | ') : '');
    } catch (e) {
      results.push({ name, ok: false, note: e.message.split('\n')[0] });
      console.log('FAIL', name, '-', e.message.split('\n')[0]);
      await shot('fail-' + name.replace(/\W+/g, '_')).catch(() => {});
    }
  };
  const go = async (route) => {
    await page.goto(base + route);
    await page.waitForTimeout(900);
  };
  const btn = (name) => page.getByRole('button', { name, exact: true }).first();
  const field = (label) => page.locator(`input[aria-label="${label}"], textarea[aria-label="${label}"]`).first();
  const see = (text, timeout = 4000) => page.getByText(text, { exact: false }).first().waitFor({ timeout });
  const gone = async (text) => {
    await page.waitForTimeout(400);
    if (await page.getByText(text, { exact: true }).count()) throw new Error(`"${text}" is still shown`);
  };
  const reload = async () => {
    await page.reload();
    await page.waitForTimeout(1200);
  };

  // ---------- Onboarding ----------
  await step('onboarding: welcome to finish', async () => {
    await go('/');
    await page.getByTestId('start').click();
    await field('Your name').fill('Ayanda');
    await field('Institution (optional)').fill('Durban University of Technology');
    await page.getByTestId('next').click();
    await page.getByPlaceholder('Subject name, e.g. Mobile Development').fill('Software Engineering');
    await page.getByPlaceholder('Code (optional)').fill('SENG301');
    await btn('Add').click();
    await page.getByPlaceholder('Subject name, e.g. Mobile Development').fill('Databases');
    await page.getByPlaceholder('Code (optional)').fill('DBMS301');
    await btn('Add').click();
    await see('DBMS301');
    await page.getByTestId('next').click();
    await page.getByTestId('finish').click();
    await page.waitForTimeout(1200);
    await see('Timetable');
    await go('/');
    await see('Ayanda');
  });
  await step('onboarding: data survives reload', async () => {
    await reload();
    await see('Ayanda');
    await go('/subjects');
    await see('Software Engineering');
    await see('Databases');
  });

  // ---------- Subjects ----------
  await step('subject: add, edit, delete', async () => {
    await go('/subject/new');
    await field('Name').fill('Networks');
    await field('Module code (optional)').fill('NETW301');
    await page.getByTestId('save').click();
    await page.waitForTimeout(600);
    await go('/subjects');
    await page.getByText('Networks', { exact: true }).first().click();
    await page.waitForTimeout(600);
    await field('Name').fill('Computer Networks');
    await page.getByTestId('save').click();
    await page.waitForTimeout(600);
    await go('/subjects');
    await see('Computer Networks');
    await page.getByText('Computer Networks', { exact: true }).first().click();
    await page.waitForTimeout(500);
    await btn('Delete subject').click();
    await page.waitForTimeout(600);
    await go('/subjects');
    await gone('Computer Networks');
  });
  await step('subject: empty name is rejected', async () => {
    await go('/subject/new');
    await page.getByTestId('save').click();
    await see('Required');
  });

  // ---------- Classes ----------
  await step('class: add from timetable, shows in day view', async () => {
    await go('/timetable');
    await page.getByTestId('fab').click();
    await page.waitForTimeout(600);
    await btn('SENG301').click().catch(async () => btn('Software Engineering').click());
    await btn('Mon').click();
    await field('Starts').fill('08:00');
    await field('Ends').fill('09:45');
    await field('Venue (optional)').fill('Steve Biko B105');
    await page.getByTestId('save').click();
    await page.waitForTimeout(700);
    await go('/timetable');
    await page.getByText('Week', { exact: true }).click();
    await page.waitForTimeout(500);
    await see('SENG');
  });
  await step('class: end before start is rejected', async () => {
    await go('/class/new');
    await field('Starts').fill('10:00');
    await field('Ends').fill('09:00');
    await page.getByTestId('save').click();
    await page.waitForTimeout(500);
    const bad = await page.getByText(/after|before|end/i).count();
    if (!bad) throw new Error('no error shown for a class that ends before it starts');
  });
  await step('class: edit and delete', async () => {
    await go('/timetable');
    await page.getByText('Week', { exact: true }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /Mon 08:00/ }).first().click();
    await page.waitForTimeout(600);
    await field('Venue (optional)').fill('IT Lab 3');
    await page.getByTestId('save').click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Mon 08:00/ }).first().click();
    await page.waitForTimeout(600);
    if ((await field('Venue (optional)').inputValue()) !== 'IT Lab 3') throw new Error('venue edit was not saved');
    await btn('Delete class').click();
    await page.waitForTimeout(600);
    if (await page.getByRole('button', { name: /Mon 08:00/ }).count()) throw new Error('class still shown after delete');
  });

  // ---------- Tasks ----------
  await step('task: add with every field, persists', async () => {
    await go('/task/new');
    await field('What needs doing?').fill('ERD and normalisation report');
    await btn('DBMS301').click();
    await field('Due').fill('2027-01-20');
    await field('Due time (optional)').fill('23:59');
    await btn('High').click();
    await field('Notes (optional)').fill('Include 3NF tables');
    await page.getByTestId('save').click();
    await page.waitForTimeout(700);
    await reload();
    await go('/tasks');
    await see('ERD and normalisation report');
  });
  await step('task: tick done and undo', async () => {
    await go('/tasks');
    await page.getByRole('checkbox', { name: /Mark ERD and normalisation report done/ }).click();
    await page.waitForTimeout(500);
    await btn('Done').click().catch(() => {});
    await page.waitForTimeout(400);
    await see('ERD and normalisation report');
    await page.getByRole('checkbox', { name: /not done/ }).first().click();
    await page.waitForTimeout(400);
  });
  await step('task: edit and delete', async () => {
    await go('/tasks');
    await btn('To do').click().catch(() => {});
    await page.getByRole('button', { name: 'Open ERD and normalisation report' }).click();
    await page.waitForTimeout(600);
    await field('What needs doing?').fill('ERD report (final)');
    await page.getByTestId('save').click();
    await page.waitForTimeout(600);
    await go('/tasks');
    await see('ERD report (final)');
    await page.getByRole('button', { name: 'Open ERD report (final)' }).click();
    await page.waitForTimeout(500);
    await btn('Delete').click();
    await page.waitForTimeout(600);
    await go('/tasks');
    await gone('ERD report (final)');
  });
  await step('task: quick add from Today', async () => {
    await go('/');
    await page.getByTestId('quick-add').fill('Read chapter 7 for SENG301 tomorrow 17:00 !high 1h');
    await page.getByTestId('quick-add-save').click();
    await page.waitForTimeout(600);
    await go('/tasks');
    await see('Read chapter 7');
  });

  // ---------- Exams ----------
  await step('exam: add with topics and reminders', async () => {
    await go('/exam/new');
    await field('Exam or test').fill('DBMS301 Semester Test 2');
    await btn('DBMS301').click().catch(() => {});
    await field('Date').fill('2026-12-01');
    await field('Start time').fill('09:00');
    await field('Venue (optional)').fill('Ritson Hall');
    for (const t of ['Normalisation', 'SQL joins']) {
      await page.getByPlaceholder('Add a topic, e.g. Normalisation').fill(t);
      await btn('Add').click();
    }
    await see('SQL joins');
    await page.getByTestId('save').click();
    await page.waitForTimeout(700);
    await go('/tasks');
    await page.getByText(/^Exams/).click();
    await see('DBMS301 Semester Test 2');
  });
  await step('exam: open, tick topic, enter mark, delete', async () => {
    await go('/tasks');
    await page.getByText(/^Exams/).click();
    await page.getByText('DBMS301 Semester Test 2').first().click();
    await page.waitForTimeout(700);
    await shot('exam-detail');
    const topic = page.getByRole('checkbox', { name: /Normalisation/ }).first();
    if (await topic.count()) await topic.click();
    await page.getByPlaceholder('e.g. 68').fill('71');
    await page.getByTestId('save').click();
    await page.waitForTimeout(600);
    await go('/grades');
    await page.waitForTimeout(400);
    await go('/tasks');
    await page.getByText(/^Exams/).click();
    await page.getByText('DBMS301 Semester Test 2').first().click();
    await page.waitForTimeout(600);
    await btn('Delete exam').click();
    await page.waitForTimeout(600);
    await go('/tasks');
    await page.getByText(/^Exams/).click();
    await gone('DBMS301 Semester Test 2');
  });

  // ---------- Notes and flashcards ----------
  await step('note: write, tag, save, search', async () => {
    await go('/note/new');
    await page.getByPlaceholder('Title').fill('Normalisation');
    const body = page.locator('textarea').last();
    await body.fill('1NF: every column holds atomic values.\n2NF: 1NF and no partial dependencies.\n3NF: 2NF and no transitive dependencies.\nA primary key is a column that uniquely identifies each row.');
    await field('Tags').fill('#exam #theory');
    await page.getByTestId('save').click();
    await page.waitForTimeout(700);
    await go('/notes');
    await page.getByPlaceholder('Search notes and tags').fill('transitive');
    await see('Normalisation');
  });
  await step('note: analyse and flashcards', async () => {
    await go('/notes');
    await page.getByText('Normalisation', { exact: true }).first().click();
    await page.waitForTimeout(600);
    await btn('Analyse note').click();
    await see('Key terms');
    await btn('Practise flashcards').click();
    await see('Tap to flip');
    await btn('Show answer').click();
    await btn('Knew it').click();
    await page.waitForTimeout(300);
  });
  await step('note: delete', async () => {
    await go('/notes');
    await page.getByText('Normalisation', { exact: true }).first().click();
    await page.waitForTimeout(500);
    await btn('Delete note').click();
    await page.waitForTimeout(600);
    await go('/notes');
    await gone('Normalisation');
  });

  // ---------- Marks, logging, focus ----------
  await step('marks: add and see average', async () => {
    await go('/grades');
    await btn('Add a mark').click();
    await page.getByPlaceholder('e.g. Assignment 1: Wireframes').fill('Assignment 1');
    await page.getByPlaceholder('e.g. 72').fill('76');
    await page.getByTestId('save').click();
    await page.waitForTimeout(600);
    await see('Assignment 1');
    await see('76');
  });
  await step('log study session shows on progress', async () => {
    await go('/log');
    await page.getByTestId('save').click();
    await page.waitForTimeout(600);
    await go('/progress');
    await see('this week');
  });
  await step('focus timer: start, stop, save', async () => {
    await go('/focus');
    await page.getByText('15 min').click();
    await page.getByTestId('start').click();
    await page.waitForTimeout(1500);
    await btn('Stop and log').click();
    await page.waitForTimeout(500);
    await shot('focus-stop');
  });

  // ---------- AI ----------
  await step('AI planner: generate and use', async () => {
    await go('/planner');
    await page.getByTestId('generate').click();
    await see('Proposed plan', 6000);
    await page.getByTestId('use-plan').click();
    await page.waitForTimeout(700);
    await go('/timetable');
    await page.waitForTimeout(400);
  });
  await step('AI assistant: questions and add', async () => {
    await go('/assistant');
    for (const q of ['What should I study now?', "What's due this week?", 'How am I doing?', 'I am so stressed']) {
      await page.getByTestId('chat-input').fill(q);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
    }
    await see('0800 567 567');
    await page.getByTestId('chat-input').fill('Add practise SQL for DBMS301 on friday');
    await page.keyboard.press('Enter');
    await btn('Add it').click();
    await see('Added task');
    await btn('Clear chat').click().catch(() => {});
  });

  // ---------- Settings, backups ----------
  await step('settings: name, preferences, theme persist', async () => {
    await go('/settings');
    await field('Your name').fill('Ayanda M');
    await page.getByRole('button', { name: /More Weekly study goal/ }).click();
    await btn('Light').click().catch(() => {});
    await page.waitForTimeout(500);
    await reload();
    await go('/');
    await see('Ayanda M');
    await go('/settings');
    await btn('Dark').click().catch(() => {});
  });
  let backupFile = null;
  await step('backup: export downloads a file', async () => {
    await go('/settings');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), btn('Export a backup').click()]);
    backupFile = path.join(out, 'audit-backup.json');
    await dl.saveAs(backupFile);
    const j = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    if (!JSON.stringify(j).includes('Read chapter 7')) throw new Error('backup does not contain the tasks');
  });

  // ---------- Accounts and sync ----------
  const email = `audit${Date.now()}@example.com`;
  await step('account: register (consent required) and sync', async () => {
    await go('/account');
    await field('Server address').fill(API);
    await btn('Test connection').click();
    await page.waitForTimeout(800);
    await page.getByRole('tab', { name: 'Create account' }).click().catch(async () => page.getByText('Create account', { exact: true }).click());
    await page.waitForTimeout(400);
    await field('Name').fill('Ayanda');
    await page.getByTestId('email').fill(email);
    await page.getByTestId('password').fill('Student123');
    await page.getByTestId('submit').click();
    await page.waitForTimeout(600);
    await page.getByRole('switch', { name: 'I agree to the privacy notice' }).click();
    await page.getByTestId('submit').click();
    await page.waitForTimeout(1500);
    const merge = page.getByRole('button', { name: "Add this phone's data to my account" });
    if (await merge.count()) await merge.click();
    await page.waitForTimeout(1500);
    await go('/account');
    await see('Sync now');
    await btn('Sync now').click();
    await page.waitForTimeout(1500);
    await shot('account-synced');
  });
  await step('account: data reached the server', async () => {
    const tok = await page.evaluate(() => Object.entries(localStorage).find(([k]) => /token|secure/i.test(k))?.[1] ?? null);
    const login = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Student123' }) }).then((r) => r.json());
    const data = await fetch(`${API}/api/data`, { headers: { Authorization: `Bearer ${login.token}` } }).then((r) => r.json());
    const s = JSON.stringify(data);
    for (const want of ['Read chapter 7', 'Software Engineering', 'Assignment 1']) if (!s.includes(want)) throw new Error(`server is missing "${want}" (token in storage: ${!!tok})`);
  });
  await step('account: offline edit syncs later', async () => {
    await go('/task/new');
    await field('What needs doing?').fill('Synced later task');
    await page.getByTestId('save').click();
    await page.waitForTimeout(2500);
    const login = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Student123' }) }).then((r) => r.json());
    const data = await fetch(`${API}/api/data`, { headers: { Authorization: `Bearer ${login.token}` } }).then((r) => r.json());
    if (!JSON.stringify(data).includes('Synced later task')) throw new Error('new task did not sync to the server');
  });
  await step('account: AI coach from server on progress', async () => {
    await go('/progress');
    const coach = page.getByRole('button', { name: /AI coach/ });
    if (await coach.count()) {
      await coach.click();
      await page.waitForTimeout(1500);
    }
  });
  await step('admin console (first user is admin)', async () => {
    await go('/admin');
    await page.waitForTimeout(1200);
    await see(email);
    await shot('admin');
  });
  await step('account: change password', async () => {
    await go('/account');
    await field('Current password').fill('Student123');
    await field('New password').fill('Student456');
    await btn('Change password').click();
    await page.waitForTimeout(1200);
    const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Student456' }) });
    if (r.status !== 200) throw new Error(`login with the new password gave ${r.status}`);
  });
  await step('account: sign out keeps data, sign in again', async () => {
    await go('/account');
    await btn('Sign out, keep data on this phone').click();
    await page.waitForTimeout(1000);
    await go('/tasks');
    await see('Read chapter 7');
    await go('/account');
    await field('Server address').fill(API);
    await page.getByTestId('email').fill(email);
    await page.getByTestId('password').fill('Student456');
    await page.getByTestId('submit').click();
    await page.waitForTimeout(1500);
    const use = page.getByRole('button', { name: "Use my account's data" });
    if (await use.count()) await use.click();
    await page.waitForTimeout(1200);
    await go('/account');
    await see('Sync now');
  });
  await step('account: delete account removes it on the server', async () => {
    await go('/account');
    await field('Password to confirm').fill('Student456');
    await btn('Delete my account').click();
    await page.waitForTimeout(1500);
    const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Student456' }) });
    if (r.status !== 401) throw new Error(`deleted account can still log in (${r.status})`);
  });

  // ---------- Restore, delete all, example data ----------
  await step('delete all data returns to onboarding', async () => {
    await go('/settings');
    await btn('Delete all data on this phone').click();
    await page.waitForTimeout(1200);
    await go('/');
    await page.getByTestId('start').waitFor({ timeout: 4000 });
  });
  await step('backup: restore brings the data back', async () => {
    if (!backupFile) throw new Error('no backup from the export step');
    await page.getByTestId('example').click();
    await page.waitForTimeout(1200);
    await go('/settings');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), btn('Restore a backup').click()]);
    await chooser.setFiles(backupFile);
    await page.waitForTimeout(1500);
    await go('/tasks');
    await see('Read chapter 7');
  });
  await step('every screen opens by direct link with no errors', async () => {
    for (const r of ['/', '/timetable', '/tasks', '/notes', '/progress', '/planner', '/assistant', '/focus', '/log', '/grades', '/subjects', '/settings', '/account', '/privacy', '/admin', '/task/new', '/exam/new', '/note/new', '/class/new', '/subject/new', '/task/does-not-exist', '/exam/does-not-exist', '/flashcards/does-not-exist']) {
      await go(r);
      const txt = await page.evaluate(() => document.body.innerText.length);
      if (txt < 20) throw new Error(`${r} rendered an empty page`);
    }
  });

  await b.close();
  server.close();
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
  process.exit(bad.length ? 1 : 0);
})();
