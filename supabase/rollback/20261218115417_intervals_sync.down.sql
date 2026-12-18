-- Reverses 20261218115417_intervals_sync.
drop table if exists public.wellness;
alter table public.planned_sessions drop column if exists intervals_event_id;
alter table public.connections drop column if exists intervals_athlete_id;
