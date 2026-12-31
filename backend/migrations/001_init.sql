-- LeadScout's tables, in a schema of their own. `python -m leadscout.migrate` applies this file.
-- Only the backend connects, as the owner. Row-level security is on with no policies, so any other
-- role reads nothing.

create schema if not exists app;

create table app.workspaces (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique,                   -- the Neon Auth user ID
  owner_email text not null,
  owner_name  text,
  name        text not null default 'My workspace',
  active      boolean not null default true,
  profile     jsonb,                                  -- null until the first website read or edit
  settings    jsonb not null default '{}'::jsonb,     -- schedule, sending, digest
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table app.runs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  number       int  not null,
  kind         text not null check (kind in ('scout', 'profile')),
  trigger      text not null default 'manual' check (trigger in ('manual', 'schedule')),
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'capped')),
  phase        text not null default 'queued',
  lead_limit   int,
  website      text,
  found        int  not null default 0,
  processed    int  not null default 0,
  strong       int  not null default 0,
  drafted      int  not null default 0,
  segments     jsonb not null default '{}'::jsonb,
  result       jsonb,                                 -- profile runs: the drafted profile
  error        text,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  unique (workspace_id, kind, number)
);
-- One active run per kind and workspace: POST /runs answers 409 when this insert conflicts.
create unique index runs_one_active on app.runs (workspace_id, kind) where status in ('queued', 'running');
create index runs_by_workspace on app.runs (workspace_id, kind, started_at desc);

create table app.run_events (
  id     bigint generated always as identity primary key,
  run_id uuid not null references app.runs (id) on delete cascade,
  at     timestamptz not null default now(),
  text   text not null
);
create index run_events_by_run on app.run_events (run_id, id);

create table app.leads (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  run_id       uuid not null references app.runs (id) on delete cascade,
  dedupe_key   text not null,                        -- domain, or place:<id> when there is no site
  source       text not null,                        -- places, osm, web
  company      text not null,
  site         text,
  email        text,
  city         text,
  industry     text,
  size         text,
  founded      text,
  segment      text,
  fit          int,
  confidence   real,
  why          text,
  signals      jsonb not null default '[]'::jsonb,
  facts        jsonb not null default '[]'::jsonb,
  subject      text,
  body         text,
  -- new: found, not researched yet (hidden). review, approved, skipped, sent: in the inbox. failed: research failed (hidden).
  status       text not null default 'new' check (status in ('new', 'review', 'approved', 'skipped', 'sent', 'failed')),
  send_at      timestamptz,
  sent_at      timestamptz,
  pushed_at    timestamptz,                          -- sent to n8n after approval
  created_at   timestamptz not null default now(),
  unique (workspace_id, dedupe_key)                  -- the same business is never found twice
);
create index leads_inbox  on app.leads (run_id, fit desc);
create index leads_status on app.leads (workspace_id, status);
create index leads_due    on app.leads (send_at) where status = 'approved' and sent_at is null;

create table app.integrations (
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  provider     text not null check (provider in ('gmail', 'outlook', 'slack', 'sheets', 'n8n')),
  status       text not null default 'connected' check (status in ('connected', 'error')),
  label        text,                                 -- mailbox address or sheet title
  config       jsonb not null default '{}'::jsonb,   -- url, sheet id
  token_enc    text,                                 -- Fernet-encrypted refresh token (mailboxes)
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, provider)
);

create table app.suppressions (
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  email_hash   text not null,
  created_at   timestamptz not null default now(),
  primary key (workspace_id, email_hash)
);

-- Gemini calls per Pacific-time day for the whole app: the free tier quota belongs to the Google Cloud project.
create table app.usage_daily (
  day   date primary key,
  calls int not null default 0
);

alter table app.workspaces   enable row level security;
alter table app.runs         enable row level security;
alter table app.run_events   enable row level security;
alter table app.leads        enable row level security;
alter table app.integrations enable row level security;
alter table app.suppressions enable row level security;
alter table app.usage_daily  enable row level security;
