# ReachInbox Email Job Scheduler

A full-stack production-grade email scheduling service and dashboard built with Express.js, TypeScript, BullMQ, Redis, PostgreSQL, Elasticsearch, Ethereal Email, and Next.js.

## Tech Stack

- **Backend**: Node.js, TypeScript, Express.js, BullMQ, ioredis, PostgreSQL (`pg`), Elasticsearch (`@elastic/elasticsearch`), Nodemailer (Ethereal SMTP), Bull Board (`/admin/queues`)
- **Frontend**: Next.js (App Router), React, TypeScript, Tailwind CSS, Lucide Icons
- **Infrastructure**: Docker Compose (PostgreSQL 16, Redis 7 with AOF persistence, Elasticsearch 8.13)

---

## Setup & Running Locally

### 1. Start Infrastructure (PostgreSQL, Redis, Elasticsearch)

```bash
docker compose up -d
```

### 2. Backend Setup

```bash
cd backend
cp .env.example .env
npm install
```

Update `backend/.env` with your credentials:
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`: From Google Cloud Console (Authorized redirect URI: `http://localhost:4000/api/auth/google/callback`).
- `SLACK_CLIENT_ID` & `SLACK_CLIENT_SECRET`: From Slack App OAuth & Permissions (Redirect URI: `http://localhost:4000/api/auth/slack/callback`, Scopes: `incoming-webhook`, `chat:write`).
- `ETHEREAL_SENDERS` (optional): JSON array of Ethereal SMTP accounts. If left blank, the backend automatically provisions Ethereal test accounts on startup via `nodemailer.createTestAccount()`.
- `MIN_EMAIL_DELAY_MS`: Minimum delay between sends per sender (default `2000` ms = 2 seconds).
- `MAX_EMAILS_PER_HOUR_PER_SENDER`: Default hourly limit per sender (default `200`).
- `WORKER_CONCURRENCY`: BullMQ worker concurrency (default `5`).

Start the backend (API + in-process BullMQ worker):

```bash
npm run dev
```

To run the BullMQ worker in a separate process, set `RUN_WORKER_IN_PROCESS=false` in `backend/.env` and run:

```bash
npm run worker
```

- **Backend API**: `http://localhost:4000`
- **BullMQ Live Dashboard**: `http://localhost:4000/admin/queues`

### 3. Frontend Setup

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

- **Frontend App**: `http://localhost:3000`

---

## Architecture Overview

### Scheduling (No Cron)
- When `POST /api/emails/schedule` is called, each recipient email is persisted in PostgreSQL (`emails` table) with an `idempotency_key` and indexed in Elasticsearch.
- A BullMQ delayed job is enqueued in the `email-scheduler` queue with `jobId: email.id` and `delay = max(0, startTime - now) + index * delayBetweenMs`.
- No `node-cron`, `agenda`, or OS-level cron is used anywhere.

### Persistence & Idempotency on Restart
- **Redis AOF (`--appendonly yes`)** preserves all delayed and waiting BullMQ jobs across Redis/server restarts.
- On server startup, `recoverPendingEmails()` queries PostgreSQL for any rows with `status = 'scheduled'` that do not have an active BullMQ job and re-enqueues them with their remaining delay.
- Using `jobId: email.id` prevents duplicate jobs in BullMQ.
- Before sending, the worker executes an atomic `UPDATE emails SET status = 'sending' WHERE id = $1 AND status = 'scheduled' RETURNING id` in PostgreSQL, ensuring an email is never sent twice even under concurrent workers or retries.

### Rate Limiting, Delay & Concurrency
- **Worker Concurrency**: Configured via `WORKER_CONCURRENCY` on the BullMQ `Worker`.
- **Minimum Delay Between Sends**: Enforced across concurrent workers using a Redis Lua script (`RESERVE_SLOT_LUA`) on `sender:next_slot:{senderEmail}`. Each job atomically reserves the next available send timestamp spaced by `max(MIN_EMAIL_DELAY_MS, delayBetweenEmails)`. If the wait exceeds 3 seconds, the job is moved back to delayed (`job.moveToDelayed`) so worker slots remain free. Default minimum delay is **2 seconds** (`2000ms`).
- **Hourly Rate Limit Per Sender**: Tracked in Redis using `INCR` on `ratelimit:sender:{senderEmail}:{YYYY-MM-DDTHH}` with a 3700-second TTL.
  - When the hourly limit is reached, the counter is decremented and the job is **not** dropped or failed.
  - It is rescheduled to the start of the next UTC hour plus an order-preserving staggered slot (`ratelimit:reschedule:{senderEmail}:{nextHour}`) via `job.moveToDelayed()` + `DelayedError`.
  - PostgreSQL `scheduled_at` and the Elasticsearch document are updated to reflect the new send time.
- **Slack Rate-Limit Alerts**: When a sender hits its hourly limit, `notifyRateLimitHit` sends a live Slack message using the user's stored OAuth webhook/token (deduped once per sender per hour window via Redis `SET NX`). If Slack is not connected, it safely no-ops.

### Behavior Under Load (1000+ Emails)
- Scheduling 1000+ emails inserts rows with staggered delays and enqueues them as BullMQ delayed jobs.
- Workers process up to `WORKER_CONCURRENCY` jobs in parallel while the Redis Lua slot reserver serializes per-sender SMTP dispatch spacing.
- Once a sender reaches its hourly cap, remaining jobs for that hour are cleanly deferred into subsequent hour windows without blocking other senders or exhausting worker threads.

---

## Features Implemented

### Backend
- Express.js + TypeScript REST API (`/api/auth/*`, `/api/emails/*`, `/api/senders`)
- Real Google OAuth 2.0 + Email/Password authentication with JWT cookies
- Real Slack OAuth v2 connect/disconnect + live rate-limit notifications
- PostgreSQL persistence + startup recovery + idempotency
- BullMQ delayed job scheduler + Bull Board UI at `/admin/queues`
- Multi-sender Ethereal Email SMTP transport
- Elasticsearch indexing and full-text search with PostgreSQL fallback

### Frontend (Next.js + Tailwind CSS)
- Login page with Google OAuth and email login
- Dashboard with sidebar (`ONG` logo, user profile menu with Slack connect/disconnect, BullMQ link, Logout, `Compose` button, `Scheduled` and `Sent` tabs with live counts)
- Search bar (backed by Elasticsearch), starred filter, refresh, and clickable email rows
- Compose New Email page with sender selector, recipient chips, CSV/TXT lead list upload & email counter, delay & hourly limit inputs, rich-text toolbar, and `Send Later` date/time & preset popover
- Email Detail view with Ethereal preview link, star toggle, and delete action

---

## Assumptions & Trade-offs
- Elasticsearch runs in single-node mode without X-Pack security for local development; if Elasticsearch is unavailable, search gracefully falls back to PostgreSQL `ILIKE`.
- Hourly rate-limit windows align to UTC hour boundaries (`YYYY-MM-DDTHH`) so multi-instance workers share exact window keys without clock drift.
- In-process worker execution is enabled by default (`RUN_WORKER_IN_PROCESS=true`) for single-command local startup, and can be split into a dedicated worker process via `npm run worker`.
