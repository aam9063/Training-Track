-- T4 baseline 12/12: RLS policies.
-- RLS is ENABLED on every table in its own migration (at creation time); grants/revokes live there too
-- (anon has no privilege on any table). This file only adds policies. Summary:
--   * athlete-owned tables: select/insert/update/delete for authenticated where owner = auth.uid(),
--     using the (select auth.uid()) initPlan pattern.
--   * ai_usage: select own only (writes are service_role, which bypasses RLS).
--   * kb_sessions / kb_chunks: select for any authenticated user; no write policy.
--   * connection_secrets: NO policies on purpose (service_role only).

-- athletes
create policy athletes_select_own on public.athletes for select to authenticated using ((select auth.uid()) = id);
create policy athletes_insert_own on public.athletes for insert to authenticated with check ((select auth.uid()) = id);
create policy athletes_update_own on public.athletes for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy athletes_delete_own on public.athletes for delete to authenticated using ((select auth.uid()) = id);

-- connections
create policy connections_select_own on public.connections for select to authenticated using ((select auth.uid()) = athlete_id);
create policy connections_insert_own on public.connections for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy connections_update_own on public.connections for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy connections_delete_own on public.connections for delete to authenticated using ((select auth.uid()) = athlete_id);

-- activities
create policy activities_select_own on public.activities for select to authenticated using ((select auth.uid()) = athlete_id);
create policy activities_insert_own on public.activities for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy activities_update_own on public.activities for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy activities_delete_own on public.activities for delete to authenticated using ((select auth.uid()) = athlete_id);

-- activity_streams
create policy activity_streams_select_own on public.activity_streams for select to authenticated using ((select auth.uid()) = athlete_id);
create policy activity_streams_insert_own on public.activity_streams for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy activity_streams_update_own on public.activity_streams for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy activity_streams_delete_own on public.activity_streams for delete to authenticated using ((select auth.uid()) = athlete_id);

-- plans
create policy plans_select_own on public.plans for select to authenticated using ((select auth.uid()) = athlete_id);
create policy plans_insert_own on public.plans for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy plans_update_own on public.plans for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy plans_delete_own on public.plans for delete to authenticated using ((select auth.uid()) = athlete_id);

-- planned_sessions
create policy planned_sessions_select_own on public.planned_sessions for select to authenticated using ((select auth.uid()) = athlete_id);
create policy planned_sessions_insert_own on public.planned_sessions for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy planned_sessions_update_own on public.planned_sessions for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy planned_sessions_delete_own on public.planned_sessions for delete to authenticated using ((select auth.uid()) = athlete_id);

-- chat_threads
create policy chat_threads_select_own on public.chat_threads for select to authenticated using ((select auth.uid()) = athlete_id);
create policy chat_threads_insert_own on public.chat_threads for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy chat_threads_update_own on public.chat_threads for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy chat_threads_delete_own on public.chat_threads for delete to authenticated using ((select auth.uid()) = athlete_id);

-- chat_messages
create policy chat_messages_select_own on public.chat_messages for select to authenticated using ((select auth.uid()) = athlete_id);
create policy chat_messages_insert_own on public.chat_messages for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy chat_messages_update_own on public.chat_messages for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy chat_messages_delete_own on public.chat_messages for delete to authenticated using ((select auth.uid()) = athlete_id);

-- analyses
create policy analyses_select_own on public.analyses for select to authenticated using ((select auth.uid()) = athlete_id);
create policy analyses_insert_own on public.analyses for insert to authenticated with check ((select auth.uid()) = athlete_id);
create policy analyses_update_own on public.analyses for update to authenticated using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);
create policy analyses_delete_own on public.analyses for delete to authenticated using ((select auth.uid()) = athlete_id);

-- ai_usage (read-only for the athlete)
create policy ai_usage_select_own on public.ai_usage for select to authenticated
  using ((select auth.uid()) = athlete_id);

-- workout library (read-only for any signed-in athlete)
create policy kb_sessions_select_authenticated on public.kb_sessions for select to authenticated using (true);
create policy kb_chunks_select_authenticated on public.kb_chunks for select to authenticated using (true);
