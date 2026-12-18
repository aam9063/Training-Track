-- T4 baseline 11/12: trigger functions and triggers.
--   * set_updated_at          : shared updated_at maintenance on every table.
--   * handle_new_user         : creates exactly one public.athletes row per auth.users insert.
--   * touch_chat_thread       : bumps chat_threads.last_message_at on new messages.
--   * assert_analysis_ai_eligible: blocks analyses for Strava (display-only) activities.
-- All functions pin search_path to '' and fully qualify every object.

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger athletes_set_updated_at before update on public.athletes
  for each row execute function public.set_updated_at();
create trigger connections_set_updated_at before update on public.connections
  for each row execute function public.set_updated_at();
create trigger connection_secrets_set_updated_at before update on public.connection_secrets
  for each row execute function public.set_updated_at();
create trigger activities_set_updated_at before update on public.activities
  for each row execute function public.set_updated_at();
create trigger activity_streams_set_updated_at before update on public.activity_streams
  for each row execute function public.set_updated_at();
create trigger kb_sessions_set_updated_at before update on public.kb_sessions
  for each row execute function public.set_updated_at();
create trigger kb_chunks_set_updated_at before update on public.kb_chunks
  for each row execute function public.set_updated_at();
create trigger plans_set_updated_at before update on public.plans
  for each row execute function public.set_updated_at();
create trigger planned_sessions_set_updated_at before update on public.planned_sessions
  for each row execute function public.set_updated_at();
create trigger chat_threads_set_updated_at before update on public.chat_threads
  for each row execute function public.set_updated_at();
create trigger chat_messages_set_updated_at before update on public.chat_messages
  for each row execute function public.set_updated_at();
create trigger analyses_set_updated_at before update on public.analyses
  for each row execute function public.set_updated_at();
create trigger ai_usage_set_updated_at before update on public.ai_usage
  for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.athletes (id, first_name, last_name, locale)
  values (
    new.id,
    coalesce(meta ->> 'first_name', meta ->> 'given_name'),
    coalesce(meta ->> 'last_name', meta ->> 'family_name'),
    case when coalesce(meta ->> 'locale', '') ilike 'en%' then 'en' else 'es' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.touch_chat_thread()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.chat_threads
     set last_message_at = new.created_at
   where id = new.thread_id
     and athlete_id = new.athlete_id
     and (last_message_at is null or last_message_at < new.created_at);
  return null;
end;
$$;

create trigger chat_messages_touch_thread
  after insert on public.chat_messages
  for each row execute function public.touch_chat_thread();

create function public.assert_analysis_ai_eligible()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.activity_id is not null and not exists (
    select 1 from public.activities a
     where a.id = new.activity_id and a.athlete_id = new.athlete_id and a.ai_eligible
  ) then
    raise exception 'analyses: activity % is not AI-eligible (Strava data never reaches the AI layer)', new.activity_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger analyses_assert_ai_eligible
  before insert or update of activity_id, athlete_id on public.analyses
  for each row execute function public.assert_analysis_ai_eligible();

-- Trigger functions are not part of the API.
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.touch_chat_thread() from public, anon, authenticated;
revoke all on function public.assert_analysis_ai_eligible() from public, anon, authenticated;
