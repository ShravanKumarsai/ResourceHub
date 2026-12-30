begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-4000-8000-000000009601', 'authenticated', 'authenticated',
    'operational-student-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009602', 'authenticated', 'authenticated',
    'operational-manager-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009603', 'authenticated', 'authenticated',
    'operational-manager-b@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009604', 'authenticated', 'authenticated',
    'operational-outsider@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009605', 'authenticated', 'authenticated',
    'operational-student-b@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009606', 'authenticated', 'authenticated',
    'operational-admin-a@example.invalid', '', now(), '{}', '{}', now(), now());

insert into public.institutions (id, name, slug)
values
  ('00000000-0000-4000-8000-000000009611', 'Operational Test A', 'operational-test-a'),
  ('00000000-0000-4000-8000-000000009612', 'Operational Test B', 'operational-test-b');

insert into public.institution_memberships (
  id, institution_id, user_id, status, requested_role, reviewed_at, verified_at
)
values
  ('00000000-0000-4000-8000-000000009621',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009601', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009622',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009602', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009623',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009603', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009624',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009604', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009625',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009605', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009626',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009606', 'active', null, now(), now());

insert into public.institution_membership_roles (membership_id, role)
values
  ('00000000-0000-4000-8000-000000009621', 'student'),
  ('00000000-0000-4000-8000-000000009622', 'resource_owner'),
  ('00000000-0000-4000-8000-000000009623', 'resource_owner'),
  ('00000000-0000-4000-8000-000000009625', 'student'),
  ('00000000-0000-4000-8000-000000009626', 'institution_admin');

insert into public.resources (
  id, institution_id, owner_membership_id, owner_user_id, name, category,
  location, description, approval_mode, listed
)
values
  ('00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009622',
    '00000000-0000-4000-8000-000000009602',
    'Operational resource A', 'Equipment', 'Test lab',
    'A test resource with sufficient description length.', 'owner', true),
  ('00000000-0000-4000-8000-000000009632',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009623',
    '00000000-0000-4000-8000-000000009603',
    'Operational resource B', 'Equipment', 'Test lab',
    'A test resource with sufficient description length.', 'owner', true);


select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
set local role authenticated;
select is(jsonb_array_length(public.session_planner('mine','{}')->'equipment'),1,'Inventory is restricted to my active university');
select is(public.session_planner('save','{"resources":["00000000-0000-4000-8000-000000009631"],"label":"Scope"}'),'true'::jsonb,'Save a bundle');
select throws_ok($$select public.session_planner('save','{"resources":["00000000-0000-4000-8000-000000009631","00000000-0000-4000-8000-000000009632"],"label":"Mixed"}')$$,'42501',null,'No mixed campuses');
select throws_ok($$select public.session_planner('save','{"resources":["00000000-0000-4000-8000-000000009631","00000000-0000-4000-8000-000000009631"],"label":"Repeat"}')$$,'22023',null,'No duplicate charges');
select throws_ok($$select public.session_planner('find','{"resources":["00000000-0000-4000-8000-000000009631"],"window":{}}')$$,'22023',null,'Reject invalid windows');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009605',true);
select is(public.session_planner('mine','{}')->'plans','[]'::jsonb,'Other student cannot read plans');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);

create temporary table test_plan as select jsonb_build_object('resources',jsonb_build_array('00000000-0000-4000-8000-000000009631'::text),
  'key',gen_random_uuid(),'purpose','Study a set of test specimens',
  'window',jsonb_build_object('day',(now() at time zone 'Asia/Kolkata')::date+2,'from','10:00','until','11:00','duration',60,'travel',0)) d;
update test_plan set d=d||jsonb_build_object('slot',public.session_planner('find',d)->0);
select is((select jsonb_array_length(d->'slot'->'quotes') from test_plan),1,'Opening includes a price');
select throws_ok($$select public.session_planner('submit',jsonb_set(d,'{slot,quotes,0,rate}','987654')) from test_plan$$,'P0001',null,'Changed quote cannot submit');
create temporary table test_receipt as select public.session_planner('submit',d) ids from test_plan;
select is((select public.session_planner('submit',d) from test_plan),(select ids from test_receipt),'Retry returns original receipt');
select is((select public.session_planner('find',d) from test_plan),'[]'::jsonb,'Planner avoids overlapping obligations');
select is((select public.session_planner('watch',d||'{"label":"Next time"}'::jsonb) from test_plan),'true'::jsonb,'Save an opening alert');
reset role;
select is(resourcehub_private.plan_alerts(),0,'No notification while unavailable');
select * from finish();
rollback;
