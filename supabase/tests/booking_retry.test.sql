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

insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,approval_mode,listed)
select v.id::uuid,institution_id,owner_membership_id,owner_user_id,v.title,category,location,description,v.policy,true
from public.resources cross join (values ('00000000-0000-4000-8000-000000009633','Owner alternative','owner'),
  ('00000000-0000-4000-8000-000000009634','Instant alternative','automatic')) v(id,title,policy) where public.resources.id='00000000-0000-4000-8000-000000009631';
insert into public.bookings(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
select '00000000-0000-4000-8000-000000009611','00000000-0000-4000-8000-000000009631','00000000-0000-4000-8000-000000009621','00000000-0000-4000-8000-000000009601', current_date-d+time '10:00',current_date-d+time '11:00','Past training session','approved' from generate_series(2,4)d;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select lives_ok($$select public.request_resource_booking('00000000-0000-4000-8000-000000009631',current_date+4+time '10:00',current_date+4+time '11:00','New confirmed training session',gen_random_uuid())$$,'Three expired approvals no longer consume quota');
reset role;
update public.bookings set status='approved' where status='pending' and resource_id='00000000-0000-4000-8000-000000009631';
set local role authenticated;
select id as original from public.bookings where ends_at>now() and resource_id='00000000-0000-4000-8000-000000009631' \gset
select public.reschedule_resource_booking_once('00000000-0000-4000-8000-000000009688',:'original','00000000-0000-4000-8000-000000009631',current_date+5+time '10:00',current_date+5+time '11:00','Move to another time') as moved \gset
select is(public.reschedule_resource_booking_once('00000000-0000-4000-8000-000000009688',:'original','00000000-0000-4000-8000-000000009631',current_date+5+time '10:00',current_date+5+time '11:00','Move to another time'),:'moved'::uuid,'A lost response can safely be retried');
select is((select status from public.bookings where id=:'original'),'approved','An ordinary move keeps its original until approved');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select throws_ok(format('select public.review_resource_booking(%L,%L,%L)',:'moved','rejected',' '),'22023',null,'Decline requires a reason');
select public.review_resource_booking(:'moved','rejected','Staff unavailable on this date');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select is((select status from public.bookings where id=:'original'),'approved','Declining a move preserves the original');
select public.appeal_booking(:'moved','Requesting another review by the campus team.');
select throws_ok(format('select public.appeal_booking(%L,%L)',:'moved','Please review again'),'55000',null,'Duplicate appeals do not create extra cases');
reset role;
insert into public.bookings(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status,access_kind,booked_rate)
select '00000000-0000-4000-8000-000000009611','00000000-0000-4000-8000-000000009633','00000000-0000-4000-8000-000000009621',
 '00000000-0000-4000-8000-000000009601',current_date+d+time '10:00',current_date+d+time '11:00','Simple training session','pending','student',0 from generate_series(10,11)d;
select set_config('test.selection',jsonb_build_object('items',jsonb_agg(jsonb_build_object('id',id,'version',updated_at) order by id))::text,true)
 from public.bookings where purpose='Simple training session' and resource_id='00000000-0000-4000-8000-000000009633';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select throws_ok($$select public.campus_access('approve_group',current_setting('test.selection')::jsonb)$$,'42501',null,'Student cannot approve their own group');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select throws_ok($$select public.campus_access('approve_group',jsonb_set(current_setting('test.selection')::jsonb,'{items,1,version}','"2020-01-01"'))$$,'40001',null,'Stale item rejects entire group');
select is((select count(*) from public.bookings where resource_id='00000000-0000-4000-8000-000000009633' and purpose='Simple training session' and status='pending'),2::bigint,'Earlier approvals rolled back');
select is(public.campus_access('approve_group',current_setting('test.selection')::jsonb),'2'::jsonb,'Manager approves two simple requests');
select * from finish();
rollback;
