-- Reverses 20261219100000_analyses_unique_activity_kind.
alter table public.analyses drop constraint if exists analyses_activity_kind_key;

create unique index if not exists analyses_activity_kind_uidx on public.analyses (activity_id, kind)
  where activity_id is not null;
