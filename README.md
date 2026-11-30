# ReachInbox: Full-stack Email Job Scheduler

A production-style email scheduler service + dashboard. Users sign in with Google, compose an email, upload a CSV/TXT list of leads, choose a start time, a delay between emails and an hourly limit, and the backend sends every email at the right time through Ethereal (fake SMTP), even across server restarts.

| Layer | Tech |
| --- | --- |
| API | TypeScript, Express 5, Zod |
| Queue / scheduler | BullMQ delayed jobs on Redis (no cron anywhere) |
| Database | PostgreSQL (`pg`, plain SQL + tiny migration runner) |
| Search | Elasticsearch 8 (Postgres `ILIKE` fallback if ES is down) |
| SMTP | Ethereal Email via Nodemailer, multiple senders per user |
| Queue UI | Bull Board at `/admin/queues` |
| Alerts | Slack OAuth v2 (`incoming-webhook`) |
| Frontend | React 19 + Vite + TypeScript + Tailwind CSS 4 |

---

**Deploying online:** see [DEPLOY.md](DEPLOY.md) (one-click Render Blueprint in `render.yaml`).

## 1. Running it locally

### Prerequisites

- Node.js 20+ (22 recommended)
- Docker (for Postgres, Redis and Elasticsearch). You can also point the env vars at your own instances.

### Start the infrastructure

```bash
docker compose up -d          # postgres:5432, redis:6379 (AOF on), elasticsearch:9200
```

### Backend (Express API + BullMQ worker)

```bash
cd backend
cp .env.example .env          # then fill in JWT_SECRET, Google and Slack values (see below)
npm install
npm run dev                   # API on http://localhost:4000 (runs migrations on boot)
```

With `RUN_WORKER_IN_API=true` (the default in `.env.example`) the BullMQ worker runs inside the API process, which is the easiest way to develop. To run the worker as its own process (or several of them), set `RUN_WORKER_IN_API=false` and in another terminal run:

```bash
npm run dev:worker            # start as many as you like; they coordinate through Redis
```

Production build: `npm run build && npm start` (and `npm run start:worker`).

### Frontend

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

The Vite dev server proxies `/api`, `/auth` and `/admin` to `http://localhost:4000`, so the session cookie works without any CORS setup. Open http://localhost:5173 and click **Login with Google**.

Useful extra commands:

```bash
cd backend
npm test                      # unit tests (rate limiter, schedule planning, Redis race test)
npm run demo:load -- 1000 50  # schedule 1000 emails at once with an hourly limit of 50
node scripts/smtp-sink.mjs    # local SMTP sink on :2525 for fully offline testing
```

---

## 2. Configuration

All configuration lives in `backend/.env` (see `backend/.env.example`; every value is validated with Zod at boot).

### Ethereal Email (fake SMTP)

Nothing to configure. On a user's first login the backend calls Nodemailer's `createTestAccount()` and stores a fresh Ethereal inbox as that user's first **sender**. In Compose, the **From** dropdown has **+ New Ethereal sender**, which provisions another inbox, so you can send from multiple senders. Every sent email gets an Ethereal preview link, shown as **View delivered message on Ethereal** on the email page.

If you would rather use an existing Ethereal account, create one at https://ethereal.email/create and add it with:

```bash
curl -X POST localhost:4000/api/senders -H 'content-type: application/json' --cookie "ri_session=<your cookie>" \
  -d '{"mode":"manual","name":"Me","email":"x@ethereal.email","smtpUser":"x@ethereal.email","smtpPass":"..."}'
```

### Google OAuth (required for login)

1. Go to https://console.cloud.google.com/apis/credentials and create an **OAuth client ID** of type **Web application** (configure the consent screen first if asked; "External" + your account as a test user is fine).
2. Add the authorized redirect URI `http://localhost:4000/auth/google/callback`.
3. Put the values in `.env`: `GOOGLE_CLIENT_ID=...`, `GOOGLE_CLIENT_SECRET=...`.

The flow is the real authorization-code flow (state-protected), implemented in `backend/src/routes/auth.ts`. After login the user is redirected to the dashboard and the header shows their Google name, email and avatar.

### Slack (rate-limit alerts)

1. Create an app at https://api.slack.com/apps ("From scratch") and pick your workspace.
2. **OAuth & Permissions**, then **Scopes**: add the bot scope `incoming-webhook`.
3. Slack only accepts **HTTPS** redirect URLs, so expose the API: `ngrok http 4000`. In **OAuth & Permissions**, then **Redirect URLs**, add `https://<your-ngrok-domain>/auth/slack/callback`.
4. In `.env`: `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` (from **Basic Information**) and `SLACK_REDIRECT_URI=https://<your-ngrok-domain>/auth/slack/callback`.
5. In the dashboard, open the user menu (your name, top left) and choose **Connect Slack**. Pick a channel on Slack's consent screen, and you'll land back on the dashboard with a confirmation message in that channel. **Send test message** and **Disconnect Slack** are in the same menu.

---

## 3. Architecture

```
 React dashboard ──HTTP──▶ Express API ──INSERT──▶ PostgreSQL (source of truth)
                               │                        ▲
                               │ addBulk (delayed jobs, │ claim row / mark sent
                               │ jobId = email id)      │
                               ▼                        │
                         Redis (BullMQ) ◀──────── BullMQ Worker(s) ──SMTP──▶ Ethereal
                          ▲  delayed ZSET              │  │
                          │  rl:sender:<id>:<hour>     │  └─ Slack webhook (limit hit)
                          │  limiter keys              ▼
                   Bull Board UI               Elasticsearch (search index)
```

### How scheduling works

1. `POST /api/emails/schedule` validates input, de-duplicates recipients and **plans** a send time per recipient: `start + i × delay`, never putting more than the batch's hourly limit into one clock hour (`planSchedule` in `queue/rateLimiter.ts`).
2. In **one transaction**, it inserts an `email_batches` row and one `emails` row per recipient (bulk `INSERT … SELECT FROM UNNEST`, so 1000+ rows take one statement).
3. It enqueues one **BullMQ delayed job per email** with `delay = scheduled_at − now` and `jobId = email-<row id>`, using `addBulk` in chunks of 500.
4. When a job's delay expires, a worker picks it up (`queue/processor.ts`):
   - skip if the row is already `sent` or `failed` (idempotency),
   - reserve a slot in the sender's hourly counter (see rate limiting),
   - **atomically claim** the row (`UPDATE … SET status='sending' WHERE status IN ('scheduled','rate_limited')`),
   - send through the sender's pooled Nodemailer transport, then mark the row `sent` with `sent_at`, `message_id` and the Ethereal preview URL.
5. Failures retry with exponential backoff (`SEND_MAX_ATTEMPTS`, default 3). After the last attempt the row becomes `failed` with the error, and it shows up in **Sent** with a red Failed pill.

There are **no cron jobs** (OS or library). Time-based execution is entirely BullMQ's delayed-job ZSET in Redis.

### How persistence on restart is handled

- **Jobs live in Redis**, not in process memory. Redis runs with AOF (`appendonly yes`, `fsync everysec`) in `docker-compose.yml`, so delayed jobs survive Redis restarts too. When the API/worker comes back, BullMQ simply keeps firing jobs at their **original timestamps**; nothing restarts from scratch. Jobs that became due while the server was down run immediately on boot.
- **Postgres is the source of truth.** On every API boot `reconcilePendingEmails()` scans `scheduled / rate_limited / sending` rows and re-enqueues any row whose job is missing (e.g. Redis data was wiped, or the process died between the DB commit and the enqueue). Because `jobId = row id`, re-enqueueing a row that already has a job is a no-op.
- **In-flight jobs:** if a worker dies mid-job, BullMQ's stalled-job checker hands the job to another worker. A row left in `sending` is only re-claimed after `STALE_SENDING_MS` (60 s), so a slow but alive worker is never raced.
- **Graceful shutdown** (`SIGINT`/`SIGTERM`) closes the HTTP server, waits for active jobs, then closes Redis and Postgres.

### Idempotency (no email is sent twice)

| Layer | Guard |
| --- | --- |
| HTTP | Optional `Idempotency-Key` header (the UI sends one per compose session); a repeat returns the original batch. |
| DB | `UNIQUE (batch_id, to_email)` stops duplicate recipients in one batch. |
| Queue | `jobId = email-<row id>`: BullMQ refuses a second job with the same id. |
| Worker | Row must be `scheduled`/`rate_limited` and is claimed with an atomic `UPDATE … RETURNING`; finished rows are skipped. |
| SMTP | Deterministic `Message-ID: <row id@reachinbox.local>` so any downstream system can dedupe. |

The only remaining window is a crash *after* the SMTP server accepted the message but *before* the `sent` update commits. That row would be retried, which is the standard at-least-once trade-off (documented below).

### How rate limiting and concurrency are implemented

**Worker concurrency.** `WORKER_CONCURRENCY` (default 5) jobs per worker process. It is safe to raise it, or to run many worker processes, because every shared decision is made atomically in Redis or Postgres: the row claim is a single `UPDATE`, the hourly counter is a Lua script, and Nodemailer transports are pooled per sender.

**Minimum delay between sends (2 seconds).** I chose a **minimum of 2 s between any two sends** (`MIN_DELAY_BETWEEN_EMAILS_MS=2000`), enforced with BullMQ's **global limiter** `{ max: 1, duration: 2000 }`. The limiter is stored in Redis, so the gap holds across all workers and machines, not just per process. On top of that, each batch's **Delay between 2 emails** from the Compose screen spaces that batch's planned send times.

**Emails per hour (per sender).** `MAX_EMAILS_PER_HOUR_PER_SENDER` (default 200) is the global ceiling, and each batch can pick a lower **Hourly Limit** in the UI. Enforcement:

- A Redis counter per sender per **clock hour**: `rl:sender:<senderId>:<floor(now / 1h)>`.
- A Lua script does *check < limit → INCR → set TTL* atomically, so 50 concurrent workers can never over-send (covered by a race test in `rateLimiter.test.ts`). If the SMTP send then fails, the slot is released.
- **When the limit is reached, nothing is dropped or failed.** The job is moved back to *delayed* (`job.moveToDelayed` + `DelayedError`, which doesn't consume a retry attempt) into the **next hour window**. Its offset inside that window is derived from its original scheduled time, so earlier emails still come out first, and the 2 s global gap then spaces them out. The row's status becomes `rate_limited` (amber pill "Waiting (hourly limit)") with its new time.
- Per-batch planning means a single batch mostly never hits the limiter at runtime; the runtime counter is what protects you when several batches share a sender.

Trade-off: windows are clock-aligned hours (simple, predictable, cheap) rather than a sliding 60-minute window, so up to 2× the limit could go out across a window boundary (e.g. 200 at 10:59 and 200 at 11:00).

**Slack notification on limit hit.** The first job that finds a sender's window full sets `rl:notified:<sender>:<window>` with `SET NX`, so exactly **one** alert is sent per sender per hour, however many workers notice at once. The alert posts to the user's connected Slack webhook with the sender, the limit, how many emails are queued and when sending resumes. The connection is read from Postgres on every alert, so connecting or disconnecting takes effect immediately without a redeploy. If the user hasn't connected Slack, the alert is just skipped (no crash). If Slack reports the webhook as revoked, the connection is removed so the UI offers **Connect Slack** again.

### Behavior under load (1000+ emails at the same time)

- **Scheduling** 1000 emails is one transaction and two `addBulk` calls. `npm run demo:load -- 1000 50` schedules 1000 emails in well under a second.
- **Sending** is bounded by the global limiter: at most one send every 2 s (about 1800/hour across the whole system). Jobs simply wait in Redis.
- **Hourly limits**: with a limit of 50, the batch is planned across 20 hour windows, and anything that still overflows at runtime is pushed to the next window in order. Nothing is dropped and memory stays flat (each job holds only ids).
- **Throughput scaling**: raise `MIN_DELAY_BETWEEN_EMAILS_MS` / the limits per provider policy, or add workers. The limits are global, so adding workers adds resilience, not extra sends.

### Search (Elasticsearch)

Every email is indexed (`emails` index: subject, recipient, body text, sender, status, timestamps) when it is scheduled, and its status and times are updated as it moves through `rate_limited → sent / failed`. The dashboard search box calls `GET /api/emails/search?q=…&tab=…`, which runs a `multi_match` (prefix + fuzzy) query scoped to the user and tab, then hydrates live status from Postgres. On boot the index is created if missing and backfilled if empty. If ES is unavailable, search transparently falls back to Postgres `ILIKE` and scheduling is never blocked.

### Live queue dashboard

Bull Board is mounted at **http://localhost:4000/admin/queues** (also linked from the user menu as **Queue dashboard**; you need to be logged in). It shows delayed, waiting, active, completed and failed jobs in real time.

---

## 4. API reference

All `/api/*` routes need the `ri_session` cookie set by Google login.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/auth/google` | Start Google OAuth |
| GET | `/auth/google/callback` | OAuth callback, which sets the session cookie |
| GET | `/auth/me` | Current user |
| POST | `/auth/logout` | Clear session |
| POST | `/api/emails/schedule` | `{ senderId, subject, body, recipients[], startAt?, delaySeconds, hourlyLimit }` plus optional `Idempotency-Key` header |
| GET | `/api/emails?tab=scheduled\|sent&limit&offset` | List |
| GET | `/api/emails/stats` | Counts for the sidebar |
| GET | `/api/emails/search?q=&tab=` | Elasticsearch search |
| GET | `/api/emails/:id` | Email detail |
| GET / POST | `/api/senders` | List senders, or create one (`{mode:"ethereal"}` or `{mode:"manual", …}`) |
| GET / DELETE | `/api/slack` | Slack status, or disconnect |
| POST | `/api/slack/test` | Send a test Slack message |
| GET | `/auth/slack`, `/auth/slack/callback` | Slack OAuth |
| GET | `/admin/queues` | Bull Board |

Example (Postman/curl, after copying the `ri_session` cookie from the browser):

```bash
curl -X POST http://localhost:4000/api/emails/schedule \
  -H 'content-type: application/json' -H 'Idempotency-Key: demo-1' \
  --cookie "ri_session=$COOKIE" \
  -d '{"senderId":"<id from /api/senders>","subject":"Hi","body":"<p>Hello</p>",
       "recipients":["a@example.com","b@example.com"],
       "startAt":"2030-01-01T10:00:00Z","delaySeconds":5,"hourlyLimit":100}'
```

---

## 5. Features implemented

### Backend

| Requirement | Where |
| --- | --- |
| Accept scheduling requests via API, store in Postgres | `routes/emails.ts`, `services/emailService.ts`, `db/migrations/001_init.sql` |
| BullMQ delayed jobs, no cron | `queue/emailQueue.ts` |
| Multiple senders via Ethereal SMTP | `services/senderService.ts`, `lib/mailer.ts` |
| Elasticsearch indexing and search | `lib/elastic.ts`, `queue/reconcile.ts` (backfill) |
| Live BullMQ dashboard | `app.ts` (Bull Board at `/admin/queues`) |
| Persistence across restarts, no duplicates | Redis AOF, `queue/reconcile.ts`, `queue/processor.ts` |
| Configurable worker concurrency | `WORKER_CONCURRENCY`, `queue/worker.ts` |
| Min delay between sends (2 s) | BullMQ global limiter, `MIN_DELAY_BETWEEN_EMAILS_MS` |
| Per-sender hourly limit, Redis-backed, reschedule to next window | `queue/rateLimiter.ts`, `queue/processor.ts` |
| Slack OAuth plus live alert on limit hit | `routes/slack.ts`, `services/slackService.ts` |
| Idempotency | see the table in section 3 |

### Frontend (matches the Figma)

| Requirement | Where |
| --- | --- |
| Real Google login, then redirect to dashboard | `pages/LoginPage.tsx`, `context/AuthContext.tsx` |
| Header with name, email, avatar and Logout | `components/layout/UserMenu.tsx` |
| Scheduled and Sent tabs, Compose button | `components/layout/Sidebar.tsx`, `pages/InboxPage.tsx` |
| Compose: subject, body (rich text), CSV/TXT upload with detected count, start time (Send Later), delay, hourly limit | `pages/ComposePage.tsx`, `components/compose/*` |
| Scheduled list: email, subject, scheduled time, status | `components/emails/EmailRow.tsx`, `components/ui/StatusPill.tsx` |
| Sent list: email, subject, sent time, status (sent/failed) | same components |
| Loading skeletons, empty states, error states, toasts | `components/emails/EmailList.tsx`, `components/ui/*`, `context/ToastContext.tsx` |
| Email detail view | `pages/EmailDetailPage.tsx` |
| Search, status filter, refresh (toolbar from Figma) | `components/emails/ListToolbar.tsx` |
| Slack connect/disconnect/test, Queue dashboard link | `components/layout/UserMenu.tsx` |

Lists poll every 5 s, so you can watch an email go `Scheduled → Sending → Sent` live.

---

## 6. Demo script (for the video)

1. `docker compose up -d`, `npm run dev` in `backend` and `frontend`. Log in with Google.
2. **Compose**: upload a CSV (the count of detected emails is shown), set the subject and body, delay `5`, hourly limit `3`. Use the clock icon to pick a start time a couple of minutes ahead, then **Send Later**.
3. **Scheduled** tab shows the rows with orange time pills. Open the **Queue dashboard** to see the delayed jobs.
4. **Restart scenario**: stop the backend (`Ctrl+C`) before the start time, wait until the time has passed, start it again. The emails are sent right away, once each, and appear under **Sent** with Ethereal preview links.
5. **Rate limit and Slack**: with Slack connected, schedule more emails than the hourly limit (or run `npm run demo:load -- 50 3`). Rows turn amber ("waiting for hourly limit"), a Slack alert arrives, and the Bull Board shows the jobs moved into the next hour.

---

## 7. Assumptions, shortcuts and trade-offs

- **Delivery semantics are at-least-once at the SMTP boundary.** Everything before and after SMTP is idempotent, but a crash in the few milliseconds between SMTP accepting a message and the DB recording it can cause one resend. Exactly-once across an external SMTP server isn't possible without provider-side dedupe; the stable `Message-ID` is there for that.
- **Hour windows are clock-aligned**, not sliding (see rate limiting above).
- **Hourly limit is per sender.** A batch's own hourly limit is applied as `min(batch limit, MAX_EMAILS_PER_HOUR_PER_SENDER)` to that sender's shared counter.
- **The email/password form on the login page** is kept to match the Figma, but the assignment requires Google OAuth, so it only shows a hint to use Google.
- **Attachments** (paperclip icon in the Figma) aren't part of the requirements and are not implemented; the icon is shown disabled.
- **Ethereal credentials** are stored in Postgres in plain text because they are throwaway test inboxes. Real SMTP credentials would be encrypted at rest (KMS / envelope encryption).
- **Slack** uses the `incoming-webhook` OAuth scope: the user picks the channel during consent and we store the webhook per user (the user is the tenant here).
- **Sessions** are a signed JWT in an `httpOnly`, `SameSite=Lax` cookie (7 days).
- **Elasticsearch** is a secondary index. Writes to it are best-effort and are re-synced by the boot-time backfill.

---

## 8. Project structure

```
backend/
  src/
    config/env.ts            # Zod-validated configuration
    db/                      # pg pool, migration runner, SQL migrations
    lib/                     # redis, elasticsearch, mailer (ethereal), logger
    queue/
      emailQueue.ts          # BullMQ queue + idempotent bulk enqueue
      processor.ts           # job handler: rate limit, claim, send, retry, Slack alert
      rateLimiter.ts         # Redis Lua hourly counter + schedule planning (+ tests)
      reconcile.ts           # restart reconciliation + ES backfill
      worker.ts              # Worker with concurrency + global limiter
    routes/                  # auth (Google), emails, senders, slack
    services/                # business logic
    app.ts / server.ts / worker.ts
  scripts/                   # load-test.ts, smtp-sink.mjs
frontend/
  src/
    api/                     # typed API client + response types
    components/{ui,layout,emails,compose}
    context/                 # auth + toasts
    hooks/                   # useAsync (loading/polling), useDebounce
    pages/                   # Login, Inbox (Scheduled/Sent), EmailDetail, Compose
docker-compose.yml           # Postgres, Redis (AOF), Elasticsearch
```
