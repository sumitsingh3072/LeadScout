# LeadScout backend

Python 3.12, FastAPI on AWS Lambda, Neon for Postgres and sign-in, and the Gemini free tier for the AI work.

```
Site on Vercel ── /api/v1/*  API Lambda (function URL, FastAPI + Mangum)
                                │ jobs
                                ▼
                             SQS jobs queue ──► worker Lambda (2 at a time) ──► Gemini, Places, OSM, Tavily, websites
                                ▲                                          └──► Gmail / Outlook, Slack, Sheets, n8n
EventBridge Scheduler ──────────┘  each workspace's scheduled scouts, the next email that is due, and a daily clean-up
Neon: Auth (email code, Google) and Postgres (schema "app")
```

Both Lambdas run the same Docker image. Setting it up online is in [docs/setup.md](../docs/setup.md).

## API

Everything is under `/api/v1` and is either GET or POST. Send the Neon Auth access token as `Authorization: Bearer <token>`.

| # | Endpoint | What it does |
| --- | --- | --- |
| 1 | `GET /workspace?include=user,profile,schedule,sending,digest,usage,counts,connections,lastRun` | The signed-in user's workspace, created on first call. Ask only for the parts a screen needs. |
| 2 | `POST /workspace` | Save any of `profile`, `schedule`, `sending`, `digest`, `user.name`, `active`. `?dryRun=true` with a profile returns `estimate.matches` without saving. `active:false` deactivates: schedules and sending stop, mailbox tokens are dropped, data is kept. |
| 3 | `POST /runs` | `{kind:"scout", limit:25-100}` or `{kind:"profile", website?}`. 202 `{id, number, status}`; 409 if one of that kind is running; 429 `{retryAt}` when today's AI quota is used. |
| 4 | `GET /runs`, `GET /runs/{id}?include=steps,events,leads,profile&since=<eventId>` | Run history, and one run for the live progress screen (poll every 2 s with `since`). |
| 5 | `GET /leads?run=latest&segment=&minFit=&status=&q=&sort=fit&limit=&cursor=&include=stats,segments,run&format=json\|xlsx`, `GET /leads/{id}` | The inbox with segment tab counts, and one lead with signals, draft and company facts. `format=xlsx` returns the Excel file. |
| 6 | `POST /leads` | `{ids, status: approved\|skipped\|review}`, or for one lead `draft:{subject?, body?}` or `draft:{rewrite:"shorter"}`. Approved leads with an email get a `sendAt` slot. |
| 7 | `POST /integrations/{gmail\|outlook\|slack\|sheets\|n8n}` | Mailboxes: `{}` returns `authorizeUrl`. Others: `{url}` checks the link and sends a test. `{active:false}` disconnects. |

Public: `GET /integrations/{provider}/callback` (OAuth return) and `GET|POST /u/{token}` (opt-out link in every email). Interactive docs: `/api/v1/docs`.

## How a scout run works

1. **plan**: one Gemini Flash-Lite call turns the profile into up to 6 searches; Places, OpenStreetMap and Tavily return businesses; ones seen before (same domain) are skipped; one research job per new lead goes on the queue.
2. **research**: fetch a few pages of the lead's site, the domain's age from RDAP, then one Flash-Lite call returns fit, reasons, segment and (for fits of 70+) the first email.
3. **finish**: the last research job closes the run and posts results to Slack, Sheets, n8n and the digest email.

Approved emails are sent by the outbox from the user's own mailbox, spread 12 minutes apart between 09:00 and 18:00 in their time zone, up to their daily limit, skipping anyone who opted out. The outbox runs when the next email is due, not on a timer, so the database can sleep in between: Neon's free plan has 100 hours of compute a month. A run each day picks up anything it missed, such as an n8n webhook that was down.

### Gemini free tier

The free quota belongs to the Google Cloud project, so every user shares it. The app counts calls per Pacific-time day in `app.usage_daily` and stops at `DAILY_AI_CAP` (450): a run that hits it ends as `capped` with the leads found so far. The worker runs two jobs at a time to stay under the per-minute limit, and a 429 puts the job back on the queue for a minute. Model IDs are settings (`GEMINI_MODEL_FLASH`, `GEMINI_MODEL_LITE`), because Google renames and retires them. Google may use free-tier data to improve its products: switch to a paid key before real customers use it.

## Run it locally

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
# copy .env.example to .env and fill it in
cd src
..\.venv\Scripts\python -m leadscout.migrate # creates the tables
..\.venv\Scripts\python -m leadscout.dev     # http://localhost:8000/api/v1/docs
```

Locally, jobs run in a background thread and the outbox ticks every minute. Start the frontend with `npm run dev` in `../frontend`; Vite sends `/api/v1` to port 8000.

## Tests

The tests use a real Postgres and fake Gemini, lead sources and websites:

```powershell
docker run -d --rm --name leadscout-test-pg -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17-alpine
.venv\Scripts\python -m pytest
```

Set `TEST_DATABASE_URL` to use another server, but never one with real data: the tests drop and recreate a database there.

## Layout

```
migrations/          SQL, applied in order by leadscout.migrate
src/leadscout/
  api/               FastAPI app and the routes, one file per resource
  worker/            the jobs: profile, scout (plan, research), finish, outbox
  services/          Gemini, lead sources, web fetch, mail, Slack/Sheets/n8n, quota, scheduler, security
  store.py           shared reads and writes, response shapes
  config.py, db.py, auth.py, migrate.py
Dockerfile           the image both Lambdas run
tests/
```
