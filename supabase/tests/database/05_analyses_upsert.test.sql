-- pgTAP. Run with: npx supabase test db
-- T12: analyses(activity_id, kind) is a plain unique constraint usable by ON CONFLICT (PostgREST
-- upsert), NULL activity_id rows stay distinct, and the AI-eligibility trigger still guards upserts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select hasnt_index('public', 'analyses', 'analyses_activity_kind_uidx', 'the partial unique index is gone');
select col_is_unique('public', 'analyses', array['activity_id', 'kind'], 'analyses(activity_id, kind) is unique');
select is(
  (select contype::text from pg_constraint where conname = 'analyses_activity_kind_key' and conrelid = 'public.analyses'::regclass),
  'u',
  'analyses_activity_kind_key is a unique constraint'
);

-- ===== fixtures (as owner) =====
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{"first_name":"Ana"}', '{}', now(), now());

insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, started_at)
values ('a0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'intervals_icu', 'i1', 'intervals_icu', 'running', now());
insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, started_at, fetched_at)
values ('a5aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', 's1', 'strava_display', 'running', now(), now());

-- ===== upsert on (activity_id, kind) =====
select lives_ok($$ insert into public.analyses (athlete_id, activity_id, kind, metrics, narrative, prompt_version)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0aa0000-0000-4000-8000-000000000001', 'activity', '{"v":1}', 'first', 'p1')
  on conflict (activity_id, kind) do update set metrics = excluded.metrics, narrative = excluded.narrative, prompt_version = excluded.prompt_version $$,
  'first upsert inserts the activity analysis');
select lives_ok($$ insert into public.analyses (athlete_id, activity_id, kind, metrics, narrative, prompt_version)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0aa0000-0000-4000-8000-000000000001', 'activity', '{"v":2}', 'second', 'p2')
  on conflict (activity_id, kind) do update set metrics = excluded.metrics, narrative = excluded.narrative, prompt_version = excluded.prompt_version $$,
  'second upsert on the same activity and kind does not fail');
select results_eq(
  $$ select count(*)::int, max(narrative), max(prompt_version), max(metrics ->> 'v') from public.analyses where activity_id = 'a0aa0000-0000-4000-8000-000000000001' $$,
  $$ values (1, 'second', 'p2', '2') $$,
  'the upsert replaced the single cached row'
);
select throws_ok($$ insert into public.analyses (athlete_id, activity_id, kind, narrative)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0aa0000-0000-4000-8000-000000000001', 'activity', 'dup') $$,
  '23505', null, 'a plain insert of a second (activity, kind) row is rejected');

-- ===== NULL activity_id rows stay distinct =====
select lives_ok($$ insert into public.analyses (athlete_id, kind, period_start, period_end)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'load', '2026-12-01', '2026-12-07'),
         ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'load', '2026-12-08', '2026-12-14') $$,
  'several load analyses without an activity coexist');

-- ===== Strava rows are still rejected on the upsert path =====
select throws_ok($$ insert into public.analyses (athlete_id, activity_id, kind, narrative)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a5aa0000-0000-4000-8000-000000000001', 'activity', 'x')
  on conflict (activity_id, kind) do update set narrative = excluded.narrative $$,
  '23514', null, 'an upsert for a Strava (display-only) activity is rejected by the eligibility trigger');

select * from finish();
rollback;
