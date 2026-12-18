-- T4 baseline 2/12: athletes (1:1 with auth.users).
-- The row is created by the auth.users insert trigger (see 20261218111000_triggers).

create table public.athletes (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text,
  last_name text,
  locale text not null default 'es' check (locale in ('es', 'en')),
  timezone text not null default 'Europe/Madrid',
  units text not null default 'metric' check (units in ('metric', 'imperial')),
  birth_date date,
  sex text check (sex in ('female', 'male', 'other')),
  weight_kg numeric(5, 2) check (weight_kg > 0 and weight_kg < 400),
  height_cm numeric(5, 1) check (height_cm > 0 and height_cm < 300),
  sports text[] not null default '{}'
    check (sports <@ array['running', 'cycling', 'strength', 'triathlon']::text[]),
  primary_sport text check (primary_sport in ('running', 'cycling', 'strength', 'triathlon')),
  hr_max smallint check (hr_max between 100 and 250),
  resting_hr smallint check (resting_hr between 20 and 120),
  ftp_w smallint check (ftp_w between 30 and 2000),
  run_threshold_pace_s_per_km integer check (run_threshold_pace_s_per_km between 120 and 1200),
  onboarding_completed boolean not null default false,
  -- Web Push subscription (endpoint + keys) for the "session of the day" push (T16).
  push_subscription jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.athletes is 'Athlete profile, 1:1 with auth.users. Created by trigger on signup.';

alter table public.athletes enable row level security;

revoke all on table public.athletes from anon, authenticated;
grant select, insert, update, delete on table public.athletes to authenticated;
grant all on table public.athletes to service_role;
