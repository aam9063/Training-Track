-- T6: Strava as an optional display-only import (D1).
--
-- Strava API Policy (effective 2026-06-01):
--   * 6.2 cache at most seven (7) days  -> activities.fetched_at / activity_streams.fetched_at record when
--     the data was last fetched from Strava; public.purge_expired_strava_cache() deletes Strava rows older
--     than 7 days and runs every hour through pg_cron (job "strava-cache-purge"). The edge functions also
--     call it for the athlete on every sync/webhook, and the app only reads Strava rows fetched < 7 days ago.
--   * 7.4 delete on revocation           -> done by the edge functions (_shared/strava/revoke.ts).
--   * 5.3/5.10 no AI use                 -> unchanged: Strava rows have source 'strava_display', so
--     ai_eligible is false and they never appear in activities_for_ai / activity_streams_for_ai.
-- intervals.icu rows leave fetched_at null; the retention rule only applies to provider = 'strava'.

alter table public.activities add column fetched_at timestamptz;
alter table public.activities add constraint activities_strava_fetched_at_required
  check (provider <> 'strava' or fetched_at is not null);
alter table public.activity_streams add column fetched_at timestamptz;

comment on column public.activities.fetched_at is
  'When the row was last fetched from the provider. Required for Strava rows (7-day cache, Strava API Policy 6.2).';
comment on column public.activity_streams.fetched_at is
  'When the streams were last fetched from the provider. Strava streams older than 7 days are purged.';

create index activities_strava_fetched_idx on public.activities (fetched_at) where provider = 'strava';

create function public.purge_expired_strava_cache(p_athlete_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  cutoff timestamptz := now() - interval '7 days';
  streams_deleted integer;
  activities_deleted integer;
begin
  delete from public.activity_streams s
   using public.activities a
   where a.id = s.activity_id
     and a.athlete_id = s.athlete_id
     and a.provider = 'strava'
     and (s.fetched_at is null or s.fetched_at < cutoff or a.fetched_at < cutoff)
     and (p_athlete_id is null or a.athlete_id = p_athlete_id);
  get diagnostics streams_deleted = row_count;

  delete from public.activities a
   where a.provider = 'strava'
     and a.fetched_at < cutoff
     and (p_athlete_id is null or a.athlete_id = p_athlete_id);
  get diagnostics activities_deleted = row_count;

  return jsonb_build_object('activities', activities_deleted, 'streams', streams_deleted);
end;
$$;

comment on function public.purge_expired_strava_cache(uuid) is
  'Deletes Strava (display-only) activities and streams fetched more than 7 days ago (Strava API Policy 6.2). service_role only.';

revoke all on function public.purge_expired_strava_cache(uuid) from public, anon, authenticated;
grant execute on function public.purge_expired_strava_cache(uuid) to service_role;

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('strava-cache-purge', '17 * * * *', 'select public.purge_expired_strava_cache()');
