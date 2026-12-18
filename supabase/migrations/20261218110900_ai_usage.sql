-- T4 baseline 10/12: per-athlete daily AI usage counters (quotas, T7).
-- Athletes may read their own rows; only service_role writes (no write grants for authenticated).

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  day date not null default current_date,
  feature text not null check (feature in ('chat', 'plan', 'analysis', 'embedding')),
  count integer not null default 0 check (count >= 0),
  tokens_in bigint not null default 0 check (tokens_in >= 0),
  tokens_out bigint not null default 0 check (tokens_out >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (athlete_id, day, feature)
);

alter table public.ai_usage enable row level security;

revoke all on table public.ai_usage from anon, authenticated;
grant select on table public.ai_usage to authenticated;
grant all on table public.ai_usage to service_role;
