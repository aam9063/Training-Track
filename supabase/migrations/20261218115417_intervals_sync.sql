-- T5: intervals.icu sync.
--   * public.wellness: daily wellness from intervals.icu (one row per athlete and local date). Writes come
--     from the intervals-* edge functions (service_role); the athlete can read and edit own rows.
--   * connections.intervals_athlete_id: the intervals.icu athlete id returned by the OAuth token exchange,
--     used to map webhooks back to the athlete (also stored in external_user_id, which is unique per provider).
--   * planned_sessions.intervals_event_id: id of the calendar event created on intervals.icu for the session
--     (set on push, cleared when the event is deleted on cancel).

alter table public.connections add column intervals_athlete_id text;
alter table public.planned_sessions add column intervals_event_id text;

create table public.wellness (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  date date not null,
  hrv numeric(7, 1) check (hrv >= 0),
  resting_hr smallint check (resting_hr between 20 and 200),
  sleep_secs integer check (sleep_secs between 0 and 86400),
  sleep_score numeric(4, 1) check (sleep_score between 0 and 100),
  weight_kg numeric(5, 2) check (weight_kg > 0 and weight_kg < 400),
  soreness smallint check (soreness between 0 and 10),
  mood smallint check (mood between 0 and 10),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (athlete_id, date)
);

comment on table public.wellness is
  'Daily wellness from intervals.icu (HRV, resting HR, sleep, weight, soreness, mood). Owner-only RLS.';

alter table public.wellness enable row level security;

revoke all on table public.wellness from anon, authenticated;
grant select, insert, update, delete on table public.wellness to authenticated;
grant all on table public.wellness to service_role;

create policy wellness_select_own on public.wellness for select to authenticated using ((select auth.uid()) = athlete_id);
create policy wellness_insert_own on public.wellness for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy wellness_update_own on public.wellness for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy wellness_delete_own on public.wellness for delete to authenticated using ((select auth.uid()) = athlete_id);

create trigger wellness_set_updated_at before update on public.wellness
  for each row execute function public.set_updated_at();
