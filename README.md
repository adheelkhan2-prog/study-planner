# Study Planner

A native mobile study planner for students, built with Expo / React Native: put your timetable, tasks and
exams in one place, let the AI build your study schedule around your classes, and see how you're doing.

**▶ [Try the live demo in your browser](https://adheelkhan2-prog.github.io/study-planner/)** (example semester, no install)
· **[Download the Android APK](https://github.com/adheelkhan2-prog/study-planner/releases/latest)**

PBDV301 / PBDE401 Project 2 (Durban University of Technology), Group 29 & 17.
**Problem:** poor time management among students. **Need:** a structured study planning tool.

<p>
  <img src="docs/screenshots/05-today.png" width="200" alt="Today screen">
  <img src="docs/screenshots/08-timetable-week.png" width="200" alt="Weekly timetable with AI study blocks">
  <img src="docs/screenshots/09-ai-planner.png" width="200" alt="AI study schedule generator">
  <img src="docs/screenshots/19-progress.png" width="200" alt="Progress and AI insights">
</p>

## What it does

- **Timetable**: weekly classes (lecture, tutorial, practical) per subject, in a day list or a week grid with
  the AI's study blocks laid over it. Clash warnings.
- **Tasks**: assignments and readings with due date and time, priority and time estimate, grouped into
  Late / Today / Tomorrow / Next 7 days. Add them in plain words: *"ERD for DBMS301 fri 17:00 !high 2h"*.
- **Exams**: countdowns, a topic checklist, how ready you feel, weight, reminders 2 weeks to 30 minutes
  before, and your result afterwards.
- **Exam reminders and notifications**: exams, deadlines, classes, planned study blocks and a daily summary
  (each can be switched off).
- **Progress tracking**: focus timer (Pomodoro) and manual logging, weekly goal, streak, 4-week activity map,
  time per subject, marks with weighted averages.
- **Notes**: per subject, tags, search, pinning.
- **AI study schedule generator**: fits study blocks into free time around classes, within your study hours
  and daily limit; urgent and hard work first, spaced exam revision 1, 3 and 7 days before, subjects
  interleaved; a reason for every block and a warning when something won't fit.
- **AI performance insights**: productivity score, linear-regression grade model (study hours vs marks),
  exam mark forecasts, subjects at risk, best time of day, last-minute-work detection.
- **More AI**: a study assistant chat that answers about your own schedule and adds tasks from sentences,
  and note tools that summarise, pull out key terms and make flashcards.
- **Accounts (optional)**: sign in to the REST API to back up and sync devices; students and admins (admin
  console with users, roles and audit log). With an API key on the server, a language model adds coaching.
- **Made for South Africa**: all SA public holidays built in (classes skipped, the planner uses the free day),
  24-hour times, day-month dates, 50% pass / 75% distinction, works offline through load-shedding, and SADAG and
  Lifeline numbers in the assistant's support replies.
- **Privacy**: works fully offline with no account; POPIA notice, consent at sign-up, export and delete all data.
  The sign-in token is kept in encrypted secure storage.

## Project layout

| Folder | What |
| --- | --- |
| `src/` | The mobile app (Expo Router screens in `src/app`, UI kit in `src/components`, store and sync in `src/store.tsx`) |
| `shared/` | Code used by the app and the API: data model, validation, dates and the AI engine (`shared/ai`) |
| `server/` | REST API: Express 5, SQLite, JWT, bcrypt ([server/README.md](server/README.md)) |
| `docs/` | Project report, screenshots of every screen |
| `e2e/`, `scripts/` | End-to-end browser flows, screenshot capture |

## Develop

```bash
npm install
npx expo start          # dev server (press a for Android)
npx tsc --noEmit        # typecheck
npx expo lint           # lint
npx jest                # unit tests (app + AI engine)
```

The API (optional):

```bash
cd server
npm install
npm run seed            # admin@studyplanner.local / Admin12345, demo@studyplanner.local / Student123
npm run dev             # http://localhost:4000/api
npm test                # integration tests
```

In the app: **Settings → Sign in to sync**, server address `http://10.0.2.2:4000` on the Android emulator or
your computer's LAN address on a phone.

Browser demo and end-to-end check:

```bash
EXPO_PUBLIC_DEMO=1 npx expo export --platform web
node e2e/web-flows.js   # needs playwright: npm i --no-save playwright
```

Full audits against a real API on an empty database (start it with
`cd server && DB_FILE=/tmp/audit.db PORT=4000 npm start`):

```bash
npx expo export --platform web --output-dir dist-fresh
DIST=dist-fresh node e2e/feature-audit.js   # 34 checks of every feature, from an empty phone
node e2e/api-audit.mjs                      # about 100 API checks (use a new empty database)
```

Build an APK locally (needs the Android SDK and Java 17+):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

On GitHub, **Checks** runs typecheck, lint and tests for app and API; **Build Android APK** builds the APK on
every push to `main` and publishes it as a release; **Deploy web demo** publishes the browser demo to GitHub Pages.

## Documentation

The full project report is in [docs/REPORT.md](docs/REPORT.md) (also as `docs/Study-Planner-Report.docx`):
architecture, tech stack, API reference, user guide with screenshots, source code overview, testing and QA,
POPIA and security, Scrum artifacts and references.

## Credits and licences

Code: MIT (see `LICENSE`). Fonts: Fraunces and Plus Jakarta Sans (SIL Open Font License). Icons: Ionicons (MIT).
