-- pgTAP. Run with: npx supabase test db
-- T9 (workout library RAG): search_kb_chunks filters, keyword + vector paths, shared read, anon blocked.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

-- ===== function shape and grants =====
select has_function('public', 'search_kb_chunks', 'search_kb_chunks exists');
select is((select prosecdef from pg_proc where proname = 'search_kb_chunks'), true, 'search_kb_chunks is security definer');
select ok((select 'search_path=""' = any(proconfig) from pg_proc where proname = 'search_kb_chunks'), 'search_kb_chunks pins search_path');
select is_empty($$ select privilege_type from information_schema.routine_privileges
  where routine_name = 'search_kb_chunks' and grantee = 'anon' $$, 'anon cannot execute search_kb_chunks');

-- ===== fixtures (as owner) =====
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{"first_name":"Ana"}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'bea@example.test', '', '{"first_name":"Bea"}', '{}', now(), now());

insert into public.kb_sessions (id, slug, sport, phase, purpose, name_es, name_en, summary_es, summary_en, duration_min, intensity, equipment, steps, is_seed)
values
  ('e0000000-0000-4000-8000-000000000101', 'easy-run-40', 'running', 'base', 'Aerobic base', 'Rodaje suave 40', 'Easy run 40', 'Rodaje aerobico facil', 'Easy aerobic run', 40, 'easy', '{running-shoes}', '[{"duration_min":40,"target":"Z2"}]'::jsonb, true),
  ('e0000000-0000-4000-8000-000000000102', 'sweet-spot-bike', 'cycling', 'build', 'Threshold endurance', 'Sweet spot 60', 'Sweet spot 60', 'Bloques de umbral sub-maximo', 'Sub-threshold blocks', 60, 'hard', '{bike,trainer}', '[{"duration_min":3,"target":"88-94% FTP"}]'::jsonb, true),
  ('e0000000-0000-4000-8000-000000000103', 'strength-lower', 'strength', 'any', 'Strength base', 'Fuerza tren inferior', 'Lower body strength', 'Fuerza general de piernas', 'General leg strength', 35, 'moderate', '{gym}', '[]'::jsonb, true);

insert into public.kb_chunks (session_id, lang, chunk_index, content, tokens, embedding)
values
  ('e0000000-0000-4000-8000-000000000101', 'es', 0, 'Rodaje suave 40: rodaje aerobico facil en zona 2', 12, array_fill(0.01::real, array[4096])::extensions.halfvec(4096)),
  ('e0000000-0000-4000-8000-000000000101', 'en', 0, 'Easy run 40: easy aerobic run in zone 2', 12, array_fill(0.01::real, array[4096])::extensions.halfvec(4096)),
  ('e0000000-0000-4000-8000-000000000102', 'es', 0, 'Sweet spot 60: bloques de umbral sub-maximo 88-94% FTP', 14, array_fill(0.02::real, array[4096])::extensions.halfvec(4096)),
  ('e0000000-0000-4000-8000-000000000103', 'es', 0, 'Fuerza tren inferior: fuerza general de piernas', 10, null);

-- ===== as athlete Ana =====
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*) from public.search_kb_chunks(null, null, null, null, 'es', 8, 'rodaje')), 1::bigint, 'keyword search matches the Spanish chunk');
select is((select slug from public.search_kb_chunks(null, null, null, null, 'es', 8, 'rodaje')), 'easy-run-40', 'keyword search returns the matching session');
select is((select name from public.search_kb_chunks(null, null, null, null, 'en', 8, 'easy')), 'Easy run 40', 'lang=en picks the English name');
select is((select count(*) from public.search_kb_chunks(null, 'cycling', null, null, 'es', 8, 'umbral')), 1::bigint, 'sport filter keeps cycling');
select is((select count(*) from public.search_kb_chunks(null, 'running', null, null, 'es', 8, 'umbral')), 0::bigint, 'sport filter excludes the cycling session');
select is((select count(*) from public.search_kb_chunks(null, null, 'build', null, 'es', 8, null)), 2::bigint, 'phase filter keeps build + any (browse mode without a query)');
select is((select count(*) from public.search_kb_chunks(null, null, null, 40, 'es', 8, null)), 2::bigint, 'max_duration filter keeps sessions up to 40 min (strength has no embedding and no text match)');
select is((select count(*) from public.search_kb_chunks(array_fill(0.01::real, array[4096])::extensions.halfvec(4096), null, null, null, 'es', 8, null)), 2::bigint, 'vector search returns only embedded chunks of the matching language');
select is((select slug from public.search_kb_chunks(array_fill(0.01::real, array[4096])::extensions.halfvec(4096), null, null, null, 'es', 8, null) limit 1), 'easy-run-40', 'vector search ranks the closest embedding first');

-- ===== as athlete Bea (shared library) =====
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is((select count(*) from public.search_kb_chunks(null, null, null, null, 'es', 8, 'rodaje')), 1::bigint, 'another athlete sees the shared library');

reset role;

-- ===== as anon =====
set local role anon;
select throws_ok($$ select * from public.search_kb_chunks(null, null, null, null, 'es', 8, 'rodaje') $$, '42501', null, 'anon cannot execute search_kb_chunks');
reset role;

select * from finish();
rollback;
