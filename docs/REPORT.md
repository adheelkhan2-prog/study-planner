---
title: "Study Planner: Native Mobile Application"
subtitle: "PBDV301 / PBDE401 Project 2 · Group 29 & 17 · Durban University of Technology"
---

# Study Planner: Native Mobile Application

**Module:** PBDV301 / PBDE401, Project 2 (Native Mobile Application)
**Group:** 29 & 17. **Project:** Student Study Planner
**Repository:** https://github.com/adheelkhan2-prog/study-planner
**Live demo:** https://adheelkhan2-prog.github.io/study-planner/ · **APK:** https://github.com/adheelkhan2-prog/study-planner/releases/latest

| Team member | Student number | Scrum role |
| --- | --- | --- |
| _(name)_ | _(number)_ | Product Owner |
| _(name)_ | _(number)_ | Scrum Master |
| _(name)_ | _(number)_ | Developer |
| _(name)_ | _(number)_ | Developer |

## Table of Contents

1. [Introduction](#1-introduction)
2. [Materials and Methods](#2-materials-and-methods)
   - 2.1 Architecture · 2.2 Technology stack · 2.3 Database design · 2.4 REST API · 2.5 AI components · 2.6 Security and POPIA · 2.7 South African context · 2.8 Development method
3. [User Guide](#3-user-guide)
4. [Source Code Overview](#4-source-code-overview)
5. [Testing and Quality Assurance](#5-testing-and-quality-assurance)
6. [Scrum Artifacts](#6-scrum-artifacts)
7. [Conclusion](#7-conclusion)
8. [References](#8-references)

---

## 1. Introduction

### 1.1 Problem

Many students manage their time poorly. Classes, assignments, tests and exams are spread over different
places: a printed timetable, a WhatsApp group, the LMS and memory. Deadlines are discovered late, studying
happens the night before, and there is no feedback on whether the hours put in are enough.

### 1.2 Need and objectives

A **structured study planning tool** on the phone that students already carry. The objectives were:

1. One place for the **timetable**, **tasks** and **exams**, with **reminders**.
2. **Progress tracking**: time studied, tasks done, marks, against a weekly goal.
3. A **notes** section linked to subjects.
4. An **AI study schedule generator** that turns free time, deadlines and exams into a realistic plan.
5. **AI performance insights** that explain patterns and predict exam results.
6. Work **offline first**, with optional **accounts** (student / admin roles) to sync and back up data,
   while respecting **POPIA**.

### 1.3 Scope

In scope: an Android (and iOS-capable) React Native app, a browser build for demonstration, a RESTful API
with a relational database, authentication with roles, AI features, automated tests and CI.
Out of scope: integration with the university LMS, group/shared timetables, push notifications from the server
(all reminders are scheduled on the device).

### 1.4 Summary of the result

The app has 5 tabs (Today, Timetable, Tasks, Notes, Progress) and 20 further screens. All AI features run on
the phone without a network connection; when signed in to a server that has a language-model key, the server
adds written coaching on top. 112 automated tests (94 unit/component-level, 18 API integration), 12
end-to-end browser flows, a 34-check browser feature audit and a 103-check API audit pass; GitHub Actions builds the APK and the web demo on every push.

---

## 2. Materials and Methods

### 2.1 Architecture

```mermaid
flowchart LR
  subgraph Phone["Mobile app (Expo / React Native)"]
    UI["Screens (Expo Router)"] --> Store["Store (React context)\noffline-first state"]
    Store --> AS[("AsyncStorage\napp data")]
    Store --> SS[("SecureStore\nJWT, encrypted")]
    Store --> AI1["AI engine (shared/ai)\nscheduler · insights · NLP · summariser"]
    Store --> Notif["expo-notifications\nlocal reminders"]
  end
  subgraph Server["REST API (Node 22, Express 5)"]
    API["Routes: /auth /data /{collection} /ai /admin"] --> MW["helmet · CORS · rate limit\nJWT auth · role check · validation"]
    MW --> Repo["Repository layer"] --> DB[("SQLite\nnormalised schema")]
    API --> AI2["Same AI engine (shared/ai)"]
    API -. optional .-> LLM["Language model API\n(coaching text)"]
  end
  Store -- "outbox: PUT / DELETE\nthen GET snapshot" --> API
```

*Figure 1: system architecture.*

Key decisions:

- **Offline first.** Every change is applied to local state and saved to AsyncStorage immediately, so the app
  is fully usable with no account and no network (lecture halls, load-shedding, data costs).
- **Shared core.** `shared/` holds the data model, the validators and the AI engine as dependency-free
  TypeScript. The app and the server import the same files, so a record that passes validation on the phone
  passes on the server, and the planner gives the same plan in both places.
- **Sync by idempotent upserts.** Records carry a client-generated UUID. Changes made while signed in are
  queued in an *outbox* as `PUT /api/{collection}/{id}` or `DELETE` operations. The outbox is compacted (only
  the last operation per record), ordered so parents are written before children, sent in order, retried on
  network errors, and followed by a `GET /api/data` snapshot. `PUT` is idempotent, so retries are safe.
- **AI with a fallback.** The built-in engine (constraint-based scheduler, regression, rules, NLP) always
  works. A language model is an optional extra on the server for natural-language coaching, never a dependency.

Sequence for sign-in and sync:

```mermaid
sequenceDiagram
  participant A as App
  participant S as API
  A->>S: POST /api/auth/login {email, password}
  S-->>A: 200 {token, user}
  A->>A: save token in SecureStore
  alt phone already has data
    A->>S: POST /api/data/import {data, mode: merge}
  end
  A->>S: GET /api/data
  S-->>A: 200 snapshot
  Note over A: later, offline edits queue in the outbox
  A->>S: PUT /api/tasks/{id} (201 created / 200 replaced)
  A->>S: DELETE /api/notes/{id} (204)
  A->>S: GET /api/data
```

*Figure 2: sign-in and sync.*

### 2.2 Technology stack

| Layer | Technology | Why |
| --- | --- | --- |
| Mobile framework | React Native 0.88, Expo SDK 58, React 19.3 | One TypeScript code base for Android, iOS and web; native modules for notifications, secure storage, haptics |
| Navigation | Expo Router (file-based) | Screens are files in `src/app`; typed deep links (`/exam/[id]`) |
| Language | TypeScript 6 (strict) | Type safety across app, server and shared engine |
| Local storage | AsyncStorage (app data), Expo SecureStore (token, Android Keystore / iOS Keychain) | Encrypted storage for the sensitive item |
| Notifications | expo-notifications | Exact local reminders, Android notification channel |
| Charts | react-native-svg (own components) | Ring, bar chart, activity map without a heavy library |
| Backend | Node.js 22, Express 5 | Small, well-known, async error handling |
| Database | SQLite via `node:sqlite` | Relational, zero setup, foreign keys and transactions; schema is portable to PostgreSQL |
| Auth | jsonwebtoken (HS256), bcryptjs (cost 12) | Stateless tokens, slow password hashing |
| Security middleware | helmet, cors, express-rate-limit | Headers, origin allow-list, brute-force limit |
| AI (optional) | Anthropic API (`claude-opus-5-5`) | Natural-language coaching when a key is configured |
| Testing | Jest + jest-expo, node:test + supertest, Playwright | Unit, integration and end-to-end/device-style UI tests |
| CI/CD | GitHub Actions, GitHub Pages, GitHub Releases | Checks on every push, APK and demo published automatically |
| Deployment | Dockerfile, Render blueprint (`render.yaml`) | One-click cloud hosting of the API |

### 2.3 Database design

The API stores data in a normalised relational schema (third normal form). Lists that live inside a record in
the app (exam topics, exam reminders, note tags) are separate child tables on the server, and every table that
belongs to a student references `users(id)` with `ON DELETE CASCADE`, so deleting an account removes all of
its data.

```mermaid
erDiagram
  users ||--o| user_prefs : has
  users ||--o{ subjects : owns
  users ||--o{ class_slots : owns
  users ||--o{ tasks : owns
  users ||--o{ exams : owns
  users ||--o{ notes : owns
  users ||--o{ study_sessions : owns
  users ||--o{ assessments : owns
  users ||--o{ plan_blocks : owns
  users ||--o{ audit_log : "acts in"
  subjects ||--o{ class_slots : "taught in"
  subjects ||--o{ tasks : "for"
  subjects ||--o{ exams : "for"
  subjects ||--o{ notes : "about"
  subjects ||--o{ study_sessions : "studied in"
  subjects ||--o{ assessments : "marked in"
  exams ||--o{ exam_topics : contains
  exams ||--o{ exam_reminders : "reminds at"
  notes ||--o{ note_tags : "tagged"
  tasks ||--o{ study_sessions : "worked on"
  tasks ||--o{ plan_blocks : "planned in"
  exams ||--o{ plan_blocks : "revised in"
```

*Figure 3: entity–relationship diagram.*

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | id, email (unique), name, password_hash, role (`student`/`admin`), disabled, consent_at, created_at, last_login_at | CHECK on role |
| `user_prefs` | user_id (PK, FK) | study preferences (goal, hours, preferred times, notification switches) |
| `subjects` | id, user_id, name, code, color, difficulty 1–5, target_hours | |
| `class_slots` | id, user_id, subject_id (SET NULL), kind, day 0–6, start, end, location | CHECK end > start |
| `tasks` | id, user_id, subject_id, title, due, due_time, priority, est_minutes, done, done_at, notes | |
| `exams` | id, user_id, subject_id, title, date, time, venue, duration, weight, confidence, score | |
| `exam_topics` | id, exam_id (CASCADE), name, done, position | child table (1NF) |
| `exam_reminders` | exam_id, minutes_before (composite PK) | child table |
| `notes` / `note_tags` | note: id, user_id, subject_id, title, body, pinned · tag: (note_id, tag) | |
| `study_sessions` | id, user_id, subject_id, task_id (SET NULL), date, start, minutes, focus, source | |
| `assessments` | id, user_id, subject_id, title, kind, date, score, weight | |
| `plan_blocks` | id, user_id, date, start, end, subject_id, kind, task_id, exam_id, title, reason, done | |
| `audit_log` | id, user_id, action, detail, ip, at | admin actions, sign-ins, deletions |

Indexes exist on `(user_id, date)` / `(user_id, due)` for the date-range queries the app makes.
On the phone the same data is a single JSON document (`Data` in `shared/types.ts`), because the phone holds
one user's data and reads it all at start-up.

### 2.4 REST API

Base URL `/api`. JSON in and out. Errors always have the shape
`{ "error": { "code": "validation_failed", "message": "Some fields are not valid", "fields": { "title": "Required" } } }`.

| Method | Path | Success | Errors |
| --- | --- | --- | --- |
| POST | `/auth/register` | 201 `{token, user}` (first user becomes admin) | 400 validation, 409 email taken |
| POST | `/auth/login` | 200 `{token, user}` | 401 one generic message, 403 disabled, 429 too many attempts |
| GET / PUT | `/auth/me` | 200 | 401 |
| PUT | `/auth/password` | 204 | 400, 401 |
| GET | `/auth/export` | 200 all personal data | 401 |
| DELETE | `/auth/me` | 204 (cascade delete) | 401 wrong password |
| GET | `/data` | 200 snapshot | 401 |
| POST | `/data/import` | 200 `{imported, skipped}` | 400 |
| GET / PUT | `/prefs` | 200 | 400 |
| GET | `/{collection}?from&to&subjectId&limit` | 200 list | 404 unknown collection |
| GET | `/{collection}/{id}` | 200 | 404 |
| POST | `/{collection}` | 201 + `Location` header | 400, 409 id belongs to someone else |
| PUT | `/{collection}/{id}` | 201 created / 200 replaced | 400, 409 |
| PATCH | `/{collection}/{id}` | 200 | 400, 404 |
| DELETE | `/{collection}/{id}` | 204 | 404 |
| POST | `/ai/schedule` | 200 plan, reasons, shortfalls, coach | 400 |
| GET | `/ai/insights` | 200 insights, forecasts, coach | |
| POST | `/ai/assistant` | 200 reply, intent, suggestions | 400 |
| POST | `/ai/quick-add` | 200 parsed task/exam | 400 |
| POST | `/ai/notes/{id}/summary` | 200 summary, key terms, flashcards | 404 |
| GET | `/admin/stats`, `/admin/users`, `/admin/audit` | 200 | 401, 403 not admin |
| PATCH / DELETE | `/admin/users/{id}` | 200 / 204 | 403, 404, 409 cannot demote yourself |

Example:

```http
PUT /api/tasks/5b0c1c9e-0f7e-4a51-9a2a-2f9a1b7c1e11
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json

{ "title": "ERD and normalisation report", "subjectId": "6f1d...", "due": "2026-12-21",
  "dueTime": "23:59", "priority": "high", "estMinutes": 180, "done": false }

HTTP/1.1 201 Created
{ "id": "5b0c1c9e-...", "title": "ERD and normalisation report", "priority": "high", ... }
```

The full table with all parameters is in [`server/README.md`](../server/README.md).

### 2.5 AI components

All AI code is in `shared/ai/` and is covered by unit tests.

| Feature | Technique | File |
| --- | --- | --- |
| **Study schedule generator** | Constraint-based greedy scheduling. Free windows = study day minus classes (with a 15-minute buffer), past time and existing blocks. Demand items: open tasks (estimate minus time already studied), exam preparation (hours from weight × difficulty × (6 − confidence) minus prep done, split into spaced reviews 7, 3 and 1 days before) and weekly subject targets. Each item gets a score from urgency (days left), importance (priority/weight) and difficulty; blocks are placed earliest-deadline-first in preferred times of day, within the daily maximum and on study days, interleaving subjects. Work that cannot fit before its deadline is reported as a *shortfall*. Every block carries a human-readable reason. | `scheduler.ts` |
| **Performance insights** | Productivity score (weighted: goal progress, on-time completion, streak, focus); least-squares linear regression of marks against weekly study hours per subject (slope, R²); exam forecast = subject average adjusted by the regression slope × planned/actual prep, with a range; risk level per subject; best time of day and day of week; detection of last-minute finishing and overdue work; trend against last week. | `insights.ts`, `regression.ts` |
| **Natural-language quick add** | Rule-based NLP: date expressions (today, tomorrow, fri, next Monday, in 3 days, 12 March, 2026-12-21, "on the 20th"), times (5pm, 17:00), priority (!high, urgent), durations (2h, 45 min), subject matching by code, name or #tag, exam detection (test, exam, quiz). | `nlp.ts` |
| **Study assistant** | Intent classification (keyword/pattern scoring over 13 intents) and answers grounded in the student's own data (what's due, next class, what to study now, progress, exams, study techniques, stress support); "add" intents return a structured task for confirmation. With a server LLM, answers are generated from the same data summary. | `assistant.ts` |
| **Note tools** | Extractive summarisation (sentence scoring by term frequency and position), key-term extraction, flashcard generation from "Term: definition" lines and "X is Y" sentences. | `summarize.ts` |
| **LLM coaching (optional)** | The server sends a compact numeric summary (no name or email) to a language model and returns short coaching text for the plan and insights. Falls back silently on any error. | `server/src/llm.ts` |

### 2.6 Security and POPIA compliance

| Requirement | Implementation |
| --- | --- |
| Authentication | JWT (HS256, 7-day expiry); secret must be 32+ characters in production or the server refuses to start |
| Authorisation / roles | `student` and `admin`; `requireRole('admin')` on `/api/admin/*`; the user is re-read on every request so disabling or demoting applies immediately |
| Password hashing | bcrypt, cost 12; passwords are never logged or returned; one generic message for wrong email or password |
| Input validation and sanitisation | Shared validators on the client (form errors) and server (400 with field errors): types, lengths, ranges, dates, times, UUIDs, enums; control characters and `<`/`>` stripped from short text fields; parameterised SQL only |
| Data isolation | Every query includes `user_id`; writing to an id owned by another user returns 409 (tested) |
| Transport and headers | helmet security headers, CORS allow-list, 2 MB body limit; HTTPS when deployed (Render) |
| Brute force | Login and register limited to 20 attempts per 15 minutes per IP (429) |
| Encrypted local storage | The token is stored with Expo SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`): Android Keystore / iOS Keychain |
| Audit | Admin actions, sign-ins and account deletions in `audit_log` |
| **POPIA**: accountability, purpose | Privacy notice in the app (Settings → Privacy) states the responsible party, purpose and that data is not shared or sold |
| **POPIA**: consent | Registration requires ticking consent (server stores `consent_at`; rejected without it) |
| **POPIA**: minimality | Only study data and name/email; no location, contacts or analytics; camera, microphone and location permissions blocked in the Android manifest |
| **POPIA**: data subject participation | Access: export backup (app) and `GET /auth/export`; correction: every record is editable; deletion: delete all local data, `DELETE /auth/me` removes the account and cascades |
| **POPIA**: security safeguards | As above; data stays on the phone unless the student signs in |
| **POPIA**: cross-border | The optional LLM receives only anonymous numbers and titles; documented in the notice |

### 2.7 South African context

The app is built for students at South African universities and universities of technology:

| Area | What the app does |
| --- | --- |
| Public holidays | All public holidays in the Public Holidays Act 36 of 1994 are built in. They include Good Friday and Family Day, calculated from Easter, and the rule that a holiday falling on a Sunday moves to the Monday. On these days the timetable shows a gold *Holiday* marker, classes are left out, the AI planner treats the whole day as free study time, and Today warns about the next holiday three weeks ahead. |
| Time and dates | 24-hour clock (09:00, 17:30) as on SA timetables; day-month order (“Fri 18 Dec”); quick add reads 21/12 as 21 December; `en-ZA` locale for all dates. |
| Results | Marks are percentages: 50% is a pass and 75% a distinction. |
| Load-shedding | Everything works offline and is saved on the phone; reminders are local notifications, so they still arrive without mobile data or Wi-Fi. |
| Support | When a student says they are stressed, the assistant points to their campus Student Counselling Centre, the SADAG Student Helpline (0800 567 567) and Lifeline South Africa (0861 322 322). |
| Privacy | POPIA (Act 4 of 2013) and the Information Regulator, see 2.6. |
| Language and look | South African English spelling (colour, organise, programme); example data uses DUT campuses (ML Sultan, Steve Biko, Ritson); the welcome screen carries the South African flag, and the stat tiles and subject colours use the flag’s green, gold, red and blue. |

### 2.8 Development method

Scrum with four two-week sprints (see section 6). Git with small commits on `main`, protected by the
**Checks** workflow (typecheck, lint, unit and API tests). Code is modular: shared engine, API layered as
routes → validation → repository → database, and the app split into screens, components, store and pure
model functions.

---

## 3. User Guide

### 3.1 Installing

- **Android:** download the latest APK from the Releases page on the phone and open it (allow installing from
  this source when Android asks). Allow notifications when the app asks.
- **Browser demo:** open the live demo link; an example semester is loaded. Reminders only work in the phone app.
- **Server (optional):** see `server/README.md`. Demo accounts after `npm run seed`:
  `admin@studyplanner.local / Admin12345` (admin) and `demo@studyplanner.local / Student123` (student with example data).

### 3.2 First run

| | |
| --- | --- |
| ![Welcome](screenshots/01-onboarding-welcome.png){width=45%} | ![Name](screenshots/02-onboarding-name.png){width=45%} |
| ![Subjects](screenshots/03-onboarding-subjects.png){width=45%} | ![Preferences](screenshots/04-onboarding-preferences.png){width=45%} |

1. **Get started**, or **Explore with example data** to try everything with a sample semester, or **I have an account**.
2. Enter your name and institution.
3. Add your subjects (name and optional module code).
4. Set your weekly study goal, when you focus best and which days you can study. **Start planning** opens the timetable.

### 3.3 Today

| | |
| --- | --- |
| ![Today](screenshots/05-today.png){width=45%} | ![Quick add](screenshots/06-today-quick-add.png){width=45%} |

The home screen opens with a gradient card for what's on now or next, three tiles (classes today, tasks due,
weekly goal) and a notice of the next public holiday. Below are today's classes, study blocks and exams in time order, tasks due
today or tomorrow, upcoming exams with countdowns and topic progress, and this week's study time against your goal.
**Quick add** understands plain sentences, e.g. *"ERD draft for DBMS301 friday 5pm !high 2h"*: the chips show
what was understood before you add it. Top right: the study assistant and settings.

### 3.4 Timetable

| | |
| --- | --- |
| ![Day](screenshots/07-timetable-day.png){width=45%} | ![Week](screenshots/08-timetable-week.png){width=45%} |

Switch between **Day** and **Week**. Use the arrows or the day strip to move between weeks. Solid blocks are
classes; dashed blocks are AI study blocks; red marks exams; a gold column marks a South African public holiday,
when no classes are shown. In the day view a study block can be ticked off or
started as a focus session. The **+** button adds a class.

![Class editor](screenshots/28-class-editor.png){width=45%}

A class has a subject, type, day, start and end time and venue; overlaps with another class are flagged.
Subjects (colour, difficulty, weekly target hours) are managed from the library icon:

![Subjects](screenshots/27-subjects.png){width=45%}

### 3.5 AI study schedule generator

| | |
| --- | --- |
| ![Planner](screenshots/09-ai-planner.png){width=45%} | ![Blocks](screenshots/10-ai-planner-blocks.png){width=45%} |

Choose 3 days, a week or 2 weeks, starting today or tomorrow, and press **Generate plan**. The summary shows
the number of sessions, total time and time per subject; warnings list work that won't fit before its deadline.
Each block explains why it was placed there (e.g. *"Review 2 of 3 for Statistics Test 2 (Mon 21 Dec): spaced
repetition"*). **Use this plan** puts it on the timetable (finished blocks are kept) and schedules a reminder
5 minutes before each block.

### 3.6 Tasks and exams

| | |
| --- | --- |
| ![Tasks](screenshots/11-tasks.png){width=45%} | ![Validation](screenshots/15-task-validation.png){width=45%} |

Tasks are grouped by due date; filter by To do / Done and by subject. Tap the box to complete a task, tap the
title to edit. Forms validate as you save (*"Required"* above).

| | | |
| --- | --- | --- |
| ![Exams](screenshots/12-exams.png){width=30%} | ![Exam detail](screenshots/13-exam-detail.png){width=30%} | ![Topics and reminders](screenshots/14-exam-topics-reminders.png){width=30%} |

The **Exams** tab shows countdowns, revision progress and readiness. An exam has a date, time, venue, duration,
weight, how ready you feel, a checklist of topics and the reminders you want (2 weeks, 1 week, 3 days, 1 day,
2 hours, 30 minutes). After the exam, enter your mark; it trains the grade model.

### 3.7 Notes and flashcards

| | | |
| --- | --- | --- |
| ![Notes](screenshots/16-notes.png){width=30%} | ![AI tools](screenshots/17-note-ai-tools.png){width=30%} | ![Flashcards](screenshots/18-flashcards.png){width=30%} |

Notes can be searched, filtered by subject, tagged and pinned. **Analyse note** produces a summary, key terms and
flashcards on the phone. **Practise flashcards**: tap to flip, then *Knew it* or *Missed it*; missed cards come
back at the end of the round.

### 3.8 Progress and AI insights

| | | |
| --- | --- | --- |
| ![Progress](screenshots/19-progress.png){width=30%} | ![Insights](screenshots/20-progress-insights.png){width=30%} | ![Forecasts](screenshots/21-progress-forecasts.png){width=30%} |

Productivity score, study streak, this week vs goal and vs last week, daily bars, AI insights (subjects needing
attention, last-minute habits, best time to study), exam forecasts with a range, time and averages per subject,
the 4-week activity map and the grade model. When signed in, **AI coach** gives a written review.

### 3.9 Focus timer, logging and marks

| | | | |
| --- | --- | --- | --- |
| ![Focus](screenshots/23-focus-ready.png){width=23%} | ![Running](screenshots/24-focus-running.png){width=23%} | ![Log](screenshots/25-log-session.png){width=23%} | ![Marks](screenshots/22-marks.png){width=23%} |

The focus timer runs Pomodoro rounds (15–90 minutes) with breaks and a long break after four rounds; it keeps
time when the phone sleeps and rings at the end. Stop to rate your focus and save the session. **Log study**
records time spent away from the timer. **Marks** holds test and assignment results with weighted averages.

### 3.10 Study assistant

![Assistant](screenshots/26-assistant.png){width=45%}

Ask *"What should I study now?"*, *"What's due this week?"*, *"When is my next exam?"*, *"How am I doing?"*, ask for
a study tip, or tell it to add something (*"Add read chapter 5 for SENG301 on monday"*): it shows the task and
adds it when you confirm.

### 3.11 Settings, account, admin and privacy

| | | |
| --- | --- | --- |
| ![Settings](screenshots/29-settings.png){width=30%} | ![Reminders](screenshots/30-settings-reminders.png){width=30%} | ![Privacy](screenshots/31-privacy.png){width=30%} |

Settings: name, theme (auto / dark / light), study preferences used by the planner, reminder switches, account
and sync, export and restore a backup, privacy notice, delete all data.

| | | |
| --- | --- | --- |
| ![Sign in](screenshots/32-account-sign-in.png){width=30%} | ![Signed in](screenshots/33-account-signed-in.png){width=30%} | ![Admin](screenshots/34-admin.png){width=30%} |

**Account**: enter the server address (test the connection), sign in or create an account (consent required).
If the phone already has data you choose to add it to the account or use the account's data. Signed in, the
screen shows sync status and lets you sync now, change your password, sign out or delete the account.
**Admin** (admins only): usage figures, user search, make admin / student, disable / enable, delete.

| | |
| --- | --- |
| ![Light](screenshots/35-today-light.png){width=45%} | ![Light progress](screenshots/36-progress-light.png){width=45%} |

*Light theme.*

---

## 4. Source Code Overview

```
study-planner/
├── src/                      Mobile app
│   ├── app/                  Screens (Expo Router: one file per route)
│   │   ├── (tabs)/           index (Today), timetable, tasks, notes, progress, _layout (tab bar)
│   │   ├── _layout.tsx       fonts, theme, onboarding redirect, reminder sync, web phone frame
│   │   ├── onboarding.tsx, planner.tsx, assistant.tsx, focus.tsx, log.tsx, grades.tsx,
│   │   ├── subjects.tsx, settings.tsx, account.tsx, admin.tsx, privacy.tsx
│   │   └── subject/ class/ task/ exam/ note/ flashcards/ [id].tsx   (id "new" = create)
│   ├── components/           ui.tsx (design system), pickers.tsx, charts.tsx, QuickAdd, TaskRow, Missing
│   ├── store.tsx             state, persistence, outbox sync, sign-in/out
│   ├── model.ts              pure state changes: upsert, cascade remove, apply plan, compact outbox
│   ├── api.ts                REST client (timeouts, bearer token, typed errors)
│   ├── secure.ts             token in SecureStore
│   ├── notifications.ts      reminder planning (pure) and scheduling
│   ├── backup.ts             export / validate / restore backups
│   ├── lib.ts, theme.ts, feedback.ts
│   └── __tests__/            unit tests
├── shared/                   Used by app and server
│   ├── types.ts, validate.ts, dates.ts, id.ts, sample.ts
│   ├── ai/                   scheduler, insights, regression, nlp, assistant, summarize
│   └── __tests__/
├── server/                   REST API
│   ├── src/  app.ts, index.ts, db.ts (schema, transactions), repo.ts (data access), auth.ts,
│   │         errors.ts, llm.ts, seed.ts, routes/{auth,data,ai,admin}.ts
│   └── test/                 integration tests (supertest, in-memory DB)
├── e2e/web-flows.js          end-to-end browser flows (demo build)
├── e2e/feature-audit.js      full feature audit from an empty phone, with a real API
├── e2e/api-audit.mjs         API audit against a running server
├── scripts/screenshots.js    screenshots for this guide
├── .github/workflows/        checks, android-apk, deploy-demo
└── app.json, eas.json, plugins/, assets/
```

Notable pieces:

- **`src/store.tsx`**: a React context holding `{data, onboarded, theme, account, outbox, lastSync, chat}`.
  `save(collection, record)` applies the change through `model.upsertRecord`, and when signed in appends a
  `put` to the outbox. A debounced effect writes to AsyncStorage (flushed on page hide in the browser).
  `syncNow()` sends the outbox in order and drops records the server rejects as invalid (400/404/409) so one bad
  record cannot block the queue; network and 5xx errors stop and retry later.
- **`src/model.ts`**: `removeRecord` mirrors the server's foreign keys (deleting a subject unlinks its tasks and
  classes) and returns those changed records for sync; `compactOutbox` keeps one operation per record and
  orders puts parent-first and deletes child-first.
- **`server/src/repo.ts`**: per-collection mappers between JSON records and rows, including child tables, with
  ownership checks; `snapshot()` reads a user's whole dataset.
- **`server/src/db.ts`**: schema with constraints and a re-entrant transaction helper using SAVEPOINTs.
- **`shared/validate.ts`**: one validator per collection returning `{ok, value}` or `{ok: false, errors}`;
  used by every form, by backup restore and by every API write.

---

## 5. Testing and Quality Assurance

### 5.1 Strategy

| Level | Tool | What | Count | Result |
| --- | --- | --- | --- | --- |
| Unit | Jest (jest-expo) | AI engine, validation, dates, SA public holidays, store migration, model, reminders (incl. public holidays), backups, helpers | 94 | all pass |
| Integration | node:test + supertest | Every API route against an in-memory SQLite database: status codes, auth, roles, isolation, cascade | 18 | all pass |
| End-to-end (UI) | Playwright, Chromium at phone size | 12 user flows in the built demo app | 12 | all pass, no console errors |
| Feature audit (UI + API) | Playwright + local API on an empty database | Every feature from an empty phone: onboarding, create/edit/delete for every record, validation, persistence across reloads, flashcards, marks, focus timer, planner, assistant, settings, backup and restore, register, sync (also after offline edits), admin, password change, sign out/in, delete account, delete all data, every route by direct link | 34 | all pass, no console errors or failed requests |
| API audit | Node fetch against a running server | Validation, sanitising, ownership isolation (404), conflicts (409), roles (403), disable/enable, cascades, AI endpoints, import/export, rate limit (429) | 103 | all pass |
| Static | TypeScript strict, ESLint (expo config) | whole code base | – | 0 errors |
| Device | Android APK from CI on an emulator / phone | install, notifications, secure storage, date pickers, sync over LAN | manual checklist 5.4 | |

All automated checks run in GitHub Actions on every push (**Checks** workflow).

### 5.2 Selected test cases

| ID | Test | Expected | Result |
| --- | --- | --- | --- |
| U1 | Scheduler: task due Friday, classes Mon–Thu | blocks before the due date, none overlapping a class | Pass |
| U2 | Scheduler: exam in 8 days | spaced reviews 7/3/1 days before; shortfall reported if time is short | Pass |
| U3 | Scheduler: study days Mon–Fri, max 2 h/day | no weekend blocks; ≤ 120 min per day | Pass |
| U4 | Scheduler: several subjects | consecutive blocks interleave subjects | Pass |
| U5 | Regression: marks rise with hours | positive slope, R² reported | Pass |
| U6 | Insights on empty data | no crash; suggests logging study | Pass |
| U7 | NLP: "Essay for SENG301 fri 5pm !high 2h" | title, subject, date, 17:00, high, 120 min | Pass |
| U8 | NLP: "31 February" | rejected | Pass |
| U9 | Validation: class ending before it starts | error on `end` | Pass |
| U10 | Validation: password "abc" | "at least 8 characters" | Pass |
| U11 | Store migrate: damaged save | mended field by field, nothing thrown away | Pass |
| U12 | Outbox: put then delete same record | only delete sent; parents before children | Pass |
| U13 | Reminders: exam with 1-day and 2-hour reminders | two notifications at the right times; none in the past; cap 60 | Pass |
| U14 | Backup restore with an invalid record and `<script>` in a title | record skipped, text cleaned, broken links cleared | Pass |
| U15 | SA public holidays for 2026 | Freedom Day 27 Apr, Good Friday 3 Apr, Family Day 6 Apr, Day of Reconciliation 16 Dec | Pass |
| U16 | Holiday on a Sunday (9 Aug 2026) | Monday 10 Aug is a public holiday (observed) | Pass |
| I1 | Register first user | 201, role admin; second user student | Pass |
| I2 | Duplicate email | 409 | Pass |
| I3 | Wrong email vs wrong password | identical 401 message | Pass |
| I4 | Stored password | bcrypt hash, never plain | Pass |
| I5 | Missing / forged token | 401 | Pass |
| I6 | CRUD task | 201 + Location, 200, 200 PATCH, 204, then 404 | Pass |
| I7 | PUT same id twice | 201 then 200 | Pass |
| I8 | Invalid body / unknown collection | 400 with fields / 404 | Pass |
| I9 | Student B reads or writes student A's record | 404 / 409, A's data unchanged | Pass |
| I10 | Exam topics, reminders, tags | stored in child tables and returned in order | Pass |
| I11 | Student calls /admin | 403; admin disables user, user gets 403 | Pass |
| I12 | Delete account | 204, all rows removed (cascade) | Pass |
| I13 | Malformed JSON | 400 `bad_json` | Pass |
| E1 | Quick add a task, reload | task appears in Tasks | Pass |
| E2 | Generate a plan, use it | blocks appear on the timetable | Pass |
| E3 | Assistant "add ..." then confirm | task added | Pass |
| E4 | Save empty task form | "Required" shown, nothing saved | Pass |
| E5 | Note → Analyse → flashcards | summary, key terms, card flips | Pass |
| E6 | Focus timer start/stop | ring counts down; stop asks for rating | Pass |
| E7 | Start fresh → onboarding → finish | name shown on Today | Pass |

### 5.3 Bugs found and fixed

| # | Bug | Found by | Fix |
| --- | --- | --- | --- |
| B1 | Flashcard parser stripped "1" from "1NF" (list-marker pattern too greedy) | unit test | marker must be followed by `.` or `)` and a space |
| B2 | Server could not import the shared engine (treated as CommonJS) | integration tests | `shared/package.json` with `"type": "module"` |
| B3 | Nested database transactions failed during import | integration test | re-entrant `tx()` using SAVEPOINTs |
| B4 | Week grid: hour labels drifted further from the grid lines down the day | screenshot review | labels positioned absolutely per hour |
| B5 | Change lost if the browser reloaded within 250 ms of saving | e2e test | flush state on `pagehide` |
| B6 | Assistant wrote weekday names in lower case ("(monday)") | screenshot review | only *today/tomorrow/yesterday* are lower-cased |
| B7 | Focus timer state updates inside an effect (cascading renders) | lint (React compiler rules) | tick handled in the interval with `useEffectEvent` |
| B8 | Store wrote a ref during render | lint | ref updated in an effect |
| B9 | Exam list included already-marked exams in scheduling | unit test | scheduler skips exams with a score or in the past |
| B10 | Inputs in the account screen lost focus while syncing | code review | sub-forms moved to module-level components |
| B11 | Focus timer: stopping within a moment of starting raised "wake lock has not activated yet" on the web | feature audit | keep-awake activated and released in a guarded effect |
| B12 | Class reminders still fired on public holidays | code review, unit test | weeks with a holiday get one-off reminders that skip the holiday |
| B13 | Daily summary counted classes on public holidays | unit test | summary names the holiday and says there are no classes |
| B14 | Up to 90 notifications could be scheduled; iOS keeps only 64 | code review, unit test | total capped at 60, weekly reminders first |
| B15 | Server worked out "today" in UTC, so between 00:00 and 02:00 SAST it used yesterday | code review | server runs in Africa/Johannesburg (`TZ`) |
| B16 | Flashcards worded oddly ("What is The p-value?", "What is Steps?", two cards merged on one line) | screenshot review | article and capital handling; step lists, formulas, roles and several labels per line handled |
| B17 | Background glow missing on screens opened on top of another (flashcards) and on the assistant | screenshot review | SVG gradient ids made unique per instance; backdrop added to the assistant |

### 5.4 Device test checklist (Android)

| Check | How | Result |
| --- | --- | --- |
| Install APK from Releases | open APK on phone | _(record)_ |
| Notification permission prompt on first run (Android 13+) | finish onboarding | _(record)_ |
| Exam reminder arrives | add exam with 30-min reminder 35 min ahead | _(record)_ |
| Focus timer alarm with app in background | 15-min round, lock phone | _(record)_ |
| Native date and time pickers | add task / class | _(record)_ |
| Sign in to API over LAN (cleartext allowed) | Settings → Account | _(record)_ |
| Token survives restart; signed out after "Sign out" | restart app | _(record)_ |
| Dark / light theme follow system | change system theme | _(record)_ |
| Back gesture and keyboard handling | all forms | _(record)_ |

### 5.5 Performance

Measured on the development machine (Node 22):

| Operation | Time |
| --- | --- |
| Generate a 7-day plan (example semester) | 3.8 ms |
| Generate a 14-day plan | 3.9 ms |
| Compute all insights | 0.5 ms |
| Assistant reply | 3.6 ms |
| `GET /api/data` (full snapshot, 32 KB) | 6 ms |
| `POST /api/ai/schedule` (14 days) | 8 ms |
| `GET /api/ai/insights` | 4 ms |
| `POST /api/auth/login` | 274 ms (bcrypt cost 12, deliberately slow) |
| Web build (all screens) | 2.7 MB total, main bundle 1.1 MB |

Other measures: the reminder schedule is rebuilt at most once per change burst (debounced and serialised),
capped at 60 one-off and 30 weekly notifications; lists render only what is on screen in small datasets
typical for a semester; styles are created once per theme.

### 5.6 Security and POPIA testing

| Check | Result |
| --- | --- |
| SQL injection: all queries parameterised; `' OR 1=1 --` as email | 401, no error leak |
| XSS / markup: `<b>` in titles | stripped by validators (unit test U14, server validation) |
| Broken access control: cross-user reads/writes | blocked (I9) |
| Role escalation: student calling admin routes | 403 (I11) |
| Token tampering | 401 (I5) |
| Brute force | 429 after 20 login attempts / 15 min |
| Password storage | bcrypt only (I4) |
| Production without JWT secret | server refuses to start |
| Data minimisation | only study data; camera/mic/location permissions blocked |
| Right to erasure | delete account cascades (I12); local delete clears storage |
| Right of access | backup export; `GET /auth/export` |
| Consent | registration rejected without consent (400) |

---

## 6. Scrum Artifacts

### 6.1 Roles

Product Owner, Scrum Master and Developers as listed on the title page. Sprint length: two weeks.
Definition of Done: code reviewed, typecheck and lint clean, tests written and passing in CI, works on Android
and in the web demo, user-facing text checked.

### 6.2 Product backlog

| ID | User story | Priority | Points | Sprint | Status |
| --- | --- | --- | --- | --- | --- |
| PB1 | As a student I want to add my subjects so everything can be grouped by module | Must | 2 | 1 | Done |
| PB2 | As a student I want my weekly timetable so I know where I need to be | Must | 5 | 1 | Done |
| PB3 | As a student I want to add tasks with due dates and priorities | Must | 5 | 1 | Done |
| PB4 | As a student I want my data saved on the phone without an account | Must | 3 | 1 | Done |
| PB5 | As a student I want exams with countdowns and a topic checklist | Must | 5 | 2 | Done |
| PB6 | As a student I want reminders for exams, deadlines and classes | Must | 5 | 2 | Done |
| PB7 | As a student I want a notes section per subject | Must | 3 | 2 | Done |
| PB8 | As a student I want to log study time with a focus timer | Must | 5 | 2 | Done |
| PB9 | As a student I want the AI to plan my study time around my classes | Must | 8 | 3 | Done |
| PB10 | As a student I want to see my progress and AI insights | Must | 8 | 3 | Done |
| PB11 | As a student I want to add tasks by typing a sentence | Should | 3 | 3 | Done |
| PB12 | As a student I want an account to back up and sync my data | Must | 8 | 3 | Done |
| PB13 | As an admin I want to manage users and see usage | Must | 5 | 4 | Done |
| PB14 | As a student I want my privacy protected (POPIA) and to delete my data | Must | 3 | 4 | Done |
| PB15 | As a student I want flashcards from my notes | Could | 3 | 4 | Done |
| PB16 | As a student I want to ask an assistant what to study | Could | 5 | 4 | Done |
| PB17 | As a student I want exam mark predictions | Should | 3 | 3 | Done |
| PB18 | As a student I want dark and light themes | Could | 2 | 4 | Done |
| PB21 | As a South African student I want public holidays, 24-hour times and local support numbers | Should | 3 | 4 | Done |
| PB19 | As a student I want to share a timetable with classmates | Won't (this release) | 8 | – | Backlog |
| PB20 | As a student I want LMS deadlines imported automatically | Won't (this release) | 13 | – | Backlog |

### 6.3 Sprints

**Sprint 1: Foundations** (PB1–PB4, 15 points). Goal: a student can record their semester offline.
Delivered: data model and validators, subjects, timetable, tasks, local persistence, design system.

**Sprint 2: Exams, reminders and tracking** (PB5–PB8, 18 points). Goal: never miss an exam or deadline.
Delivered: exams with topics and reminders, local notifications, notes, focus timer and manual logging.

**Sprint 3: AI and accounts** (PB9–PB12, PB17, 30 points). Goal: the app plans and explains.
Delivered: schedule generator, insights with regression and forecasts, NLP quick add, REST API with JWT,
normalised database, sync outbox.

**Sprint 4: Admin, privacy and polish** (PB13–PB16, PB18, 18 points). Goal: release candidate.
Delivered: admin console and audit log, POPIA notice, consent, export/delete, flashcards, assistant, themes,
CI for APK and web demo, documentation.

Burndown (story points remaining at the end of each sprint): 81 → 66 → 48 → 18 → 0 (release backlog).

### 6.4 Sprint reviews

| Sprint | Demonstrated | Stakeholder feedback | Backlog changes |
| --- | --- | --- | --- |
| 1 | Add subjects, classes, tasks; data survives restart | Wanted to see the whole week at once | Added week grid view to PB2 |
| 2 | Exams, reminders, notes, focus timer | Reminders should be switchable per kind | Added notification switches to settings |
| 3 | AI plan with reasons; insights; sign-in and sync | Plans must say when work won't fit | Added shortfall warnings |
| 4 | Admin, privacy, assistant, flashcards, APK and demo | Ready to submit | PB19, PB20 left for a later release |

### 6.5 Sprint retrospectives

| Sprint | Went well | To improve | Action |
| --- | --- | --- | --- |
| 1 | Shared validators saved duplicate work | Stories too large to finish in a day | Split stories into tasks ≤ 1 day |
| 2 | Pure functions made reminders easy to test | Manual testing of notifications was slow | Moved reminder planning into a pure, unit-tested function |
| 3 | Same AI engine on phone and server | Sync bugs only showed with real data | Added integration tests with the example semester |
| 4 | CI caught lint and type errors before merge | Screenshots for docs took long by hand | Scripted screenshots with Playwright |

---

## 7. Conclusion

Study Planner meets the brief: a native mobile app with timetable creation, task management, exam reminders,
progress tracking, notes, an AI study schedule generator and AI performance insights, backed by a RESTful API
with a normalised database, JWT authentication with student and admin roles, hashed passwords, validated and
sanitised input, encrypted storage of the token and POPIA-aligned privacy controls. It is tested at unit,
integration and end-to-end level and built automatically. Future work: shared group timetables, LMS import,
server-sent push notifications and on-device machine-learning models trained on many students' anonymised data.

---

## 8. References

- Expo. (2026). *Expo documentation* (SDK 58). https://docs.expo.dev/
- Expo. (2026). *Expo Router*. https://docs.expo.dev/router/introduction/
- Meta Platforms. (2026). *React Native documentation*. https://reactnative.dev/docs/getting-started
- React. (2026). *React documentation: You might not need an effect*. https://react.dev/learn/you-might-not-need-an-effect
- OpenJS Foundation. (2026). *Express 5 documentation*. https://expressjs.com/
- Node.js. (2026). *node:sqlite*. https://nodejs.org/api/sqlite.html
- Jones, M., Bradley, J., & Sakimura, N. (2015). *JSON Web Token (JWT)* (RFC 7519). IETF. https://www.rfc-editor.org/rfc/rfc7519
- Fielding, R. T. (2000). *Architectural styles and the design of network-based software architectures* (Doctoral dissertation, University of California, Irvine).
- Provos, N., & Mazières, D. (1999). A future-adaptable password scheme. *USENIX Annual Technical Conference*.
- OWASP Foundation. (2021). *OWASP Top 10*. https://owasp.org/Top10/
- Republic of South Africa. (2013). *Protection of Personal Information Act 4 of 2013*. Government Gazette 37067.
- Information Regulator (South Africa). (2026). https://inforeg.org.za/
- Republic of South Africa. (1994). *Public Holidays Act 36 of 1994*.
- South African Depression and Anxiety Group (SADAG). (2026). *Helplines*. https://www.sadag.org/
- Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. *Psychological Bulletin, 132*(3), 354–380.
- Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). Improving students' learning with effective learning techniques. *Psychological Science in the Public Interest, 14*(1), 4–58.
- Rohrer, D., & Taylor, K. (2007). The shuffling of mathematics problems improves learning. *Instructional Science, 35*, 481–498.
- Cirillo, F. (2018). *The Pomodoro technique*. Currency.
- Luhn, H. P. (1958). The automatic creation of literature abstracts. *IBM Journal of Research and Development, 2*(2), 159–165.
- Schwaber, K., & Sutherland, J. (2020). *The Scrum Guide*. https://scrumguides.org/
- Anthropic. (2026). *Claude API documentation*. https://docs.anthropic.com/
