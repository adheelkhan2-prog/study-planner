// End-to-end check of the main user flows in the browser build (device-style UI testing).
//   EXPO_PUBLIC_DEMO=1 npx expo export --platform web     # builds dist/ with the example semester
//   npm i --no-save playwright && npx playwright install chromium   # once
//   node e2e/web-flows.js                                  # exits 1 if any flow fails
// Screenshots of failures (and of each step) go to e2e/output/.
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..', 'dist');
const out = path.join(__dirname, 'output');
fs.mkdirSync(out, { recursive: true });
const PORT = 8089;
const base = `http://localhost:${PORT}`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
// Static server with single-page-app fallback, like GitHub Pages' 404.html.
const server = http.createServer((req, res) => {
  let p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
let failed = 0;
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  const step = async (name, fn) => {
    try {
      await fn();
      console.log('OK  ', name);
    } catch (e) {
      failed++;
      console.log('FAIL', name, e.message.split('\n')[0]);
      await shot(page, 'fail-' + name.replace(/\W+/g, '_'));
    }
  };
  await page.goto(base + '/');
  await page.waitForTimeout(2500);
  await shot(page, 'flow-today-dark');

  await step('quick add task', async () => {
    await page.getByTestId('quick-add').fill('Lab report for DBMS301 tomorrow 17:00 !high 2h');
    await page.getByText('Add task').waitFor();
    await shot(page, 'flow-quickadd');
    await page.getByTestId('quick-add-save').click();
    await page.goto(base + '/tasks');
    await page.getByText('Lab report').first().waitFor({ timeout: 4000 });
  });

  await step('timetable week view', async () => {
    await page.goto(base + '/timetable');
    await page.getByText('Week', { exact: true }).click();
    await page.waitForTimeout(500);
    await shot(page, 'flow-week');
  });

  await step('planner generate and use', async () => {
    await page.goto(base + '/planner');
    await page.getByTestId('generate').click();
    await page.getByText('Proposed plan').waitFor({ timeout: 5000 });
    await shot(page, 'flow-plan');
    await page.getByTestId('use-plan').click();
    await page.waitForTimeout(800);
  });

  await step('assistant chat', async () => {
    await page.goto(base + '/assistant');
    await page.getByTestId('chat-input').fill("What's due this week?");
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    await page.getByTestId('chat-input').fill('Add revise subnetting for NETW301 on friday');
    await page.keyboard.press('Enter');
    await page.getByText('Add it').waitFor({ timeout: 3000 });
    await shot(page, 'flow-assistant');
    await page.getByText('Add it').click();
    await page.getByText(/Added task/).waitFor({ timeout: 3000 });
  });

  await step('new task with validation', async () => {
    await page.goto(base + '/task/new');
    await page.getByTestId('save').click();
    await page.getByText('Required').first().waitFor({ timeout: 3000 });
    await shot(page, 'flow-task-validation');
    await page.getByPlaceholder('e.g. ERD for the library system').fill('Practice past paper');
    await page.getByTestId('save').click();
    await page.waitForTimeout(500);
  });

  await step('exam detail', async () => {
    await page.goto(base + '/tasks');
    await page.getByText(/^Exams/).click();
    await page.waitForTimeout(400);
    await shot(page, 'flow-exams');
    await page.getByText('Statistics Test 2').first().click();
    await page.waitForTimeout(600);
    await shot(page, 'flow-exam-detail');
  });

  await step('note AI tools and flashcards', async () => {
    await page.goto(base + '/notes');
    await page.waitForTimeout(400);
    await shot(page, 'flow-notes');
    await page.getByText('Hypothesis testing').first().click();
    await page.getByText('Analyse note').click();
    await page.getByText('Key terms').waitFor();
    await shot(page, 'flow-note-ai');
    await page.getByText('Practise flashcards').click();
    await page.getByText('Tap to flip').waitFor({ timeout: 3000 });
    await shot(page, 'flow-flashcards');
    await page.getByText('Show answer').click();
    await page.getByText('Knew it').click();
  });

  await step('focus timer', async () => {
    await page.goto(base + '/focus');
    await page.getByText('15 min').click();
    await page.getByTestId('start').click();
    await page.waitForTimeout(1200);
    await shot(page, 'flow-focus');
    await page.getByText('Stop and log').click();
    await page.getByText('Less than a minute').waitFor();
  });

  await step('grades add', async () => {
    await page.goto(base + '/grades');
    await page.waitForTimeout(400);
    await shot(page, 'flow-grades');
  });

  await step('settings and dark/light', async () => {
    await page.goto(base + '/settings');
    await page.waitForTimeout(400);
    await shot(page, 'flow-settings');
    await page.getByText('Light', { exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByText('Dark', { exact: true }).click();
  });

  await step('account validation', async () => {
    await page.goto(base + '/account');
    await page.getByText('Create account').first().click();
    await page.getByTestId('submit').click();
    await page.getByText('Enter a valid email address').waitFor({ timeout: 3000 });
    await shot(page, 'flow-account');
  });

  await step('start fresh and onboarding', async () => {
    await page.goto(base + '/');
    await page.getByText('Start fresh').click();
    await page.getByTestId('start').waitFor({ timeout: 4000 });
    await shot(page, 'flow-onboarding');
    await page.getByTestId('start').click();
    await page.getByPlaceholder('e.g. Thandi').fill('Sipho');
    await page.getByTestId('next').click();
    await page.getByPlaceholder('Subject name, e.g. Mobile Development').fill('Mobile Development');
    await page.getByPlaceholder('Code (optional)').fill('pbdv301');
    await page.getByText('Add', { exact: true }).click();
    await shot(page, 'flow-onboarding-subjects');
    await page.getByTestId('next').click();
    await page.getByTestId('finish').click();
    await page.getByText('Timetable', { exact: true }).first().waitFor({ timeout: 4000 });
    await page.goto(base + '/');
    await page.getByText('Sipho').first().waitFor({ timeout: 4000 });
    await shot(page, 'flow-after-onboarding');
  });

  console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'NO CONSOLE ERRORS');
  await b.close();
  server.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
