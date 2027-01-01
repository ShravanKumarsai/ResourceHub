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

insert into public.bookings(id,institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
values ('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009611','00000000-0000-4000-8000-000000009631','00000000-0000-4000-8000-000000009621','00000000-0000-4000-8000-000000009601',
  current_date+3+time '10:00',current_date+3+time '11:00','Research assignment in the lab','approved');
insert into resourcehub_private.institution_reservation_limits(institution_id,max_active_reservations_per_user,max_concurrent_resources_per_user)
values ('00000000-0000-4000-8000-000000009611',1,1) on conflict(institution_id) do update set max_active_reservations_per_user=1,max_concurrent_resources_per_user=1;
select ok(not has_function_privilege('authenticated','resourcehub_private.create_resource_booking(uuid,timestamptz,timestamptz,text,uuid,uuid)','execute'),
  'Replacement quota handling is internal only');
select ok(not has_function_privilege('anon','public.repair_alternatives(uuid)','execute'),'Anonymous users cannot access alternatives');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select throws_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009633', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment')$$,'42501',null,'Ordinary rescheduling cannot silently switch resources');
reset role;
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009605',true);
select is((select count(*) from public.repair_alternatives('00000000-0000-4000-8000-000000009641')),0::bigint,'No suggestions for another student’s booking');
select throws_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009633', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment')$$,'42501',null,'A different student cannot move a session');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select is((select count(*) from public.repair_alternatives('00000000-0000-4000-8000-000000009641') where same_time),2::bigint,'Same-slot alternatives in this institution only');
select throws_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009632', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment')$$,'42501',null,'Cannot transfer between institutions');
select lives_ok($$select public.save_repair_preference('00000000-0000-4000-8000-000000009641',current_date+4+time '10:00',current_date+4+time '11:00')$$,
  'A student can save a preferred time even without a repair date');
select is((select status from public.bookings where id='00000000-0000-4000-8000-000000009641'),'approved','Preference preserves the original reservation');
select throws_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009631', current_date+4+time '10:00',current_date+4+time '11:00','Testing alternative equipment')$$,'23514',null,'Preferences never bypass maintenance');
select lives_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009633', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment')$$,'Can request an alternative within a one-reservation limit');
select is((select status from public.bookings where id='00000000-0000-4000-8000-000000009641'),'approved','Original remains approved during review');
select throws_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009634', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment')$$,'42501',null,'Cannot spend the original twice');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select public.review_resource_booking((select id from public.bookings where replaces_booking_id='00000000-0000-4000-8000-000000009641' and status='pending'),'rejected','Training needed');
select is((select status from public.bookings where id='00000000-0000-4000-8000-000000009641'),'approved','A declined move does not lose the original');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009633', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment');
select public.withdraw_booking_move((select id from public.bookings where replaces_booking_id='00000000-0000-4000-8000-000000009641' and status='pending'));
select is((select status from public.bookings where id='00000000-0000-4000-8000-000000009641'),'approved','A withdrawn move does not lose the original');
select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009633', current_date+3+time '10:00',current_date+3+time '11:00','Testing alternative equipment');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select public.review_resource_booking((select id from public.bookings where replaces_booking_id='00000000-0000-4000-8000-000000009641' and status='pending'),'approved','Ready');
select is((select status from public.bookings where id='00000000-0000-4000-8000-000000009641'),'cancelled','Approval releases the original');
select is((select count(*) from public.bookings where status='approved'),1::bigint,'Only one approval remains');
reset role;
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009633';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select throws_ok($$select public.withdraw_booking_move((select id from public.bookings where status='approved'))$$,'55000',null,'Stale withdrawal cannot cancel a confirmed replacement');
select public.reschedule_resource_booking((select id from public.bookings where status='approved'),'00000000-0000-4000-8000-000000009634',
  current_date+3+time '10:00',current_date+3+time '11:00','Research assignment in another lab');
select is((select resource_id::text from public.bookings where status='approved'),'00000000-0000-4000-8000-000000009634','Automatic replacement confirmed in one transaction');
reset role;
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009634';
-- Simulate a session that passed before repair completion.
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009634';
update public.bookings set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where resource_id='00000000-0000-4000-8000-000000009634' and status='approved';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select lives_ok($$select public.reschedule_resource_booking((select id from public.bookings where status='approved'),'00000000-0000-4000-8000-000000009634',
  current_date+4+time '10:00',current_date+4+time '11:00','Research assignment after repairs')$$,
  'An unused disrupted reservation can move after the original time passes');
select is((select count(*) from public.bookings where status='approved'),1::bigint,'Same-resource move is atomic');
select * from finish();
rollback;
