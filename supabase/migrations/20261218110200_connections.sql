-- T4 baseline 3/12: external platform connections and their secrets.
-- connections        : readable by the owning athlete (status, scopes, last sync).
-- connection_secrets : OAuth tokens. RLS enabled with NO policies and no grants for anon/authenticated,
--                      so only service_role (edge functions) can read or write them. T5 stores the
--                      tokens encrypted at the application layer before writing them here.

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  provider text not null check (provider in ('intervals_icu', 'strava')),
  external_user_id text,
  status text not null default 'active' check (status in ('active', 'revoked', 'error', 'expired')),
  scopes text[] not null default '{}',
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (athlete_id, provider),
  -- One external account can be linked to one athlete only (webhooks resolve the athlete from it).
  unique (provider, external_user_id),
  -- Target of the composite FK from connection_secrets.
  unique (id, athlete_id)
);

create table public.connection_secrets (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null unique,
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (connection_id, athlete_id)
    references public.connections (id, athlete_id) on delete cascade
);

comment on table public.connection_secrets is
  'OAuth tokens (encrypted by the app). service_role only: RLS on, zero policies for anon/authenticated.';

alter table public.connections enable row level security;
alter table public.connection_secrets enable row level security;

revoke all on table public.connections from anon, authenticated;
grant select, insert, update, delete on table public.connections to authenticated;
grant all on table public.connections to service_role;

revoke all on table public.connection_secrets from anon, authenticated;
grant all on table public.connection_secrets to service_role;
