-- pgTAP. Run with: npx supabase test db
-- T18: athletes.threshold_hr / goal_name / goal_date / goal_time_s and activities.rpe, their range
-- checks, and that only the owner can write them through RLS.
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

-- ===== schema =====
select has_column('public', 'athletes', 'threshold_hr', 'athletes has threshold_hr');
select col_type_is('public', 'athletes', 'threshold_hr', 'smallint', 'athletes.threshold_hr is smallint');
select col_is_null('public', 'athletes', 'threshold_hr', 'athletes.threshold_hr is nullable');
select has_column('public', 'athletes', 'goal_name', 'athletes has goal_name');
select col_type_is('public', 'athletes', 'goal_name', 'text', 'athletes.goal_name is text');
select has_column('public', 'athletes', 'goal_date', 'athletes has goal_date');
select col_type_is('public', 'athletes', 'goal_date', 'date', 'athletes.goal_date is date');
select has_column('public', 'athletes', 'goal_time_s', 'athletes has goal_time_s');
select col_type_is('public', 'athletes', 'goal_time_s', 'integer', 'athletes.goal_time_s is integer');
select has_column('public', 'activities', 'rpe', 'activities has rpe');
select col_type_is('public', 'activities', 'rpe', 'smallint', 'activities.rpe is smallint');
select col_is_null('public', 'activities', 'rpe', 'activities.rpe is nullable');

-- ===== fixtures (as owner) =====
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{"first_name":"Ana"}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'bea@example.test', '', '{"first_name":"Bea"}', '{}', now(), now());

insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, started_at)
values
  ('a0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'intervals_icu', 'i1', 'intervals_icu', 'running', now()),
  ('b0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'intervals_icu', 'i2', 'intervals_icu', 'running', now());

-- ===== range checks =====
select throws_ok($$ update public.athletes set threshold_hr = 99 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '23514', null, 'threshold_hr below 100 is rejected');
select throws_ok($$ update public.athletes set threshold_hr = 221 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '23514', null, 'threshold_hr above 220 is rejected');
select throws_ok($$ update public.athletes set goal_time_s = 0 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '23514', null, 'goal_time_s of 0 is rejected');
select throws_ok($$ update public.athletes set goal_time_s = 86400 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '23514', null, 'goal_time_s of a full day is rejected');
select throws_ok($$ update public.athletes set goal_name = '' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '23514', null, 'an empty goal_name is rejected (use null)');
select throws_ok($$ update public.activities set rpe = 0 where id = 'a0aa0000-0000-4000-8000-000000000001' $$, '23514', null, 'rpe 0 is rejected');
select throws_ok($$ update public.activities set rpe = 11 where id = 'a0aa0000-0000-4000-8000-000000000001' $$, '23514', null, 'rpe 11 is rejected');

-- ===== as athlete A =====
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;

select results_eq(
  $$ with u as (update public.athletes set threshold_hr = 171, goal_name = 'Media de Madrid', goal_date = '2027-03-21', goal_time_s = 5699
     where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' returning threshold_hr::int, goal_name, goal_date, goal_time_s) select * from u $$,
  $$ values (171, 'Media de Madrid', '2027-03-21'::date, 5699) $$,
  'A saves own threshold HR and goal'
);
select results_eq(
  $$ with u as (update public.activities set rpe = 7 where id = 'a0aa0000-0000-4000-8000-000000000001' and athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' returning rpe::int) select * from u $$,
  $$ values (7) $$,
  'A saves the RPE of own activity'
);
select lives_ok($$ update public.activities set rpe = null where id = 'a0aa0000-0000-4000-8000-000000000001' $$, 'A can clear own RPE');
select is_empty($$ update public.activities set rpe = 5 where id = 'b0bb0000-0000-4000-8000-000000000001' returning 1 $$, 'A updates 0 activities of B');
select is_empty($$ update public.athletes set goal_name = 'hacked' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 athlete rows of B');

-- ===== B is untouched =====
select set_config('request.jwt.claims', '', true);
reset role;
select results_eq(
  $$ select a.rpe::int, b.goal_name from public.activities a join public.athletes b on b.id = a.athlete_id where a.id = 'b0bb0000-0000-4000-8000-000000000001' $$,
  $$ values (null::int, null::text) $$,
  'B keeps no RPE and no goal'
);

select * from finish();
rollback;
