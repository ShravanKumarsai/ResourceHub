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

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select throws_ok($$select public.service_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')$$,
  '42501',null,'Borrower cannot read private work orders');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select throws_ok($$select public.service_desk('open','{"id":"00000000-0000-4000-8000-000000009632","note":"Foreign service"}')$$,
  '42501',null,'Service does not cross campus boundaries');
select lives_ok($$select public.service_desk('interval','{"id":"00000000-0000-4000-8000-000000009631","hours":"12"}')$$,'Configure meter');
select lives_ok($$select public.service_desk('stock','{"id":"00000000-0000-4000-8000-000000009631","item":"Slides","quantity":"4","minimum":"5","revision":"0"}')$$,'Record consumables');
select throws_ok($$select public.service_desk('stock','{"id":"00000000-0000-4000-8000-000000009631","item":"Slides","quantity":"3","minimum":"5","revision":"2"}')$$,
  'P0001',null,'Stale count rejected');
select lives_ok($$select public.service_desk('open','{"id":"00000000-0000-4000-8000-000000009631","note":"Calibrate lenses"}')$$,'Open work order');
select ok((public.service_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')->>'held')::boolean,'Bookings held');
select set_config('test.order_id',public.service_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')#>>'{job,id}',true);
select lives_ok($$select public.service_desk('assign',jsonb_build_object('id','00000000-0000-4000-8000-000000009631','job',current_setting('test.order_id'),'technician','00000000-0000-4000-8000-000000009606'))$$,'Assign campus technician');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009606',true);
select lives_ok($$select public.service_desk('submit',jsonb_build_object('id','00000000-0000-4000-8000-000000009631','job',current_setting('test.order_id'),'cost','345','note','Lenses calibrated'))$$,'Assigned technician submits report');
select throws_ok($$select public.service_desk('accept',jsonb_build_object('id','00000000-0000-4000-8000-000000009631','job',current_setting('test.order_id')))$$,'42501',null,'Technician cannot release');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select lives_ok($$select public.service_desk('accept',jsonb_build_object('id','00000000-0000-4000-8000-000000009631','job',current_setting('test.order_id'),'cost','345','technician','00000000-0000-4000-8000-000000009606','report','Lenses calibrated','confirm','yes'))$$,'Manager accepts');
select ok(not (public.service_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')->>'held')::boolean,'Release after independent check');
reset role;

update public.resources set training=array['Read instructions'],safety=array['Wear goggles'] where id='00000000-0000-4000-8000-000000009631';
set local role authenticated;
select lives_ok($$select public.safety_desk('publish','{"id":"00000000-0000-4000-8000-000000009631","version":"0","note":"Use protective goggles","question":"Wear goggles while using this equipment.","correct":"true","confirm":"yes"}')$$,'Manager publishes a versioned procedure');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select ok(not ((public.safety_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')->'course') ? 'correct'),'Quiz key stays private');
select throws_ok($$select public.safety_desk('read','{"id":"00000000-0000-4000-8000-000000009632"}')$$,'42501',null,'Another campus cannot inspect training');
select lives_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009631','request','{}')$$,'Legacy review request is recorded');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select throws_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009631','verify',
  jsonb_build_object('member','00000000-0000-4000-8000-000000009621','until',now()+interval '30 days'))$$,
  'P0001',null,'Legacy review requires current pass');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select lives_ok($$select public.safety_desk('assess','{"id":"00000000-0000-4000-8000-000000009631","version":"1","answer":"true","confirm":"yes"}')$$,'Passing student requests practical review');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select lives_ok($$select public.safety_desk('verify',jsonb_build_object('id','00000000-0000-4000-8000-000000009631','version',1,
  'member','00000000-0000-4000-8000-000000009621','until',now()+interval '30 days','confirm','yes'))$$,
  'Independent practical verification');
select is(public.safety_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')->'certificates','null'::jsonb,'Reading training does not list certificates');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select set_config('test.receipt',public.safety_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')#>>'{clearance,receipt}',true);
select ok(length(current_setting('test.receipt'))=36,'Current student certificate issued');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select is(public.safety_desk('read',jsonb_build_object('id','00000000-0000-4000-8000-000000009631','verify',current_setting('test.receipt')))#>>'{certificates,0,receipt}',current_setting('test.receipt'),'Issuing manager verifies certificate');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select is(public.safety_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')#>>'{clearance,receipt}',current_setting('test.receipt'),'Learner sees their own certificate');
select is(public.safety_desk('read','{"id":"00000000-0000-4000-8000-000000009631"}')->'certificates','null'::jsonb,'Learner cannot see manager records');
reset role;
select is((select decision from resourcehub_private.asset_clearance where resource_id='00000000-0000-4000-8000-000000009631'),'verified','Current certificate is active');
update public.resources set safety=array['Wear goggles and gloves'] where id='00000000-0000-4000-8000-000000009631';
select is((select decision from resourcehub_private.asset_clearance where resource_id='00000000-0000-4000-8000-000000009631'),'pending','Changed instructions invalidate earlier clearance');
select isnt((select receipt::text from resourcehub_private.asset_clearance where resource_id='00000000-0000-4000-8000-000000009631'),current_setting('test.receipt'),'Procedure change invalidates receipt');
select * from finish();
rollback;
