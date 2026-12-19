# Study Planner API

REST API behind the Study Planner app: accounts with roles (student / admin), sync of every record,
the AI planning and insight engine, and an admin console. Node 22 + Express 5 + SQLite (`node:sqlite`).

The app works without it. Sign in from **Settings → Account** to back up, sync between devices, use the
admin console and (optionally) the language-model coach.

## Run it

```bash
cd server
npm install
cp .env.example .env      # optional: set JWT_SECRET, PORT, ANTHROPIC_API_KEY
npm run seed              # admin@studyplanner.local / Admin12345, demo@studyplanner.local / Student123
npm run dev               # http://localhost:4000/api
npm test                  # integration tests (in-memory database)
```

The first account that registers becomes an admin. In the app, use the address the server prints:
`http://10.0.2.2:4000` on the Android emulator, or your computer's LAN address on a phone.

With Docker (from the repository root):

```bash
docker build -f server/Dockerfile -t study-planner-api .
docker run -p 4000:4000 -e JWT_SECRET="$(openssl rand -hex 32)" -v sp-data:/app/server/data study-planner-api
```

`render.yaml` in the repository root deploys it to Render with a persistent disk.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port |
| `TZ` | `Africa/Johannesburg` | Time zone used for "today" in insights, the assistant and quick add |
| `JWT_SECRET` | random per start | Token signing key, 32+ characters. **Required** with `NODE_ENV=production`. |
| `DB_FILE` | `data/study-planner.db` | SQLite file (`:memory:` for tests) |
| `CORS_ORIGINS` | any | Comma-separated browser origins allowed |
| `ANTHROPIC_API_KEY` | none | Turns on the language-model coach for schedule, insights and assistant. Without it the built-in engine answers. |
| `AI_MODEL` | `claude-opus-5-5` | Model used by the coach |
| `AI_DISABLED` | none | `1` forces the built-in engine |

## Endpoints

All bodies are JSON. Errors are `{ "error": { "code", "message", "fields"? } }` with a fitting status:
400 invalid input, 401 no/invalid token, 403 wrong role or disabled account, 404 not found,
409 conflict (email taken, id owned by someone else), 413 body too large, 429 too many login attempts.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | – | Status and which AI engine is active |
| POST | `/api/auth/register` | – | `{name, email, password, consent: true}` → 201 `{token, user}` |
| POST | `/api/auth/login` | – | `{email, password}` → `{token, user}` (rate limited) |
| GET / PUT | `/api/auth/me` | user | Read / update your name |
| PUT | `/api/auth/password` | user | `{current, next}` → 204 |
| GET | `/api/auth/export` | user | Everything stored about you (POPIA access request) |
| DELETE | `/api/auth/me` | user | `{password}` → 204, deletes the account and all its data |
| GET | `/api/data` | user | Full snapshot of your data |
| POST | `/api/data/import` | user | `{data, mode: "merge" \| "replace"}` |
| DELETE | `/api/data` | user | Delete all your study data, keep the account |
| GET / PUT | `/api/prefs` | user | Study preferences |
| GET | `/api/{collection}` | user | List; filters `from`, `to`, `subjectId`, `limit` |
| GET | `/api/{collection}/{id}` | user | One record |
| POST | `/api/{collection}` | user | Create → 201 + `Location` |
| PUT | `/api/{collection}/{id}` | user | Create or replace (idempotent; used by sync) → 201 / 200 |
| PATCH | `/api/{collection}/{id}` | user | Partial update |
| DELETE | `/api/{collection}/{id}` | user | 204 |
| GET | `/api/ai/status` | user | Active AI engine |
| POST | `/api/ai/schedule` | user | `{from?, days?, save?}` → study plan with reasons, shortfalls and coach notes |
| GET | `/api/ai/insights` | user | Productivity score, risks, forecasts, grade model, coach review |
| POST | `/api/ai/assistant` | user | `{message, history?}` → reply, intent, suggestions |
| POST | `/api/ai/quick-add` | user | `{text}` → parsed task or exam |
| POST | `/api/ai/notes/{id}/summary` | user | Summary, key terms and flashcards |
| GET | `/api/admin/stats` | admin | Usage figures |
| GET | `/api/admin/users?q=` | admin | Users with activity |
| PATCH | `/api/admin/users/{id}` | admin | `{role?, disabled?}` |
| DELETE | `/api/admin/users/{id}` | admin | Delete a user and their data |
| GET | `/api/admin/audit` | admin | Last 200 audit log entries |

`{collection}` is one of `subjects`, `classes`, `tasks`, `exams`, `notes`, `sessions`, `assessments`, `plan`.

## Security

- Passwords hashed with bcrypt (cost 12); one generic message for wrong email or password.
- JWT (HS256, 7 days); the user is re-read on every request, so a disabled account or role change applies at once.
- Every query is scoped to the signed-in user; writing to another user's id returns 409.
- Input validated and cleaned by the same validators the app uses (`shared/validate.ts`).
- helmet headers, CORS allow-list, 2 MB body limit, login rate limit, parameterised SQL only.
- Admin actions and account deletions are written to `audit_log`.
