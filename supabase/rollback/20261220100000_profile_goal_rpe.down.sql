-- Reverses 20261220100000_profile_goal_rpe. Dropping a column drops its check constraint.
alter table public.activities drop column if exists rpe;

alter table public.athletes
  drop column if exists goal_time_s,
  drop column if exists goal_date,
  drop column if exists goal_name,
  drop column if exists threshold_hr;
