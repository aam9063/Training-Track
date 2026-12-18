-- T4 baseline 6/12: training plans.

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  title text not null,
  goal_type text,
  goal_date date,
  sport text not null check (sport in ('running', 'cycling', 'strength', 'triathlon')),
  start_date date not null,
  end_date date not null,
  weeks smallint check (weeks between 1 and 52),
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  summary text,
  ai_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, athlete_id),
  constraint plans_dates_ordered check (end_date >= start_date)
);

create index plans_athlete_status_idx on public.plans (athlete_id, status);

alter table public.plans enable row level security;

revoke all on table public.plans from anon, authenticated;
grant select, insert, update, delete on table public.plans to authenticated;
grant all on table public.plans to service_role;
