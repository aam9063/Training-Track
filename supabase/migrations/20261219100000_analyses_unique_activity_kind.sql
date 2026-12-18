-- T12: activity analyses are upserted through PostgREST (on_conflict=activity_id,kind).
-- ON CONFLICT cannot infer the partial unique index analyses_activity_kind_uidx (PostgREST sends no
-- index predicate), so it is replaced by a plain unique constraint. Semantics are unchanged: NULL
-- activity_id values stay distinct, so 'load'/'weekly' rows without an activity never conflict.

drop index public.analyses_activity_kind_uidx;

alter table public.analyses
  add constraint analyses_activity_kind_key unique (activity_id, kind);
