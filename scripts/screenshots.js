// Captures every screen of the web build for the User Guide (docs/screenshots/*.png).
//   EXPO_PUBLIC_DEMO=1 npx expo export --platform web
//   (cd server && DB_FILE=/tmp/shots.db npm run seed && DB_FILE=/tmp/shots.db PORT=4000 npm start)   # for the account/admin shots
//   node scripts/screenshots.js
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..', 'dist');
const out = path.join(__dirname, '..', 'docs', 'screenshots');
const API = process.env.API_URL || 'http://localhost:4000';
fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => {
  let p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf' }[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
const base = 'http://localhost:8091';

(async () => {
  await new Promise((r) => server.listen(8091, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const go = async (route, wait = 1200) => {
    await page.goto(base + route);
    await page.waitForTimeout(wait);
  };
  const snap = async (name) => {
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    console.log('saved', name);
  };
  const scroll = async (y) => {
    await page.evaluate((y) => document.querySelectorAll('div').forEach((d) => d.scrollHeight > d.clientHeight + 50 && (d.scrollTop = y)), y);
    await page.waitForTimeout(300);
  };

  await go('/', 2500);
  await go('/onboarding');
  await snap('01-onboarding-welcome');
  await page.getByTestId('start').click();
  await snap('02-onboarding-name');
  await page.getByTestId('next').click();
  await snap('03-onboarding-subjects');
  await page.getByTestId('next').click();
  await snap('04-onboarding-preferences');

  await go('/');
  await snap('05-today');
  await page.getByTestId('quick-add').fill('ERD draft for DBMS301 friday 17:00 !high 2h');
  await page.waitForTimeout(300);
  await snap('06-today-quick-add');
  await go('/timetable');
  await snap('07-timetable-day');
  await page.getByText('Week', { exact: true }).click();
  await page.waitForTimeout(400);
  await snap('08-timetable-week');
  await go('/planner');
  await page.getByTestId('generate').click();
  await page.waitForTimeout(800);
  await snap('09-ai-planner');
  await scroll(700);
  await snap('10-ai-planner-blocks');
  await go('/tasks');
  await snap('11-tasks');
  await page.getByText(/^Exams/).click();
  await page.waitForTimeout(300);
  await snap('12-exams');
  await page.getByText('Statistics Test 2').first().click();
  await page.waitForTimeout(600);
  await snap('13-exam-detail');
  await scroll(900);
  await snap('14-exam-topics-reminders');
  await go('/task/new');
  await page.getByTestId('save').click();
  await page.waitForTimeout(300);
  await snap('15-task-validation');
  await go('/notes');
  await snap('16-notes');
  await page.getByText('Hypothesis testing').first().click();
  await page.waitForTimeout(500);
  await page.getByText('Analyse note').click();
  await page.waitForTimeout(300);
  await scroll(500);
  await snap('17-note-ai-tools');
  await page.getByText('Practise flashcards').click();
  await page.waitForTimeout(600);
  await snap('18-flashcards');
  await go('/progress');
  await snap('19-progress');
  await scroll(800);
  await snap('20-progress-insights');
  await scroll(1700);
  await snap('21-progress-forecasts');
  await go('/grades');
  await snap('22-marks');
  await go('/focus');
  await snap('23-focus-ready');
  await page.getByTestId('start').click();
  await page.waitForTimeout(1500);
  await snap('24-focus-running');
  await go('/log');
  await snap('25-log-session');
  await go('/assistant');
  for (const q of ['What should I study now?', 'When is my next exam?', 'Add read chapter 5 for SENG301 on monday']) {
    await page.getByTestId('chat-input').fill(q);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
  }
  await snap('26-assistant');
  await go('/subjects');
  await snap('27-subjects');
  await go('/class/new');
  await snap('28-class-editor');
  await go('/settings');
  await snap('29-settings');
  await scroll(900);
  await snap('30-settings-reminders');
  await go('/privacy');
  await snap('31-privacy');
  await go('/account');
  await page.getByPlaceholder('').first().isVisible().catch(() => {});
  await snap('32-account-sign-in');

  // Signed in as the seeded admin (needs the API running).
  try {
    const health = await fetch(API + '/api/health');
    if (!health.ok) throw new Error('no API');
    const url = page.getByLabel('Server address');
    await url.fill(API);
    await page.getByTestId('email').fill('admin@studyplanner.local');
    await page.getByTestId('password').fill('Admin12345');
    await page.getByTestId('submit').click();
    await page.getByText('Use my account', { exact: false }).or(page.getByText('Good', { exact: false })).first().waitFor({ timeout: 8000 });
    if (await page.getByText("Use my account's data").count()) await page.getByText("Use my account's data").click();
    await page.waitForTimeout(1500);
    await go('/account');
    await snap('33-account-signed-in');
    await go('/admin', 2000);
    await snap('34-admin');
  } catch (e) {
    console.log('skipped account/admin shots:', e.message);
  }

  // Light theme
  const light = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const lp = await light.newPage();
  await lp.goto(base + '/');
  await lp.waitForTimeout(2500);
  await lp.screenshot({ path: path.join(out, '35-today-light.png') });
  await lp.goto(base + '/progress');
  await lp.waitForTimeout(1200);
  await lp.screenshot({ path: path.join(out, '36-progress-light.png') });
  console.log('saved light');
  await b.close();
  server.close();
})();
