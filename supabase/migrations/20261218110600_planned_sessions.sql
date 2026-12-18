-- T4 baseline 7/12: planned sessions (calendar entries), inside a plan or one-off.

create table public.planned_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid,
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  scheduled_date date not null,
  sport text not null check (sport in ('running', 'cycling', 'strength', 'swimming', 'mobility')),
  title text not null,
  purpose text,
  duration_min smallint check (duration_min > 0 and duration_min <= 1440),
  intensity text,
  -- Structured workout (steps with targets relative to the athlete thresholds).
  steps jsonb not null default '[]',
  library_session_id uuid references public.kb_sessions (id) on delete set null,
  status text not null default 'planned' check (status in ('planned', 'completed', 'missed', 'cancelled')),
  source text not null default 'manual' check (source in ('ai', 'library', 'manual')),
  ai_rationale text,
  completed_activity_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Composite FKs: the plan and the completed activity must belong to the same athlete.
  foreign key (plan_id, athlete_id)
    references public.plans (id, athlete_id) on delete cascade,
  foreign key (completed_activity_id, athlete_id)
    references public.activities (id, athlete_id) on delete set null (completed_activity_id)
);

create index planned_sessions_athlete_date_idx on public.planned_sessions (athlete_id, scheduled_date);
create index planned_sessions_plan_idx on public.planned_sessions (plan_id) where plan_id is not null;
create index planned_sessions_library_idx on public.planned_sessions (library_session_id)
  where library_session_id is not null;
create index planned_sessions_activity_idx on public.planned_sessions (completed_activity_id)
  where completed_activity_id is not null;

alter table public.planned_sessions enable row level security;

revoke all on table public.planned_sessions from anon, authenticated;
grant select, insert, update, delete on table public.planned_sessions to authenticated;
grant all on table public.planned_sessions to service_role;
