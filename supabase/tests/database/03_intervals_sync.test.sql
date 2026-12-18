-- pgTAP. Run with: npx supabase test db
-- T5 (intervals.icu sync): wellness table + RLS, connections.intervals_athlete_id, planned_sessions.intervals_event_id.
begin;
create extension if not exists pgtap with schema extensions;

select plan(31);

-- ===== schema =====
select has_column('public', 'connections', 'intervals_athlete_id', 'connections has intervals_athlete_id');
select col_type_is('public', 'connections', 'intervals_athlete_id', 'text', 'connections.intervals_athlete_id is text');
select col_is_null('public', 'connections', 'intervals_athlete_id', 'connections.intervals_athlete_id is nullable');
select has_column('public', 'planned_sessions', 'intervals_event_id', 'planned_sessions has intervals_event_id');
select col_type_is('public', 'planned_sessions', 'intervals_event_id', 'text', 'planned_sessions.intervals_event_id is text');
select col_is_null('public', 'planned_sessions', 'intervals_event_id', 'planned_sessions.intervals_event_id is nullable');

select has_table('public', 'wellness', 'wellness table exists');
select columns_are('public', 'wellness', array['id', 'athlete_id', 'date', 'hrv', 'resting_hr', 'sleep_secs', 'sleep_score', 'weight_kg', 'soreness', 'mood', 'notes', 'created_at', 'updated_at'], 'wellness has the expected columns');
select fk_ok('public', 'wellness', 'athlete_id', 'public', 'athletes', 'id', 'wellness.athlete_id references athletes');
select ok((select relrowsecurity from pg_class where oid = 'public.wellness'::regclass), 'RLS is enabled on wellness');
select policies_are('public', 'wellness', array['wellness_select_own', 'wellness_insert_own', 'wellness_update_own', 'wellness_delete_own'], 'wellness has exactly the four owner policies');
select is_empty($$ select privilege_type from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public' and table_name = 'wellness' $$, 'anon has no privilege on wellness');
select has_trigger('public', 'wellness', 'wellness_set_updated_at', 'wellness has the updated_at trigger');

-- ===== fixtures (as owner) =====
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{"first_name":"Ana"}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'bea@example.test', '', '{"first_name":"Bea"}', '{}', now(), now());

insert into public.wellness (athlete_id, date, hrv, resting_hr, sleep_secs, sleep_score, weight_kg, soreness, mood, notes)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-12-17', 72.5, 48, 27000, 84, 69.1, 2, 3, 'Ana ok'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-12-17', 60.0, 52, 25200, 78, 58.4, 1, 3, 'Bea ok');

insert into public.connections (athlete_id, provider, external_user_id, intervals_athlete_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'intervals_icu', '2049151', '2049151');

insert into public.planned_sessions (athlete_id, scheduled_date, sport, title, intervals_event_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, 'running', 'Rodaje', '33375903');

select is((select intervals_athlete_id from public.connections where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), '2049151', 'connections stores the intervals athlete id');
select is((select intervals_event_id from public.planned_sessions where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), '33375903', 'planned_sessions stores the intervals event id');

select throws_ok($$ insert into public.wellness (athlete_id, date) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-12-17') $$, '23505', null, 'one wellness row per athlete and date');
select throws_ok($$ insert into public.wellness (athlete_id, date, resting_hr) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-12-16', 5) $$, '23514', null, 'wellness rejects an impossible resting HR');

-- ===== as athlete A =====
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*) from public.wellness where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own wellness');
select is((select count(*) from public.wellness where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' wellness');
select is_empty($$ update public.wellness set notes = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in wellness');
select is_empty($$ delete from public.wellness where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in wellness');
select throws_ok($$ insert into public.wellness (athlete_id, date) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-12-18') $$, '42501', null, 'A cannot insert wellness owned by B');
select throws_ok($$ update public.wellness set athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '42501', null, 'A cannot hand a wellness row over to B');
select results_eq($$ with i as (insert into public.wellness (athlete_id, date, weight_kg) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-12-18', 69.0) returning 1) select count(*)::int from i $$, $$ values (1) $$, 'A can insert own wellness');
select results_eq($$ with u as (update public.wellness set notes = 'Ana v2' where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and date = '2026-12-17' returning 1) select count(*)::int from u $$, $$ values (1) $$, 'A can update own wellness');
select results_eq($$ with d as (delete from public.wellness where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and date = '2026-12-18' returning 1) select count(*)::int from d $$, $$ values (1) $$, 'A can delete own wellness');
select is((select intervals_event_id from public.planned_sessions), '33375903', 'A reads the intervals event id of own session');

-- ===== as athlete B =====
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);

select is((select notes from public.wellness), 'Bea ok', 'B sees only own wellness, unchanged by A');
select is((select count(*) from public.planned_sessions), 0::bigint, 'B cannot see A''s planned sessions or their event ids');

-- ===== as anon =====
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

select throws_ok($$ select * from public.wellness $$, '42501', null, 'anon cannot read wellness');
select throws_ok($$ insert into public.wellness (athlete_id, date) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-12-19') $$, '42501', null, 'anon cannot insert wellness');

select * from finish();
rollback;
