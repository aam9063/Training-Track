-- Reverses 20261218111100_rls_policies.
drop policy if exists kb_chunks_select_authenticated on public.kb_chunks;
drop policy if exists kb_sessions_select_authenticated on public.kb_sessions;
drop policy if exists ai_usage_select_own on public.ai_usage;

drop policy if exists analyses_delete_own on public.analyses;
drop policy if exists analyses_update_own on public.analyses;
drop policy if exists analyses_insert_own on public.analyses;
drop policy if exists analyses_select_own on public.analyses;

drop policy if exists chat_messages_delete_own on public.chat_messages;
drop policy if exists chat_messages_update_own on public.chat_messages;
drop policy if exists chat_messages_insert_own on public.chat_messages;
drop policy if exists chat_messages_select_own on public.chat_messages;

drop policy if exists chat_threads_delete_own on public.chat_threads;
drop policy if exists chat_threads_update_own on public.chat_threads;
drop policy if exists chat_threads_insert_own on public.chat_threads;
drop policy if exists chat_threads_select_own on public.chat_threads;

drop policy if exists planned_sessions_delete_own on public.planned_sessions;
drop policy if exists planned_sessions_update_own on public.planned_sessions;
drop policy if exists planned_sessions_insert_own on public.planned_sessions;
drop policy if exists planned_sessions_select_own on public.planned_sessions;

drop policy if exists plans_delete_own on public.plans;
drop policy if exists plans_update_own on public.plans;
drop policy if exists plans_insert_own on public.plans;
drop policy if exists plans_select_own on public.plans;

drop policy if exists activity_streams_delete_own on public.activity_streams;
drop policy if exists activity_streams_update_own on public.activity_streams;
drop policy if exists activity_streams_insert_own on public.activity_streams;
drop policy if exists activity_streams_select_own on public.activity_streams;

drop policy if exists activities_delete_own on public.activities;
drop policy if exists activities_update_own on public.activities;
drop policy if exists activities_insert_own on public.activities;
drop policy if exists activities_select_own on public.activities;

drop policy if exists connections_delete_own on public.connections;
drop policy if exists connections_update_own on public.connections;
drop policy if exists connections_insert_own on public.connections;
drop policy if exists connections_select_own on public.connections;

drop policy if exists athletes_delete_own on public.athletes;
drop policy if exists athletes_update_own on public.athletes;
drop policy if exists athletes_insert_own on public.athletes;
drop policy if exists athletes_select_own on public.athletes;
