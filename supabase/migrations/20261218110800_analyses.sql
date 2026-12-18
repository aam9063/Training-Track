-- T4 baseline 9/12: analyses (numbers computed in code + LLM narrative), cached per activity.
-- Rows for Strava (display-only) activities are rejected by trigger (20261218111000_triggers).

create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  activity_id uuid,
  kind text not null check (kind in ('activity', 'load', 'weekly')),
  -- Period covered by 'load'/'weekly' analyses.
  period_start date,
  period_end date,
  metrics jsonb not null default '{}',
  narrative text,
  model text,
  prompt_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (activity_id, athlete_id)
    references public.activities (id, athlete_id) on delete cascade,
  constraint analyses_activity_kind_has_activity check (kind <> 'activity' or activity_id is not null),
  constraint analyses_period_ordered check (period_end is null or period_start is null or period_end >= period_start)
);

-- One cached narrative per activity and kind.
create unique index analyses_activity_kind_uidx on public.analyses (activity_id, kind)
  where activity_id is not null;
create index analyses_athlete_created_idx on public.analyses (athlete_id, created_at desc);

alter table public.analyses enable row level security;

revoke all on table public.analyses from anon, authenticated;
grant select, insert, update, delete on table public.analyses to authenticated;
grant all on table public.analyses to service_role;
