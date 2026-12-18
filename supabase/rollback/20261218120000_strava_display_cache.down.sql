-- Reverses 20261218120000_strava_display_cache.
-- pg_cron is dropped only when no other job is left, so a later migration's jobs are never lost.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'strava-cache-purge';
    if not exists (select 1 from cron.job) then
      drop extension pg_cron;
    end if;
  end if;
end;
$$;

drop function if exists public.purge_expired_strava_cache(uuid);
drop index if exists public.activities_strava_fetched_idx;
alter table public.activity_streams drop column if exists fetched_at;
alter table public.activities drop constraint if exists activities_strava_fetched_at_required;
alter table public.activities drop column if exists fetched_at;
