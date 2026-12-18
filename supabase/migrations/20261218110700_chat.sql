-- T4 baseline 8/12: chat threads and messages.

create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  title text,
  last_message_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, athlete_id)
);

create index chat_threads_athlete_recent_idx on public.chat_threads (athlete_id, last_message_at desc nulls last);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null,
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null default '',
  tool_calls jsonb,
  tool_results jsonb,
  tokens_in integer check (tokens_in >= 0),
  tokens_out integer check (tokens_out >= 0),
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Composite FK: a message can only be attached to a thread of the same athlete.
  foreign key (thread_id, athlete_id)
    references public.chat_threads (id, athlete_id) on delete cascade
);

create index chat_messages_thread_created_idx on public.chat_messages (thread_id, created_at);
create index chat_messages_athlete_idx on public.chat_messages (athlete_id);

alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;

revoke all on table public.chat_threads, public.chat_messages from anon, authenticated;
grant select, insert, update, delete on table public.chat_threads, public.chat_messages to authenticated;
grant all on table public.chat_threads, public.chat_messages to service_role;
