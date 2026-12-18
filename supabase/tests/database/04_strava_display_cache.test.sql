-- pgTAP. Run with: npx supabase test db
-- T6 (Strava display-only): fetched_at columns, 7-day purge function, hourly pg_cron job, Strava rows
-- never AI-eligible, streams deleted with their activity.
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

-- ===== schema =====
select has_column('public', 'activities', 'fetched_at', 'activities has fetched_at');
select col_type_is('public', 'activities', 'fetched_at', 'timestamp with time zone', 'activities.fetched_at is timestamptz');
select col_is_null('public', 'activities', 'fetched_at', 'activities.fetched_at is nullable (intervals rows leave it empty)');
select has_column('public', 'activity_streams', 'fetched_at', 'activity_streams has fetched_at');
select col_type_is('public', 'activity_streams', 'fetched_at', 'timestamp with time zone', 'activity_streams.fetched_at is timestamptz');
select has_index('public', 'activities', 'activities_strava_fetched_idx', 'partial index on Strava fetched_at exists');
select has_function('public', 'purge_expired_strava_cache', array['uuid'], 'purge_expired_strava_cache(uuid) exists');
select ok(not has_function_privilege('authenticated', 'public.purge_expired_strava_cache(uuid)', 'execute'), 'authenticated cannot execute the purge');
select ok(not has_function_privilege('anon', 'public.purge_expired_strava_cache(uuid)', 'execute'), 'anon cannot execute the purge');
select ok(has_function_privilege('service_role', 'public.purge_expired_strava_cache(uuid)', 'execute'), 'service_role can execute the purge');
select is((select schedule from cron.job where jobname = 'strava-cache-purge'), '17 * * * *', 'pg_cron runs the Strava purge every hour');
select is((select command from cron.job where jobname = 'strava-cache-purge'), 'select public.purge_expired_strava_cache()', 'the cron job calls the purge for every athlete');

-- ===== fixtures (as owner) =====
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{"first_name":"Ana"}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'bea@example.test', '', '{"first_name":"Bea"}', '{}', now(), now());

select throws_ok($$ insert into public.activities (athlete_id, provider, provider_activity_id, source, sport, started_at)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', '900', 'strava_display', 'running', now()) $$,
  '23514', null, 'a Strava row without fetched_at is rejected');
select lives_ok($$ insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, started_at)
  values ('10000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'intervals_icu', 'i1', 'intervals_icu', 'running', now() - interval '30 days') $$,
  'an intervals.icu row needs no fetched_at');

insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, started_at, fetched_at)
values
  ('10000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', '101', 'strava_display', 'running', now() - interval '2 days', now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', '102', 'strava_display', 'cycling', now() - interval '9 days', now() - interval '8 days'),
  ('10000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', '103', 'strava_display', 'running', now() - interval '3 days', now() - interval '6 days'),
  ('20000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'strava', '201', 'strava_display', 'running', now() - interval '20 days', now() - interval '10 days');

insert into public.activity_streams (activity_id, athlete_id, time_s, fetched_at)
values
  ('10000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{0,1}', now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{0,1}', now() - interval '8 days'),
  ('10000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{0,1}', now() - interval '8 days'),
  ('10000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{0,1}', null),
  ('20000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{0,1}', now() - interval '10 days');

-- ===== no Strava row reaches the AI views =====
select is((select count(*) from public.activities where provider = 'strava' and ai_eligible), 0::bigint, 'no Strava row is ai_eligible');
select is((select count(*) from public.activities_for_ai where provider = 'strava'), 0::bigint, 'activities_for_ai holds no Strava row');
select is((select count(*) from public.activity_streams_for_ai where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'activity_streams_for_ai only holds the intervals.icu stream');

-- ===== purge scoped to athlete A =====
select is(public.purge_expired_strava_cache('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), '{"activities": 1, "streams": 2}'::jsonb,
  'purge for A deletes the 8-day-old activity and the two streams older than 7 days');
select is((select array_agg(provider_activity_id order by provider_activity_id) from public.activities where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  array['101', '103', 'i1'], 'A keeps the fresh Strava rows and the intervals.icu row');
select is((select count(*) from public.activity_streams where activity_id = '10000000-0000-4000-8000-000000000003'), 0::bigint,
  'a stale stream is purged even when its activity was refreshed');
select is((select count(*) from public.activity_streams where activity_id = '10000000-0000-4000-8000-000000000004'), 1::bigint,
  'intervals.icu streams are never purged');
select is((select count(*) from public.activities where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1::bigint,
  'a purge scoped to A leaves B untouched');

-- ===== unscoped purge (cron) =====
select is(public.purge_expired_strava_cache(), '{"activities": 1, "streams": 1}'::jsonb, 'the unscoped purge removes B''s expired row and stream');
select is((select count(*) from public.activities where provider = 'strava' and fetched_at < now() - interval '7 days'), 0::bigint,
  'no Strava activity older than 7 days remains');

-- ===== revocation: deleting the athlete''s Strava activities removes their streams =====
delete from public.activities where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and provider = 'strava';
select is((select count(*) from public.activity_streams where activity_id = '10000000-0000-4000-8000-000000000001'), 0::bigint,
  'deleting a Strava activity cascades to its streams');
select is((select count(*) from public.activities where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint,
  'revocation-style delete keeps the intervals.icu activity');

-- ===== RLS unchanged: authenticated cannot run the purge =====
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.purge_expired_strava_cache() $$, '42501', null, 'an athlete cannot call the purge directly');

select * from finish();
rollback;
