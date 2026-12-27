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

insert into public.bookings (
  id, institution_id, resource_id, requester_membership_id, requester_user_id,
  starts_at, ends_at, purpose, status
)
values
  ('00000000-0000-4000-8000-000000009641',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009621',
    '00000000-0000-4000-8000-000000009601',
    now() - interval '1 hour', now() + interval '1 hour',
    'Student check-out and check-in test', 'approved'),
  ('00000000-0000-4000-8000-000000009642',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009621',
    '00000000-0000-4000-8000-000000009601',
    now() - interval '4 hours', now() - interval '3 hours',
    'Manager check-out and check-in test', 'approved'),
  ('00000000-0000-4000-8000-000000009643',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009621',
    '00000000-0000-4000-8000-000000009601',
    now() - interval '8 hours', now() - interval '7 hours',
    'Invalid state report booking', 'pending'),
  ('00000000-0000-4000-8000-000000009644',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009632',
    '00000000-0000-4000-8000-000000009625',
    '00000000-0000-4000-8000-000000009605',
    now() - interval '1 hour', now() + interval '1 hour',
    'Cross institution access test', 'approved');

update public.profiles
set display_name = 'Alex Student'
where id = '00000000-0000-4000-8000-000000009601';

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select is(
  (select requester_name
   from public.list_owned_booking_requesters(
     array['00000000-0000-4000-8000-000000009601'::uuid]
   )),
  'Alex Student',
  'A resource owner can see the requester profile name for their resource'
);
select is(
  (select requester_email
   from public.list_owned_booking_requesters(
     array['00000000-0000-4000-8000-000000009601'::uuid]
   )),
  'operational-student-a@example.invalid',
  'A resource owner can see the requester email for their resource'
);
select is(
  (select count(*)::integer
   from public.list_owned_booking_requesters(
     array['00000000-0000-4000-8000-000000009605'::uuid]
   )),
  0,
  'A resource owner cannot inspect identity details of another owner’s requester'
);
select ok(
  (select prosecdef and proconfig @> array['search_path=""']::text[]
   from pg_catalog.pg_proc
   where oid = 'public.list_owned_booking_requesters(uuid[])'::regprocedure)
  and has_function_privilege(
    'authenticated',
    'public.list_owned_booking_requesters(uuid[])',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.list_owned_booking_requesters(uuid[])',
    'EXECUTE'
  ),
  'Requester identity lookup is a locked-down authenticated security-definer RPC'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);

-- Exercise private object policies as the uploader, owner and unrelated manager.
insert into storage.objects (bucket_id, name) values
  ('handover-evidence', '00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009641/check_out/00000000-0000-4000-8000-000000009601/submitted.jpg'),
  ('handover-evidence', '00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009641/check_out/00000000-0000-4000-8000-000000009601/staged.jpg'),
  ('incident-evidence', '00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009631/00000000-0000-4000-8000-000000009641/00000000-0000-4000-8000-000000009601/00000000-0000-4000-8000-000000009681/0.jpg'),
  ('incident-evidence', '00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009631/00000000-0000-4000-8000-000000009641/00000000-0000-4000-8000-000000009601/00000000-0000-4000-8000-000000009681/1.jpg');
select is((select count(*) from storage.objects where bucket_id in ('handover-evidence', 'incident-evidence')),
  4::bigint, 'Uploaders can inspect their staged evidence');

select lives_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009641',
    'check_out', 'good', '', array['Item condition checked'],
    array['00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009641/check_out/00000000-0000-4000-8000-000000009601/submitted.jpg']
  )$$,
  'An active student can check out their own due booking'
);
reset role;
-- Simulate the original approved session ending with the loan still out.
update public.bookings set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id='00000000-0000-4000-8000-000000009641';
update public.handover_records set checked_out_at=now()-interval '2 hours',check_in_deadline=now()-interval '1 hour' where booking_id='00000000-0000-4000-8000-000000009641';
insert into public.institution_membership_roles(membership_id,role) values('00000000-0000-4000-8000-000000009624','student');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009604', true);
update public.bookings set requester_user_id='00000000-0000-4000-8000-000000009604',requester_membership_id='00000000-0000-4000-8000-000000009624',starts_at=now()-interval '1 minute',ends_at=now()+interval '30 minutes' where id='00000000-0000-4000-8000-000000009642';
set local role authenticated;
select throws_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009642','check_out','good','',array['Item condition checked'])$$,
 '55000','Previous handover still open.', 'An overdue loan prevents issuing the same physical item');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select lives_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009641','check_in','damaged','Cracked the housing at return',array['Returned condition checked'])$$,
 'Report damage at handback');
select is((public.booking_workspace(false,'completed','active','')->'rows'->0->>'inspectionPending')::boolean,true,
 'Submitted returns stay actionable until inspection');
select is((public.booking_workspace(false,'pending','history','')->'rows'->0->>'expired')::boolean,true,
 'Elapsed pending requests show as expired');
select ok((select under_repair from public.resources where id='00000000-0000-4000-8000-000000009631'), 'An uninspected damage report blocks bookings immediately');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select throws_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009642','check_out','good','',array['Item condition checked'])$$,
 '55000','Previous handover still open.', 'Handback alone cannot release another loan');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select lives_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','return','damaged','Housing needs replacement')$$, 'Manager verifies damage through the inspection API');
select ok((select repair_started_at is not null and return_confirmed_at is not null from public.handover_records where booking_id='00000000-0000-4000-8000-000000009641'),'Inspection cannot bypass maintenance');
select ok(not has_function_privilege('authenticated','resourcehub_private.review_resource_handover(uuid,text,text,text)','EXECUTE'),'Internal inspection is closed');
reset role;
update public.resources set training=array['Induction'],safety=array['Safety training'],specifications='[{"label":"Kit","value":"Stand"}]'
  where id='00000000-0000-4000-8000-000000009631';
insert into resourcehub_private.asset_rules(resource_id,mandatory,asset_tag) values('00000000-0000-4000-8000-000000009631',true,'Unit 17');
insert into resourcehub_private.asset_clearance(resource_id,member_id,decision,reviewer,valid_until)
  values('00000000-0000-4000-8000-000000009631','00000000-0000-4000-8000-000000009624','verified','00000000-0000-4000-8000-000000009602',now()+interval '1 day');
set local role authenticated;
select public.repair_update('00000000-0000-4000-8000-000000009641','Testing','Replacement fitted and tested',now()+interval '1 day','Internal note');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','Housing fixed and tested',true)$$,
 '55000','Independent safety review required.','Manager cannot self-release supervised repairs');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select is((select count(*) from public.service_notes),0::bigint,'Internal service notes are hidden from students');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009606',true);
select is((select count(*) from public.service_notes),1::bigint,'Campus staff can review the testing log');
select public.repair_update('00000000-0000-4000-8000-000000009641','Safety verified','Safety confirmed by inspection',null,'');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select is(public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','Housing fixed and tested',true),false,'Independent review allows reopening');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select public.collection_desk('request','00000000-0000-4000-8000-000000009642')->>'reference' as code \gset
select throws_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009642','check_out','good','',array['Kit · Present · Stand'])$$,
 '55000','Manager release required.','Supervised checkout requires manager release');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009603',true);
select is(public.collection_desk('queue'),'[]'::jsonb,'Cross-campus manager cannot see collection requests');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
select is(jsonb_array_length(public.collection_desk('queue')),1,'Assigned manager sees a pending release');
select is(public.collection_desk('release','00000000-0000-4000-8000-000000009642',:'code'),'true'::jsonb,'Matching reference accepted');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select throws_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009642','check_out','good','',array['Checked'])$$,
 '22023','Check every kit item.','A kit item cannot be omitted');
select lives_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009642','check_out','good','',array['Kit · Present · Stand'])$$,
 'After manager release an eligible student can collect');
select * from finish();
rollback;
