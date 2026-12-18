-- pgTAP. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

select tables_are('public', array['activities', 'activity_streams', 'ai_usage', 'analyses', 'athletes', 'chat_messages', 'chat_threads', 'connection_secrets', 'connections', 'kb_chunks', 'kb_sessions', 'planned_sessions', 'plans', 'wellness'], 'public holds exactly the athlete-only baseline tables plus wellness (T5)');

select is_empty($$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity $$, 'RLS is enabled on every public table');

select is((select count(*) from pg_policies where schemaname = 'public' and tablename = 'connection_secrets'), 0::bigint, 'connection_secrets has zero policies');

select is_empty($$ select table_name, privilege_type from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public' $$, 'anon has no privilege on any public table or view');

select is_empty($$ select table_name, privilege_type from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema = 'public' and table_name = 'connection_secrets' $$, 'authenticated has no privilege on connection_secrets');

select is_empty($$ select table_name, privilege_type from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema = 'public'
    and table_name in ('kb_sessions', 'kb_chunks', 'ai_usage', 'activities_for_ai', 'activity_streams_for_ai')
    and privilege_type <> 'SELECT' $$, 'authenticated can only SELECT kb_*, ai_usage and the *_for_ai views');

select ok(not has_function_privilege('anon', 'public.handle_new_user()', 'execute') and not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'), 'public.handle_new_user() is not executable by anon/authenticated');

select ok(not has_function_privilege('anon', 'public.set_updated_at()', 'execute') and not has_function_privilege('authenticated', 'public.set_updated_at()', 'execute'), 'public.set_updated_at() is not executable by anon/authenticated');

select ok(not has_function_privilege('anon', 'public.touch_chat_thread()', 'execute') and not has_function_privilege('authenticated', 'public.touch_chat_thread()', 'execute'), 'public.touch_chat_thread() is not executable by anon/authenticated');

select ok(not has_function_privilege('anon', 'public.assert_analysis_ai_eligible()', 'execute') and not has_function_privilege('authenticated', 'public.assert_analysis_ai_eligible()', 'execute'), 'public.assert_analysis_ai_eligible() is not executable by anon/authenticated');

select is((select attgenerated::text from pg_attribute where attrelid = 'public.activities'::regclass and attname = 'ai_eligible'), 's', 'activities.ai_eligible is a stored generated column');

select ok((select coalesce('security_invoker=true' = any(reloptions), false) from pg_class where oid = 'public.activities_for_ai'::regclass), 'activities_for_ai is security_invoker');

select ok((select coalesce('security_invoker=true' = any(reloptions), false) from pg_class where oid = 'public.activity_streams_for_ai'::regclass), 'activity_streams_for_ai is security_invoker');

select col_type_is('public', 'kb_chunks', 'embedding', 'extensions', 'halfvec(4096)', 'kb_chunks.embedding is halfvec(4096)');

select has_index('public', 'kb_chunks', 'kb_chunks_embedding_bq_hnsw_idx', 'kb_chunks has the binary-quantized HNSW index');

select has_trigger('auth', 'users', 'on_auth_user_created', 'auth.users has the new-user trigger');

select is((select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and t.tgname = c.relname || '_set_updated_at'), 14::bigint, 'every public table has the updated_at trigger');

select * from finish();
rollback;
