-- Reverses 20261218111000_triggers.
drop trigger if exists analyses_assert_ai_eligible on public.analyses;
drop function if exists public.assert_analysis_ai_eligible();

drop trigger if exists chat_messages_touch_thread on public.chat_messages;
drop function if exists public.touch_chat_thread();

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

drop trigger if exists ai_usage_set_updated_at on public.ai_usage;
drop trigger if exists analyses_set_updated_at on public.analyses;
drop trigger if exists chat_messages_set_updated_at on public.chat_messages;
drop trigger if exists chat_threads_set_updated_at on public.chat_threads;
drop trigger if exists planned_sessions_set_updated_at on public.planned_sessions;
drop trigger if exists plans_set_updated_at on public.plans;
drop trigger if exists kb_chunks_set_updated_at on public.kb_chunks;
drop trigger if exists kb_sessions_set_updated_at on public.kb_sessions;
drop trigger if exists activity_streams_set_updated_at on public.activity_streams;
drop trigger if exists activities_set_updated_at on public.activities;
drop trigger if exists connection_secrets_set_updated_at on public.connection_secrets;
drop trigger if exists connections_set_updated_at on public.connections;
drop trigger if exists athletes_set_updated_at on public.athletes;
drop function if exists public.set_updated_at();
