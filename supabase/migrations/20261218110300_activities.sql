-- T4 baseline 4/12: activities and their streams.
--
-- HARD RULE "Strava data never reaches the AI layer" (D1, Strava API Policy 5.3/5.10) is structural:
--   * activities.source is 'intervals_icu' or 'strava_display' and must agree with provider (check).
--   * activities.ai_eligible is GENERATED ALWAYS AS (source = 'intervals_icu') STORED.
--   * public.activities_for_ai and public.activity_streams_for_ai are security_invoker views that only
--     expose ai_eligible rows. The AI module (T7: chat tools, plan generator, analysis) MUST read
--     activities and streams ONLY through these two views, never from the base tables.
--   * public.analyses rejects rows that point at a non-eligible activity (trigger in 20261218111000).

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  provider text not null check (provider in ('intervals_icu', 'strava')),
  provider_activity_id text not null,
  source text not null check (source in ('intervals_icu', 'strava_display')),
  ai_eligible boolean generated always as (source = 'intervals_icu') stored,
  sport text not null
    check (sport in ('running', 'cycling', 'swimming', 'strength', 'walking', 'hiking', 'other')),
  name text,
  started_at timestamptz not null,
  duration_s integer check (duration_s >= 0),
  distance_m numeric(10, 1) check (distance_m >= 0),
  elevation_gain_m numeric(7, 1),
  avg_hr smallint check (avg_hr between 20 and 260),
  max_hr smallint check (max_hr between 20 and 260),
  avg_power_w smallint check (avg_power_w >= 0),
  avg_speed_mps numeric(6, 3) check (avg_speed_mps >= 0),
  avg_pace_s_per_km numeric(7, 1) check (avg_pace_s_per_km >= 0),
  training_load numeric(7, 1),
  calories integer check (calories >= 0),
  cadence numeric(5, 1) check (cadence >= 0),
  polyline text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (athlete_id, provider, provider_activity_id),
  unique (id, athlete_id),
  constraint activities_source_matches_provider check (
    (provider = 'intervals_icu' and source = 'intervals_icu')
    or (provider = 'strava' and source = 'strava_display')
  )
);

create index activities_athlete_started_idx on public.activities (athlete_id, started_at desc);

create table public.activity_streams (
  activity_id uuid primary key,
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  time_s integer[],
  distance_m real[],
  heartrate smallint[],
  cadence smallint[],
  power_w smallint[],
  velocity_mps real[],
  altitude_m real[],
  -- Array of [lat, lng] pairs.
  latlng double precision[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Composite FK: the stream's athlete must own the activity.
  foreign key (activity_id, athlete_id)
    references public.activities (id, athlete_id) on delete cascade
);

create index activity_streams_athlete_idx on public.activity_streams (athlete_id);

create view public.activities_for_ai with (security_invoker = true) as
  select * from public.activities where ai_eligible;

create view public.activity_streams_for_ai with (security_invoker = true) as
  select s.*
  from public.activity_streams s
  join public.activities a on a.id = s.activity_id and a.athlete_id = s.athlete_id
  where a.ai_eligible;

comment on view public.activities_for_ai is
  'ONLY source for activities in the AI layer (T7). Excludes Strava (display-only) rows.';
comment on view public.activity_streams_for_ai is
  'ONLY source for streams in the AI layer (T7). Excludes streams of Strava (display-only) activities.';

alter table public.activities enable row level security;
alter table public.activity_streams enable row level security;

revoke all on table public.activities, public.activity_streams from anon, authenticated;
grant select, insert, update, delete on table public.activities, public.activity_streams to authenticated;
grant all on table public.activities, public.activity_streams to service_role;

revoke all on table public.activities_for_ai, public.activity_streams_for_ai from anon, authenticated;
grant select on table public.activities_for_ai, public.activity_streams_for_ai to authenticated, service_role;
