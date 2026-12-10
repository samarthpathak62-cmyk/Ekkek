-- OwO farm state (Vercel serverless mode) - single row table.
-- Supabase SQL editor me ek baar chala do (ya connector se).

create table if not exists owofarm_state (
  id                smallint primary key default 1 check (id = 1),
  owner_id          text,
  running           boolean not null default false,
  paused            text,                       -- null | 'captcha' | 'no-reply'
  channel_id        text,
  pending_type      text,                       -- balance | give | hunt | sell | daily | owo
  pending_content   text,
  pending_sent_at   timestamptz,
  pending_message_id text,
  no_reply_streak   int not null default 0,
  balance           bigint,
  total_earned      bigint not null default 0,
  last_daily_at     timestamptz not null default '1970-01-01T00:00:00Z',
  last_balance_at   timestamptz,
  hunts             int not null default 0,
  sells             int not null default 0,
  commands_sent     int not null default 0,
  hunts_since_sell  int not null default 0,
  tick_count        int not null default 0,
  last_tick_at      timestamptz not null default '1970-01-01T00:00:00Z',
  last_log          text,
  last_error        text,
  updated_at        timestamptz not null default now()
);

insert into owofarm_state (id) values (1) on conflict (id) do nothing;

-- Service role ke liye hi access (RLS on, koi public policy nahi)
alter table owofarm_state enable row level security;

-- Har minute ka scheduler (deploy ke baad, URL + CRON_SECRET ke saath):
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select cron.schedule(
--   'owofarm-tick',
--   '* * * * *',
--   $cmd$
--   select net.http_post(
--     url     := 'https://<VERCEL-URL>/api/tick',
--     headers := '{"content-type":"application/json","authorization":"Bearer <CRON_SECRET>"}'::jsonb,
--     body    := '{}',
--     timeout_milliseconds := 25000
--   );
--   $cmd$
-- );
