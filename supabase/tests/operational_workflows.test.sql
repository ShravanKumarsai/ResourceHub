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
select is(
  (select recorded_by::text from public.condition_reports
   where booking_id = '00000000-0000-4000-8000-000000009641'
     and phase = 'check_out'),
  '00000000-0000-4000-8000-000000009601',
  'The handover actor comes from the authenticated session'
);
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','checkout','good','')$$,
  '42501',null,'Students cannot verify their own collection');
select throws_ok($$update public.handover_records set checkout_rating='good'$$,
  '42501',null,'Direct inspection writes are forbidden');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009603', true);
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','checkout','good','')$$,
  '42501',null,'An unrelated manager cannot sign');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','return','good','')$$,
  '55000',null,'Receipt requires a student return');
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','checkout','minor_wear','')$$,
  '22023',null,'A different condition requires an explanation');
select lives_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','checkout','good','')$$,
  'The assigned manager can verify collection');
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','checkout','good','')$$,
  '55000',null,'A second checkout verification cannot overwrite the first');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select is((select checkout_verified_by::text from public.handover_records where booking_id='00000000-0000-4000-8000-000000009641'),
  '00000000-0000-4000-8000-000000009602','Students see the authenticated manager verification');
select lives_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009641',
    'check_in', 'good', '', array['Returned condition checked']
  )$$,
  'The student can check in the in-use booking they checked out'
);
select is(
  (select status from public.bookings
   where id = '00000000-0000-4000-8000-000000009641'),
  'completed',
  'Check-in preserves the booking lifecycle transition to completed'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','return','damaged','broken')$$,
  '22023',null,'Damage requires detailed notes');
select ok(not has_function_privilege('anon','public.manage_return_repair(uuid,text,text,boolean)','EXECUTE'),
  'Anonymous clients cannot manage repairs');
select ok(not has_column_privilege('authenticated','public.resources','under_repair','UPDATE'),
  'Resource edits cannot clear a repair hold');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','start','')$$,
  '55000',null,'A return must be inspected first');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','confirm','broken')$$,
  '22023',null,'A combined inspection still requires damage notes');
select ok(not (select under_repair from public.resources where id='00000000-0000-4000-8000-000000009631'),'Failed inspection has no side effects');

-- A current approved session must not prevent an immediate safety hold.
reset role;
insert into public.waiting_list_entries (institution_id,resource_id,requester_membership_id,requester_user_id,
  starts_at,ends_at,status,offer_expires_at)
select institution_id,resource_id,requester_membership_id,requester_user_id,
  current_date+12+time '10:00',current_date+12+time '11:00','offered',now()+interval '15 minutes'
from public.bookings where id='00000000-0000-4000-8000-000000009641';
update public.bookings set ends_at=now()+interval '1 hour' where id='00000000-0000-4000-8000-000000009642';
set local role authenticated;
select is(public.manage_return_repair('00000000-0000-4000-8000-000000009641','confirm','Cracked cover on the housing'),true,
  'Manager confirms damage and starts maintenance atomically');
select ok((select under_repair from public.resources where id='00000000-0000-4000-8000-000000009631'),'Repair is visible on the resource');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','start','')$$,
  '55000',null,'No duplicate repair for one inspection');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','fixed',true)$$,
  '22023',null,'Completion requires a repair summary');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','Replaced damaged housing',false)$$,
  '22023',null,'A safety check must be confirmed');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009603', true);
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','Replaced damaged housing',true)$$,
  '42501',null,'Another manager cannot clear the hold');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','Replaced damaged housing',true)$$,
  '42501',null,'Student cannot clear the hold');
select ok(exists(select from public.notifications where title='Resource under maintenance'),
  'Affected borrower is notified');
select ok(exists(select from public.list_my_resource_waiting_list() where status='waiting' and offer_expires_at is null),
  'Live offers return to the queue');
select throws_ok($$select public.record_booking_condition_report('00000000-0000-4000-8000-000000009642','check_out','good','',array['Checked equipment'])$$,
  '23514','Maintenance is scheduled for this time.','Existing reservation cannot check out');
select ok((select bool_and(state='Maintenance') from public.resource_day_slots('00000000-0000-4000-8000-000000009631',current_date+600)),
  'A repair has no automatic end date');
select is((select item->>'availability' from jsonb_array_elements(public.search_resource_catalogue('{"q":"Operational resource A"}')->'rows') item where item->>'id'='00000000-0000-4000-8000-000000009631'),
  'unavailable','Search reflects the hold');
reset role;
select throws_ok($$update public.bookings set status='approved' where id='00000000-0000-4000-8000-000000009643'$$,
  '23514','Maintenance is scheduled for this time.','Pending requests cannot be approved');
select throws_ok($$insert into public.bookings(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
  select institution_id,resource_id,requester_membership_id,requester_user_id,now()+interval '8 days',now()+interval '8 days 1 hour',purpose,'pending'
    from public.bookings where id='00000000-0000-4000-8000-000000009641'$$,
  '23514','Maintenance is scheduled for this time.','New bookings are blocked');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select is(public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','New housing fitted and function tested',true),false,
  'Manager clears the hold with a repair summary');
select throws_ok($$select public.manage_return_repair('00000000-0000-4000-8000-000000009641','finish','Replace the first summary',true)$$,
  '55000',null,'Completion cannot be overwritten');
select ok(not (select under_repair from public.resources where id='00000000-0000-4000-8000-000000009631'),'Repair flag is cleared');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select ok((select bool_or(state='Open') from public.resource_day_slots('00000000-0000-4000-8000-000000009631',current_date+600)),
  'Future slots reopen after repair');
select ok(exists(select from public.notifications where title='Repair completed'),'Borrower sees the release');
select ok(exists(select from public.list_my_resource_waiting_list() where status='offered' and offer_expires_at>now()),
  'Eligible offers restart after repair');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
reset role;
update public.bookings set ends_at=now()-interval '3 hours' where id='00000000-0000-4000-8000-000000009642';
set local role authenticated;
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009641','return','good','')$$,
  '55000',null,'Return confirmation is immutable');
select is((select return_rating from public.handover_records where booking_id='00000000-0000-4000-8000-000000009641'),
  'damaged','Manager inspection is retained');
select is((select rating from public.condition_reports where booking_id='00000000-0000-4000-8000-000000009641' and phase='check_in'),
  'good','Original student condition is unchanged');
select is((select count(*) from public.handover_records where booking_id='00000000-0000-4000-8000-000000009641'
  and returned_on_time and checked_in_at <= return_confirmed_at),1::bigint,'Review preserves actual return time and timeliness');
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_out', 'good', '', array['Manager inspected item']
  )$$,
  '42501',
  'Only the active student who owns this booking can record a handover.',
  'A resource manager cannot check out a booking for a student'
);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_in', 'good', '', array['Manager confirmed return']
  )$$,
  '42501',
  'Only the active student who owns this booking can record a handover.',
  'A resource manager cannot check in a booking for a student'
);
select is(
  (select count(*)::integer from public.condition_reports
   where booking_id = '00000000-0000-4000-8000-000000009642'),
  0,
  'Denied manager handovers do not create condition records'
);
select is(
  (select late_flag_count::integer
   from public.get_owned_student_late_flag_counts(
     array['00000000-0000-4000-8000-000000009601'::uuid]
   )),
  0,
  'A resource manager sees the scoped late-return count for a student with a handover'
);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009606', true);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_out', 'good', '', array['Administrator attempt']
  )$$,
  '42501',
  'Only the active student who owns this booking can record a handover.',
  'An institutional administrator cannot record routine handovers'
);
select lives_ok(
  $$select public.set_institution_accountability_settings(
    '00000000-0000-4000-8000-000000009611', 2, null, 'Asia/Kolkata'
  )$$,
  'An institution administrator can configure the late-return threshold'
);
select is(
  (select late_flag_threshold
   from public.get_institution_accountability_settings(
     '00000000-0000-4000-8000-000000009611'
   )),
  2,
  'Institution-specific accountability settings are returned to their administrator'
);
select is(
  (select late_flag_threshold
   from public.get_institution_member_late_flag_counts(
     '00000000-0000-4000-8000-000000009611',
     array['00000000-0000-4000-8000-000000009621'::uuid]
   )),
  2,
  'Institution administrators see the configured threshold for active student members'
);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009644',
    'check_out', 'good', '', array['Cross institution attempt']
  )$$,
  '42501',
  'Only the active student who owns this booking can record a handover.',
  'A resource manager cannot submit a report for another institution resource'
);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009643',
    'check_out', 'good', '', array['Invalid state attempt']
  )$$,
  '55000',
  'Only a due approved booking can be checked out.',
  'A handover report is rejected when the booking is not in an eligible state'
);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009699',
    'check_out', 'good', '', array['Invalid booking attempt']
  )$$,
  'P0002',
  'Booking not found.',
  'A handover report is rejected for an invalid booking'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009604', true);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_out', 'good', '', array['Unauthorised attempt']
  )$$,
  '42501',
  'Only the active student who owns this booking can record a handover.',
  'A user without the booking participant role cannot submit a handover report'
);

select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_out', 'good', '', array['Unauthenticated attempt']
  )$$,
  '42501',
  'Authentication required.',
  'An unauthenticated user cannot submit a handover report'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select lives_ok(
  $$select public.report_resource_incident_with_evidence(
    '00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009641',
    'medium', 'Test incident', 'A sufficiently detailed incident description.',
    array['00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009631/00000000-0000-4000-8000-000000009641/00000000-0000-4000-8000-000000009601/00000000-0000-4000-8000-000000009681/0.jpg'],
    '00000000-0000-4000-8000-000000009681'
  )$$,
  'An authenticated student can report an incident for their own booking'
);
select is(
  public.report_resource_incident_with_evidence(
    '00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009641',
    'medium', 'Test incident', 'A sufficiently detailed incident description.',
    array['00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009631/00000000-0000-4000-8000-000000009641/00000000-0000-4000-8000-000000009601/00000000-0000-4000-8000-000000009681/0.jpg'],
    '00000000-0000-4000-8000-000000009681'
  ),
  (select id from public.incidents where title = 'Test incident'),
  'Repeating an incident submission with the same key returns the original record'
);
select is(
  (select count(*)::integer from public.incidents where title = 'Test incident'),
  1,
  'Incident submission retries do not create duplicate incidents'
);
select is(
  (select count(*)::integer from public.incident_events
   where incident_id = (
     select id from public.incidents
     where reporter_user_id = '00000000-0000-4000-8000-000000009601'
       and title = 'Test incident'
   )
     and from_status is null and to_status = 'open'),
  1,
  'Incident creation persists its initial incident event'
);
select is(
  (select count(*)::integer from public.activity_events
   where incident_id = (
     select id from public.incidents
     where reporter_user_id = '00000000-0000-4000-8000-000000009601'
       and title = 'Test incident'
   )
     and event_type = 'incident_reported'),
  1,
  'Incident creation persists the corresponding activity event'
);
select is(
  (select reporter_user_id::text from public.incidents
   where title = 'Test incident'),
  '00000000-0000-4000-8000-000000009601',
  'Incident reporter is derived from the authenticated session'
);

select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.report_resource_incident_with_evidence(
    '00000000-0000-4000-8000-000000009631',
    null, 'low', 'Unauthenticated report', 'A sufficiently detailed incident description.',
    '{}'::text[], '00000000-0000-4000-8000-000000009683'
  )$$,
  '42501',
  'Authentication required.',
  'An unauthenticated user cannot create an incident'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select lives_ok(
  $$select public.update_resource_incident(
    (select id from public.incidents where title = 'Test incident'),
    'investigating',
    'Manager started an investigation.'
  )$$,
  'The resource manager can update an incident on their resource'
);
select is(
  (select count(*)::integer from public.incident_events
   where incident_id = (
     select id from public.incidents where title = 'Test incident'
   )
     and from_status = 'open'
     and to_status = 'investigating'
     and actor_id = '00000000-0000-4000-8000-000000009602'),
  1,
  'An authorised status update persists an actor-attributed incident event'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009603', true);
select lives_ok(
  $$select public.report_resource_incident_with_evidence(
    '00000000-0000-4000-8000-000000009632',
    null, 'low', 'Institution B incident', 'A sufficiently detailed incident description.',
    '{}'::text[], '00000000-0000-4000-8000-000000009682'
  )$$,
  'A resource manager can create an incident for their own resource without a booking'
);
-- Capture the actual target before switching callers. RLS hides it from the next manager.
select set_config('test.other_incident', (
  select id::text from public.incidents where title = 'Institution B incident'
), true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select throws_ok(
  $$select public.update_resource_incident(
    current_setting('test.other_incident')::uuid,
    'resolved',
    'Cross institution update attempt.'
  )$$,
  '42501',
  'Active resource owner authorization required.',
  'A resource manager cannot update another institution incident'
);
select is(
  (select count(*)::integer from public.incidents
   where title = 'Institution B incident'),
  0,
  'Incident RLS hides another institution incident'
);
select is(
  (select count(*)::integer from public.activity_events
   where institution_id = '00000000-0000-4000-8000-000000009612'),
  0,
  'Activity RLS hides another institution activity'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009604', true);
select is(
  (select count(*)::integer from public.activity_events
   where institution_id = '00000000-0000-4000-8000-000000009611'),
  0,
  'A user without an operational role cannot read institution activity'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select throws_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_out', 'good', '', array['Item condition checked']
  )$$,
  '55000',
  'Only a due approved booking can be checked out.',
  'A student cannot check out an expired booking'
);
reset role;
update public.bookings set ends_at = now() + interval '1 hour'
where id = '00000000-0000-4000-8000-000000009642';
set local role authenticated;
select lives_ok(
  $$select public.record_booking_condition_report(
    '00000000-0000-4000-8000-000000009642',
    'check_out', 'good', '', array['Item condition checked']
  )$$,
  'The student can check out during a valid window'
);
-- Simulate the passage of time without sleeping.
reset role;
update public.bookings set ends_at = now() - interval '1 minute'
where id = '00000000-0000-4000-8000-000000009642';
update public.handover_records
set checked_out_at = now() - interval '2 hours', check_in_deadline = now() - interval '1 minute'
where booking_id = '00000000-0000-4000-8000-000000009642';
set local role service_role;
select is(
  public.process_overdue_handover_flags(100),
  1,
  'The scheduled worker flags an outstanding handover after its deadline'
);
select is(
  public.process_overdue_handover_flags(100),
  0,
  'Repeated overdue processing does not create a duplicate late flag'
);
select lives_ok(
  $$select public.queue_scheduled_booking_notifications()$$,
  'The scheduled booking notification worker completes after late-flag processing'
);
-- The worker has RPC execute permission, not direct notification-table access.
reset role;
select is(
  (select count(*)::integer
   from public.notifications
   where recipient_id = '00000000-0000-4000-8000-000000009602'
     and title = 'Important: Late Check-out Detected'
     and details ->> 'bookingId' = '00000000-0000-4000-8000-000000009642'),
  1,
  'The owner receives one detailed late-return notification'
);
select is(
  (select count(*)::integer
   from public.notifications
   where recipient_id = '00000000-0000-4000-8000-000000009602'
     and title = 'Resource return overdue'),
  0,
  'Routine overdue scheduling does not duplicate the detailed owner alert'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select is(
  (select late_flag_count::integer
   from public.get_owned_student_late_flag_counts(
     array['00000000-0000-4000-8000-000000009601'::uuid]
   )),
  1,
  'Managers see the incremented late-return count'
);
select is(
  (select late_flag_threshold
   from public.get_owned_student_late_flag_counts(
     array['00000000-0000-4000-8000-000000009601'::uuid]
   )),
  2,
  'Manager late-return counts use the institution-configured threshold'
);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select is(
  (select late_flag_count::integer
   from public.get_my_late_return_summary()
   where institution_id = '00000000-0000-4000-8000-000000009611'),
  1,
  'Students can see their own institution-scoped late-return count'
);
select is(
  (select late_flag_threshold
   from public.get_my_late_return_summary()
   where institution_id = '00000000-0000-4000-8000-000000009611'),
  2,
  'Student profile summaries use the institution-configured threshold'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select is((select array_agg(name) from storage.objects where bucket_id = 'handover-evidence'),
  array['00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009641/check_out/00000000-0000-4000-8000-000000009601/submitted.jpg'],
  'An owner can inspect submitted handover evidence but cannot inspect unsubmitted uploads');
select is((select array_agg(name) from storage.objects where bucket_id = 'incident-evidence'),
  array['00000000-0000-4000-8000-000000009611/00000000-0000-4000-8000-000000009631/00000000-0000-4000-8000-000000009641/00000000-0000-4000-8000-000000009601/00000000-0000-4000-8000-000000009681/0.jpg'],
  'An owner can inspect only the submitted incident attachment');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009603', true);
select is((select count(*) from storage.objects where bucket_id in ('handover-evidence', 'incident-evidence')),
  0::bigint, 'An unrelated manager sees no evidence');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009606', true);
select is((select count(*) from storage.objects where bucket_id in ('handover-evidence', 'incident-evidence')),
  2::bigint, 'Active institution administrators can inspect submitted evidence only');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select lives_ok($$select public.record_booking_condition_report(
  '00000000-0000-4000-8000-000000009642','check_in','good','',array['Cleaned equipment'])$$,
  'Overdue student can still return without checkout verification');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009642','checkout','good','')$$,
  '55000',null,'Cannot sign a stale checkout after a return');
select lives_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009642','return','good','')$$,
  'Manager can acknowledge a late return without collection verification');
select ok((select checkout_verified_at is null and return_confirmed_at is not null and not returned_on_time
  from public.handover_records where booking_id='00000000-0000-4000-8000-000000009642'),
  'No fabricated checkout or changed late status');
select is((select count(*) from public.notifications where title='Return ready to confirm'),2::bigint,
  'Return reports request manager confirmation');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009601', true);
select is((select count(*) from public.notifications where title='Return confirmed'),2::bigint,
  'Students get one confirmation per inspection despite repeat submissions');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009606', true);
reset role;
update public.institutions set is_active = false where id = '00000000-0000-4000-8000-000000009611';
set local role authenticated;
select is((select count(*) from storage.objects where bucket_id in ('handover-evidence', 'incident-evidence')),
  0::bigint, 'Disabling an institution removes manager access to evidence');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009602', true);
select throws_ok($$select public.review_resource_handover('00000000-0000-4000-8000-000000009642','return','good','')$$,
  '42501',null,'Inactive institutions cannot sign reviews');
reset role;

select * from finish();
rollback;
