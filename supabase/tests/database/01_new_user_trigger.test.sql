-- pgTAP. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

create temp table before_count as select count(*) as n from public.athletes;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'authenticated', 'authenticated', 'carla@example.test', '', '{"given_name":"Carla","family_name":"Ruiz","locale":"en-GB"}', '{}', now(), now());

select is((select count(*) from public.athletes where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 1::bigint, 'signup creates exactly one athlete row');

select is((select count(*) from public.athletes) - (select n from before_count), 1::bigint, 'signup creates no other athlete rows');

select is((select first_name from public.athletes where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'Carla', 'first_name copied from given_name (Google metadata)');

select is((select locale from public.athletes where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'en', 'locale derived from metadata');

select is((select onboarding_completed from public.athletes where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), false, 'onboarding starts incomplete');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'ana@example.test', '', '{}', '{}', now(), now());
select is((select locale from public.athletes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'es', 'locale defaults to es');

delete from auth.users where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
select is((select count(*) from public.athletes where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 0::bigint, 'deleting the auth user cascades to the athlete row');

select * from finish();
rollback;
