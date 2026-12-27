begin;

create extension if not exists pgtap with schema extensions;

select plan(19);
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-4000-8000-000000000701', 'authenticated', 'authenticated',
    'review-admin-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000702', 'authenticated', 'authenticated',
    'review-admin-b@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000703', 'authenticated', 'authenticated',
    'review-applicant-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000704', 'authenticated', 'authenticated',
    'review-applicant-b@example.invalid', '', now(), '{}', '{}', now(), now());

insert into public.institutions (id, name, slug)
values
  ('00000000-0000-4000-8000-000000000711', 'Review Test A', 'review-test-a'),
  ('00000000-0000-4000-8000-000000000712', 'Review Test B', 'review-test-b');

insert into public.institution_memberships (
  id, institution_id, user_id, status, reviewed_at, verified_at
)
values
  ('00000000-0000-4000-8000-000000000721',
    '00000000-0000-4000-8000-000000000711',
    '00000000-0000-4000-8000-000000000701', 'active', now(), now()),
  ('00000000-0000-4000-8000-000000000722',
    '00000000-0000-4000-8000-000000000712',
    '00000000-0000-4000-8000-000000000702', 'active', now(), now()),
  ('00000000-0000-4000-8000-000000000723',
    '00000000-0000-4000-8000-000000000711',
    '00000000-0000-4000-8000-000000000703', 'pending', null, null),
  ('00000000-0000-4000-8000-000000000724',
    '00000000-0000-4000-8000-000000000711',
    '00000000-0000-4000-8000-000000000704', 'pending', null, null);

insert into public.institution_membership_roles (membership_id, role)
values
  ('00000000-0000-4000-8000-000000000721', 'institution_admin'),
  ('00000000-0000-4000-8000-000000000722', 'institution_admin');

update public.profiles
set display_name = case id
  when '00000000-0000-4000-8000-000000000703' then 'Resource Manager Applicant'
  when '00000000-0000-4000-8000-000000000704' then 'Second Applicant'
  else display_name
end
where id in (
  '00000000-0000-4000-8000-000000000703',
  '00000000-0000-4000-8000-000000000704'
);

set constraints all immediate;
set constraints all deferred;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000703';
select lives_ok($$insert into public.account_requests(membership_id,kind) values('00000000-0000-4000-8000-000000000723','removal')$$,'Member requests a review');
select throws_ok($$insert into public.account_requests(membership_id,kind) values('00000000-0000-4000-8000-000000000724','removal')$$,'42501',null,'Cannot file for another account');
select throws_ok($$insert into public.account_requests(membership_id,kind) values('00000000-0000-4000-8000-000000000723','removal')$$,'23505',null,'One active request per kind');
update public.account_requests set status='closed';
select is((select status from public.account_requests),'submitted','Requester cannot approve their own request');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000702';
select is((select count(*) from public.account_requests),0::bigint,'Unrelated campus cannot read requests');
select throws_ok($$select public.institution_observations('00000000-0000-4000-8000-000000000711',now()-interval '7 days',now())$$,'42501',null,'Cross-campus report denied');
select throws_ok($$select public.set_campus_access('00000000-0000-4000-8000-000000000711',false,'admin@example.invalid',3)$$,'42501',null,'Cross-campus configuration denied');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000701';
update public.account_requests set status='on_hold';
select is((select status from public.account_requests),'on_hold','Administrator can flag a hold');
select is(public.institution_observations('00000000-0000-4000-8000-000000000711',now()-interval '7 days',now()),'{"assets":[],"delivery":[]}'::jsonb,'No synthetic inventory or telemetry');
select throws_ok($$select public.update_institution_name('00000000-0000-4000-8000-000000000711',' Your  Institution Name ')$$,'22023',null,'Reject placeholder identity');
select throws_ok($$select public.set_campus_access('00000000-0000-4000-8000-000000000711',true,'admin@example.invalid',3)$$,'42501',null,'Policy changes require assurance');
set local request.jwt.claims = '{"aal":"aal2","sub":"00000000-0000-4000-8000-000000000701"}';
select lives_ok($$select public.set_campus_access('00000000-0000-4000-8000-000000000711',true,'admin@example.invalid',3)$$,'Verified administrator can enable MFA');
set local request.jwt.claims = '{"aal":"aal1","sub":"00000000-0000-4000-8000-000000000701"}';
select throws_ok($$select public.institution_observations('00000000-0000-4000-8000-000000000711',now()-interval '7 days',now())$$,'42501',null,'First factor cannot access campus reports');
select is((select count(*) from public.account_requests),0::bigint,'First factor cannot read other members’ requests under mandatory MFA');
reset role;
-- Fixed IST shifts. Include a maintenance day, one missed collection and a failed delivery.
insert into public.institution_membership_roles (membership_id,role)
  values ('00000000-0000-4000-8000-000000000721','resource_owner');
update public.institution_memberships set status='active', reviewed_at=now(),verified_at=now()
  where id='00000000-0000-4000-8000-000000000723';
insert into public.institution_membership_roles (membership_id,role)
  values ('00000000-0000-4000-8000-000000000723','student');
insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,approval_mode,listed,created_at)
values ('00000000-0000-4000-8000-000000000731','00000000-0000-4000-8000-000000000711','00000000-0000-4000-8000-000000000721',
  '00000000-0000-4000-8000-000000000701','Review scope','Equipment','Test lab','A fictional test instrument for reporting.','owner',true,now()-interval '10 days');
insert into resourcehub_private.maintenance_windows(resource_id,starts_at,ends_at,note)
values ('00000000-0000-4000-8000-000000000731',now()-interval '48 hours',now()-interval '24 hours','One day closure');
insert into public.bookings(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
values ('00000000-0000-4000-8000-000000000711','00000000-0000-4000-8000-000000000731','00000000-0000-4000-8000-000000000723',
  '00000000-0000-4000-8000-000000000703',now()-interval '60 hours',now()-interval '59 hours','Research assignment in the lab','approved');
insert into public.notification_preferences(user_id,email_enabled,push_enabled)
values ('00000000-0000-4000-8000-000000000703',true,false);
insert into public.notifications(id,recipient_id,institution_id,title,body)
values ('00000000-0000-4000-8000-000000000741','00000000-0000-4000-8000-000000000703',
  '00000000-0000-4000-8000-000000000711','Waiting-list offer','Private message');
update public.notification_delivery_jobs set status='failed',created_at=now()-interval '10 minutes'
  where notification_id='00000000-0000-4000-8000-000000000741';
set local request.jwt.claims = '{"aal":"aal2","sub":"00000000-0000-4000-8000-000000000701"}';
set local role authenticated;
select set_config('test.campus_report',public.institution_observations('00000000-0000-4000-8000-000000000711',now()-interval '7 days',now())::text,true);
select is(round((current_setting('test.campus_report')::jsonb#>>'{assets,0,service}')::numeric,4),72::numeric,'Six serviceable days after maintenance');
select is((current_setting('test.campus_report')::jsonb#>>'{assets,0,uncollected}')::integer,1,'Past reservation without checkout counted separately');
select is((current_setting('test.campus_report')::jsonb#>>'{delivery,0,failed}')::integer,1,'Failed provider job reported');
select ok(current_setting('test.campus_report') not like '%Private message%' and
  current_setting('test.campus_report')::jsonb#>>'{assets,0,claims}' is null,'Private body and sparse cohorts suppressed');
reset role;
update public.bookings set status='in_use' where resource_id='00000000-0000-4000-8000-000000000731';
set constraints protect_open_loans_on_role_removal immediate;
select throws_ok($$delete from public.institution_membership_roles where membership_id='00000000-0000-4000-8000-000000000721' and role='resource_owner'$$,
  '23514','Resolve outstanding loans, inspections and repairs or transfer custody before removing the manager.',
  'Custody must transfer or close before a manager leaves');
select * from finish();
rollback;
