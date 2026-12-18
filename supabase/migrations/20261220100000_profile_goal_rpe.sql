-- T18 (rebrand v2): athlete threshold HR and race goal edited from Perfil, and the perceived effort
-- (RPE 1-10) the athlete records on the activity screen. All columns are nullable: an empty value
-- means "not provided" and the app estimates it from activities.

alter table public.athletes
  add column threshold_hr smallint
    constraint athletes_threshold_hr_range check (threshold_hr between 100 and 220),
  add column goal_name text
    constraint athletes_goal_name_length check (char_length(goal_name) between 1 and 120),
  add column goal_date date,
  add column goal_time_s integer
    constraint athletes_goal_time_s_range check (goal_time_s > 0 and goal_time_s < 86400);

alter table public.activities
  add column rpe smallint
    constraint activities_rpe_range check (rpe between 1 and 10);

comment on column public.athletes.threshold_hr is 'Lactate threshold heart rate (bpm), edited by the athlete.';
comment on column public.athletes.goal_time_s is 'Target finish time of the goal race, in seconds.';
comment on column public.activities.rpe is 'Perceived effort 1-10 recorded by the athlete after the session.';
