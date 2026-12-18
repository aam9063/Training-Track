-- pgTAP. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(91);

-- ===== fixtures (as owner) =====
-- Two athletes. The auth trigger creates their public.athletes rows.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{"first_name":"Ana"}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'bea@example.test', '', '{"first_name":"Bea"}', '{}', now(), now());

insert into public.kb_sessions (id, slug, sport, purpose, name_es, name_en, is_seed)
values ('e0000000-0000-4000-8000-000000000001', 'run-easy-45', 'running', 'aerobic base', 'Rodaje suave', 'Easy run', true);
insert into public.kb_chunks (session_id, lang, content, tokens, embedding)
values ('e0000000-0000-4000-8000-000000000001', 'es', 'Rodaje suave en zona 2', 6, array_fill(0.01::real, array[4096])::extensions.halfvec(4096));

insert into public.connections (id, athlete_id, provider, external_user_id) values ('c0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'intervals_icu', 'ext-Ana');
insert into public.connection_secrets (connection_id, athlete_id, access_token) values ('c0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'token-Ana');
insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, name, started_at) values ('a0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'intervals_icu', 'i-1', 'intervals_icu', 'running', 'Run Ana', now());
insert into public.activity_streams (activity_id, athlete_id, time_s) values ('a0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{0,1,2}');
insert into public.plans (id, athlete_id, title, sport, start_date, end_date) values ('b0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Plan Ana', 'running', current_date, current_date + 28);
insert into public.planned_sessions (plan_id, athlete_id, scheduled_date, sport, title, library_session_id, source) values ('b0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, 'running', 'Session Ana', 'e0000000-0000-4000-8000-000000000001', 'library');
insert into public.chat_threads (id, athlete_id, title) values ('d0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Thread Ana');
insert into public.chat_messages (thread_id, athlete_id, role, content) values ('d0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'user', 'hola Ana');
insert into public.analyses (athlete_id, activity_id, kind, narrative) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0aa0000-0000-4000-8000-000000000001', 'activity', 'ok Ana');
insert into public.ai_usage (athlete_id, feature, count) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'chat', 1);
insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, name, started_at, polyline, fetched_at)
values ('a5aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', 's-1', 'strava_display', 'running', 'Strava run Ana', now(), 'abc', now());
insert into public.activity_streams (activity_id, athlete_id, time_s) values ('a5aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{0,1}');

insert into public.connections (id, athlete_id, provider, external_user_id) values ('c0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'intervals_icu', 'ext-Bea');
insert into public.connection_secrets (connection_id, athlete_id, access_token) values ('c0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'token-Bea');
insert into public.activities (id, athlete_id, provider, provider_activity_id, source, sport, name, started_at) values ('a0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'intervals_icu', 'i-1', 'intervals_icu', 'running', 'Run Bea', now());
insert into public.activity_streams (activity_id, athlete_id, time_s) values ('a0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{0,1,2}');
insert into public.plans (id, athlete_id, title, sport, start_date, end_date) values ('b0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Plan Bea', 'running', current_date, current_date + 28);
insert into public.planned_sessions (plan_id, athlete_id, scheduled_date, sport, title, library_session_id, source) values ('b0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', current_date, 'running', 'Session Bea', 'e0000000-0000-4000-8000-000000000001', 'library');
insert into public.chat_threads (id, athlete_id, title) values ('d0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Thread Bea');
insert into public.chat_messages (thread_id, athlete_id, role, content) values ('d0bb0000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'user', 'hola Bea');
insert into public.analyses (athlete_id, activity_id, kind, narrative) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'a0bb0000-0000-4000-8000-000000000001', 'activity', 'ok Bea');
insert into public.ai_usage (athlete_id, feature, count) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'chat', 1);

-- ===== as athlete A =====
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*) from public.athletes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own athletes');

select is((select count(*) from public.athletes where id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' athletes');

select is((select count(*) from public.connections where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own connections');

select is((select count(*) from public.connections where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' connections');

select is((select count(*) from public.activities where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2::bigint, 'A sees own activities');

select is((select count(*) from public.activities where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' activities');

select is((select count(*) from public.activity_streams where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2::bigint, 'A sees own activity_streams');

select is((select count(*) from public.activity_streams where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' activity_streams');

select is((select count(*) from public.plans where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own plans');

select is((select count(*) from public.plans where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' plans');

select is((select count(*) from public.planned_sessions where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own planned_sessions');

select is((select count(*) from public.planned_sessions where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' planned_sessions');

select is((select count(*) from public.chat_threads where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own chat_threads');

select is((select count(*) from public.chat_threads where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' chat_threads');

select is((select count(*) from public.chat_messages where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own chat_messages');

select is((select count(*) from public.chat_messages where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' chat_messages');

select is((select count(*) from public.analyses where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own analyses');

select is((select count(*) from public.analyses where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' analyses');

select is((select count(*) from public.ai_usage where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1::bigint, 'A sees own ai_usage');

select is((select count(*) from public.ai_usage where athlete_id <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0::bigint, 'A cannot see other athletes'' ai_usage');

select is_empty($$ update public.athletes set first_name = 'hacked' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in athletes');

select is_empty($$ delete from public.athletes where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in athletes');

select is_empty($$ update public.connections set status = 'error' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in connections');

select is_empty($$ delete from public.connections where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in connections');

select is_empty($$ update public.activities set name = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in activities');

select is_empty($$ delete from public.activities where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in activities');

select is_empty($$ update public.activity_streams set time_s = '{9}' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in activity_streams');

select is_empty($$ delete from public.activity_streams where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in activity_streams');

select is_empty($$ update public.plans set title = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in plans');

select is_empty($$ delete from public.plans where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in plans');

select is_empty($$ update public.planned_sessions set title = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in planned_sessions');

select is_empty($$ delete from public.planned_sessions where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in planned_sessions');

select is_empty($$ update public.chat_threads set title = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in chat_threads');

select is_empty($$ delete from public.chat_threads where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in chat_threads');

select is_empty($$ update public.chat_messages set content = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in chat_messages');

select is_empty($$ delete from public.chat_messages where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in chat_messages');

select is_empty($$ update public.analyses set narrative = 'hacked' where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A updates 0 rows of B in analyses');

select is_empty($$ delete from public.analyses where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1 $$, 'A deletes 0 rows of B in analyses');

select throws_ok($$ insert into public.plans (athlete_id, title, sport, start_date, end_date) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'x', 'running', current_date, current_date) $$, '42501', null, 'A cannot insert a row owned by B');

select throws_ok($$ update public.plans set athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '42501', null, 'A cannot hand a row over to B');

select throws_ok($$ insert into public.chat_messages (thread_id, athlete_id, role, content) values ('d0bb0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'user', 'x') $$, '23503', null, 'A cannot attach a message to B''s thread (composite FK)');

select throws_ok($$ insert into public.planned_sessions (athlete_id, scheduled_date, sport, title, completed_activity_id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, 'running', 'x', 'a0bb0000-0000-4000-8000-000000000001') $$, '23503', null, 'A cannot link B''s activity as completed (composite FK)');

select throws_ok($$ insert into public.planned_sessions (athlete_id, plan_id, scheduled_date, sport, title) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'b0bb0000-0000-4000-8000-000000000001', current_date, 'running', 'x') $$, '23503', null, 'A cannot add a session to B''s plan (composite FK)');

select results_eq($$ with u as (update public.plans set title = 'Plan Ana v2' where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' returning 1) select count(*)::int from u $$, $$ values (1) $$, 'A can update own plan');

select results_eq($$ with d as (delete from public.chat_messages where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' returning 1) select count(*)::int from d $$, $$ values (1) $$, 'A can delete own chat message');

select results_eq($$ with i as (insert into public.chat_threads (athlete_id, title) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Nuevo') returning 1) select count(*)::int from i $$, $$ values (1) $$, 'A can insert own chat thread');

select throws_ok($$ insert into public.ai_usage (athlete_id, feature, count) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'plan', 1) $$, '42501', null, 'A cannot insert ai_usage');

select throws_ok($$ update public.ai_usage set count = 0 where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '42501', null, 'A cannot update own ai_usage');

select throws_ok($$ delete from public.ai_usage where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, '42501', null, 'A cannot delete own ai_usage');

select throws_ok($$ select * from public.connection_secrets $$, '42501', null, 'connection_secrets is unreadable for authenticated');

select throws_ok($$ insert into public.connection_secrets (connection_id, athlete_id, access_token) values ('c0aa0000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'x') $$, '42501', null, 'connection_secrets is not writable for authenticated');

select is((select count(*) from public.kb_sessions), 1::bigint, 'kb_sessions is readable by an authenticated athlete');

select is((select count(*) from public.kb_chunks), 1::bigint, 'kb_chunks is readable by an authenticated athlete');

select throws_ok($$ insert into public.kb_sessions (slug, sport, purpose, name_es) values ('x', 'running', 'x', 'x') $$, '42501', null, 'kb_sessions is not insertable by authenticated');

select throws_ok($$ update public.kb_sessions set purpose = 'hacked' $$, '42501', null, 'kb_sessions is not updatable by authenticated');

select throws_ok($$ delete from public.kb_sessions $$, '42501', null, 'kb_sessions is not deletable by authenticated');

select throws_ok($$ insert into public.kb_chunks (session_id, lang, content) values ('e0000000-0000-4000-8000-000000000001', 'es', 'x') $$, '42501', null, 'kb_chunks is not insertable by authenticated');

select is((select count(*) from public.activities_for_ai), 1::bigint, 'activities_for_ai shows only A''s intervals.icu activity (no Strava, no B)');

select is((select count(*) from public.activities_for_ai where source <> 'intervals_icu'), 0::bigint, 'activities_for_ai never exposes Strava rows');

select is((select count(*) from public.activity_streams_for_ai), 1::bigint, 'activity_streams_for_ai shows only A''s eligible stream');

-- ===== as anon =====
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

select throws_ok($$ select * from public.activities $$, '42501', null, 'anon cannot read activities');

select throws_ok($$ select * from public.activity_streams $$, '42501', null, 'anon cannot read activity_streams');

select throws_ok($$ select * from public.ai_usage $$, '42501', null, 'anon cannot read ai_usage');

select throws_ok($$ select * from public.analyses $$, '42501', null, 'anon cannot read analyses');

select throws_ok($$ select * from public.athletes $$, '42501', null, 'anon cannot read athletes');

select throws_ok($$ select * from public.chat_messages $$, '42501', null, 'anon cannot read chat_messages');

select throws_ok($$ select * from public.chat_threads $$, '42501', null, 'anon cannot read chat_threads');

select throws_ok($$ select * from public.connection_secrets $$, '42501', null, 'anon cannot read connection_secrets');

select throws_ok($$ select * from public.connections $$, '42501', null, 'anon cannot read connections');

select throws_ok($$ select * from public.kb_chunks $$, '42501', null, 'anon cannot read kb_chunks');

select throws_ok($$ select * from public.kb_sessions $$, '42501', null, 'anon cannot read kb_sessions');

select throws_ok($$ select * from public.planned_sessions $$, '42501', null, 'anon cannot read planned_sessions');

select throws_ok($$ select * from public.plans $$, '42501', null, 'anon cannot read plans');

select throws_ok($$ select * from public.activities_for_ai $$, '42501', null, 'anon cannot read activities_for_ai');

select throws_ok($$ select * from public.activity_streams_for_ai $$, '42501', null, 'anon cannot read activity_streams_for_ai');

select throws_ok($$ insert into public.plans (athlete_id, title, sport, start_date, end_date) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'x', 'running', current_date, current_date) $$, '42501', null, 'anon cannot insert');

-- ===== as service_role =====
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select is((select count(*) from public.connection_secrets), 2::bigint, 'service_role reads connection_secrets');

-- ===== back to owner: B's data is intact =====
reset role;
select set_config('request.jwt.claims', '', true);

select is((select count(*) from public.athletes where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and first_name is distinct from 'hacked'), 1::bigint, 'B''s athletes row is unchanged and not deleted');

select is((select count(*) from public.connections where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and status = 'active'), 1::bigint, 'B''s connections row is unchanged and not deleted');

select is((select count(*) from public.activities where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and name is distinct from 'hacked'), 1::bigint, 'B''s activities row is unchanged and not deleted');

select is((select count(*) from public.activity_streams where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and time_s = '{0,1,2}'), 1::bigint, 'B''s activity_streams row is unchanged and not deleted');

select is((select count(*) from public.plans where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and title <> 'hacked'), 1::bigint, 'B''s plans row is unchanged and not deleted');

select is((select count(*) from public.planned_sessions where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and title <> 'hacked'), 1::bigint, 'B''s planned_sessions row is unchanged and not deleted');

select is((select count(*) from public.chat_threads where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and title is distinct from 'hacked'), 1::bigint, 'B''s chat_threads row is unchanged and not deleted');

select is((select count(*) from public.chat_messages where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and content <> 'hacked'), 1::bigint, 'B''s chat_messages row is unchanged and not deleted');

select is((select count(*) from public.analyses where athlete_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and narrative is distinct from 'hacked'), 1::bigint, 'B''s analyses row is unchanged and not deleted');

select is((select count(*) from public.ai_usage where athlete_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and count = 1), 1::bigint, 'A''s ai_usage is unchanged');

select is((select count(*) from public.kb_sessions where purpose <> 'hacked'), 1::bigint, 'kb_sessions unchanged');

select ok((select last_message_at is not null from public.chat_threads where id = 'd0bb0000-0000-4000-8000-000000000001'), 'new message bumps chat_threads.last_message_at');

select throws_ok($$ insert into public.analyses (athlete_id, activity_id, kind, narrative) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a5aa0000-0000-4000-8000-000000000001', 'activity', 'x') $$, '23514', null, 'analyses reject Strava (display-only) activities, even for service code');

select throws_ok($$ insert into public.activities (athlete_id, provider, provider_activity_id, source, sport, started_at) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'strava', 's-2', 'intervals_icu', 'running', now()) $$, '23514', null, 'a Strava activity cannot be labelled as intervals_icu');

select * from finish();
rollback;
