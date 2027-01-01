-- Two independent universities, one student, two reviewers and a manager.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select ('10000000-0000-4000-8000-00000000000'||n)::uuid,'authenticated','authenticated',
  'applicant'||n||'@network.test',now(),'{}','{}',now(),now() from generate_series(1,4) n;
insert into public.institutions(id,name,slug) values
 ('20000000-0000-4000-8000-000000000001','Home university','access-home'),
 ('20000000-0000-4000-8000-000000000002','Host university','access-host');
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at)
select ('30000000-0000-4000-8000-00000000000'||n)::uuid,
 ('20000000-0000-4000-8000-00000000000'||least(n,2))::uuid,
 ('10000000-0000-4000-8000-00000000000'||n)::uuid,'active',now(),now() from generate_series(1,3) n;
insert into public.institution_membership_roles(membership_id,role)
select ('30000000-0000-4000-8000-00000000000'||n)::uuid,case n when 3 then 'resource_owner' else 'institution_admin' end
from generate_series(1,3) n;
insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,listed,hourly_rate)
select ('40000000-0000-4000-8000-00000000000'||n)::uuid,'20000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','Visitor instrument '||n,'Lab','Main','Shared instrument for visiting students.',true,50
from generate_series(1,2) n;
insert into resourcehub_private.campus_profiles(institution_id,domain) values ('20000000-0000-4000-8000-000000000001','college.example');
create function pg_temp.identity(n int, assurance text default 'aal2') returns void language plpgsql as $$
declare who text:='10000000-0000-4000-8000-00000000000'||n;
begin
 perform set_config('request.jwt.claim.sub',who,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',who,'role','authenticated','aal',assurance)::text,true);
end $$;
insert into resourcehub_private.pilot_operators values('10000000-0000-4000-8000-000000000001',now()+interval '1 day');
insert into resourcehub_private.access_applications(id,user_id,institution_id,kind,email,valid_from,valid_until,details,document_path)
values('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','student',
 'applicant4@network.test',current_date,current_date+10,'{"department":"Physics","student_id":"S4"}',
 '10000000-0000-4000-8000-000000000004/50000000-0000-4000-8000-000000000001.pdf');
insert into storage.objects(id,bucket_id,name,version) select id,'access-evidence',document_path,'1' from resourcehub_private.access_applications where email='applicant4@network.test';
insert into storage.objects(id,bucket_id,name,version,created_at)
values('50000000-0000-4000-8000-000000000003','access-evidence',
  '10000000-0000-4000-8000-000000000004/50000000-0000-4000-8000-000000000003.pdf','1',now()-interval '8 days');
insert into auth.sessions(id,user_id,created_at,updated_at)
values('80000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000004',now(),now());
set local role authenticated;
select pg_temp.identity(4);
select set_config('request.jwt.claims',(auth.jwt()||'{"session_id":"80000000-0000-4000-8000-000000000007"}'::jsonb)::text,true);
select is((select count(*) from storage.objects where bucket_id='access-evidence'
  and id in ('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003')),0::bigint,
  'Neither a submitted nor an orphaned PDF can be read before scanning');
select set_config('test.project',public.research_hub('create','{"name":"Imaging","proposal":"Study surface patterns of polymers","budget":500}')#>>'{}',true);
create function pg_temp.project(op text, data jsonb default '{}') returns jsonb language sql as $$
  select public.research_hub(op,data||jsonb_build_object('id',current_setting('test.project')))
$$;
select is(pg_temp.project('profile','{"affiliation":"University X","orcid":"0000-0002-1825-0097"}'),'true'::jsonb,'Profile saved');
select is(pg_temp.project('prefill')->>'project','Imaging','Can reuse the proposal');
select is(pg_temp.project('invite','{"email":"applicant3@network.test","capacity":"supervisor"}'),'true'::jsonb,'Supervisor invited');
select is(pg_temp.project('cost','{"amount":75,"label":"Sample","key":"60000000-0000-4000-8000-000000000001"}'),'true'::jsonb,'Consumables saved');
select throws_ok($$select pg_temp.project('cost','{"amount":75,"label":"Sample","key":"60000000-0000-4000-8000-000000000001"}')$$,'23505',null,'No duplicate charge');
select is((pg_temp.project('detail')->>'adjustments')::numeric,75::numeric,'One adjustment');
select ok(not (pg_temp.project('export')#>'{applications,0}' ? 'document_path'),'Export excludes evidence paths');
select is(public.research_hub('budgets','{}')#>>'{0,remaining}','425.00','Budget excludes the single recorded adjustment');
select is(pg_temp.project('statement')->>'name','Imaging','Statement available to lead');
select pg_temp.identity(3);
select throws_ok($$select pg_temp.project('detail')$$,'42501',null,'Pending recipient cannot read statement');
select set_config('test.invite',pg_temp.project('mine')#>>'{requests,0,id}',true);
select pg_temp.identity(3,'aal1');
select throws_ok($$select public.research_hub('respond',jsonb_build_object('id',current_setting('test.invite'),'decision','accepted'))$$,'P0001',null,'No sponsorship without MFA');
select pg_temp.identity(3);
select is(public.research_hub('respond',jsonb_build_object('id',current_setting('test.invite'),'decision','accepted')),'true'::jsonb,'Accept only own invitation');
select is(pg_temp.project('detail')->>'name','Imaging','Member can view project');
select throws_ok($$select pg_temp.project('budget','{"budget":5000}')$$,'42501',null,'Member cannot edit funding');
select pg_temp.identity(4);
select pg_temp.project('revoke',jsonb_build_object('invite',current_setting('test.invite')));
select pg_temp.identity(3);
select throws_ok($$select pg_temp.project('detail')$$,'42501',null,'Revocation is effective immediately');
create function pg_temp.pilot(op text,data jsonb default '{}') returns jsonb language sql as $$
  select public.pilot_admin(op,'{"campus":"20000000-0000-4000-8000-000000000002","id":"50000000-0000-4000-8000-000000000001","reason":"Verified by registrar"}'::jsonb||data)
$$;
select throws_ok($$select pg_temp.pilot('readiness')$$,'42501',null,'Manager cannot view admin readiness');
select pg_temp.identity(1,'aal1');
select throws_ok($$select pg_temp.pilot('queue')$$,'42501',null,'MFA required for operator');
select pg_temp.identity(1);
select lives_ok($$select pg_temp.pilot('queue')$$,'Authorized operator can see verification queue');
select is(pg_temp.pilot('domain','{"id":"20000000-0000-4000-8000-000000000002","domain":"campus.example","checked":"yes"}'),'true'::jsonb,'Independent domain registration');
select throws_ok($$select pg_temp.pilot('domain','{"id":"20000000-0000-4000-8000-000000000001","domain":"campus.example","checked":"yes"}')$$,'P0001','Independent operator required.','No self verification');
select pg_temp.identity(2);
select throws_ok($$select pg_temp.pilot('queue')$$,'42501',null,'Campus admin cannot create universities');
select is(pg_temp.pilot('readiness')->>'domain','campus.example','Host sees domain');
select pg_temp.pilot('delegate',jsonb_build_object('email','applicant3@network.test','department','Physics','begins',current_date-1,'ends',current_date+1));
select set_config('test.delegate',pg_temp.pilot('readiness')#>>'{delegates,0,id}',true);
select pg_temp.identity(3);
select is(jsonb_array_length(pg_temp.pilot('assignments')),1,'Only matching department');
select is(pg_temp.pilot('recommend'),'true'::jsonb,'Advisory recommendation recorded');
select pg_temp.identity(2);
select pg_temp.pilot('revoke',jsonb_build_object('id',current_setting('test.delegate')));
select pg_temp.identity(3);
select throws_ok($$select pg_temp.pilot('recommend')$$,'P0001',null,'Removed reviewer cannot recommend');
select pg_temp.identity(2);
select throws_ok($$select pg_temp.pilot('document')$$,'P0002',null,'Unreadable before scan');
select throws_ok($$select public.scan_evidence('pending','{}')$$,'42501',null,'Browser cannot supply verdict');
set local role service_role;
select lives_ok($$select public.scan_evidence('pending','{}')$$,'Worker can retrieve pending objects');
select is(public.scan_evidence('verdict','{"id":"50000000-0000-4000-8000-000000000001","generation":"bad","clean":true}'),'false'::jsonb,'Reject stale generation');
select is(public.scan_evidence('verdict','{"id":"50000000-0000-4000-8000-000000000001","generation":"1","clean":true}'),'true'::jsonb,'Exact generation scanned');
select is(public.scan_evidence('verdict','{"id":"50000000-0000-4000-8000-000000000001","generation":"1","clean":false}'),'false'::jsonb,'Duplicate worker cannot overwrite a verdict');
select is(public.scan_evidence('verdict','{"id":"50000000-0000-4000-8000-000000000003","generation":"1","clean":true}'),'true'::jsonb,'Scan unattached fixture');
select ok(public.scan_evidence('retention','{}') @> '[{"id":"50000000-0000-4000-8000-000000000003","orphan":true}]'::jsonb,'Inventory includes old orphan without deleting it');
set local role authenticated;
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.pilot('document')$$,'42501',null,'Clean file still requires MFA');
select pg_temp.identity(2);
select is(pg_temp.pilot('document')#>>'{}','10000000-0000-4000-8000-000000000004/50000000-0000-4000-8000-000000000001.pdf',
  'Verified reviewer receives the authorized path for server-side signing');
select is((select count(*) from storage.objects where bucket_id='access-evidence' and id='50000000-0000-4000-8000-000000000001'),0::bigint,
  'Authorization never gives the reviewer direct Storage signing privileges');
select pg_temp.identity(4);
select is((select count(*) from storage.objects where bucket_id='access-evidence' and id='50000000-0000-4000-8000-000000000001'),1::bigint,'Applicant can download own scanned PDF');
select is((select count(*) from storage.objects where bucket_id='access-evidence' and id='50000000-0000-4000-8000-000000000003'),0::bigint,'No direct read of orphaned even after a clean verdict');
select pg_temp.identity(2);
select is(pg_temp.pilot('hold'),'true'::jsonb,'Hold dispute evidence');
select pg_temp.identity(1);
select throws_ok($$select pg_temp.pilot('document')$$,'42501',null,'Other campus cannot read');
reset role;
select is((select count(*) from resourcehub_private.pilot_history where action='document' and target='50000000-0000-4000-8000-000000000001'),1::bigint,'One successful authorization recorded');
-- A new object generation is quarantined until separately scanned.
update storage.objects set version='2' where id='50000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.identity(2);
select throws_ok($$select pg_temp.pilot('document')$$,'P0002',null,'Previously clean verdict cannot release different bytes');
set local role service_role;
select is(public.scan_evidence('verdict','{"id":"50000000-0000-4000-8000-000000000001","generation":"2","clean":false}'),'true'::jsonb,'New generation can receive its own verdict');
select is(public.scan_evidence('verdict','{"id":"50000000-0000-4000-8000-000000000001","generation":"2","clean":true}'),'false'::jsonb,'Rejected evidence cannot be cleared by a second verdict');
set local role authenticated;
select pg_temp.identity(2);
select throws_ok($$select pg_temp.pilot('document')$$,'P0002',null,'No review link for quarantined object');
select pg_temp.identity(4);
select is((select count(*) from storage.objects where bucket_id='access-evidence' and id='50000000-0000-4000-8000-000000000001'),0::bigint,'Applicant cannot sign a rejected file');
reset role;
update resourcehub_private.access_applications set document_path=null where id='50000000-0000-4000-8000-000000000001';
update storage.objects set created_at=now()-interval '8 days' where id='50000000-0000-4000-8000-000000000001';
select is(resourcehub_private.access_file('10000000-0000-4000-8000-000000000004/50000000-0000-4000-8000-000000000001.pdf',true),false,'Owner cannot delete orphan after replacement');
select ok(not (public.scan_evidence('retention','{}') @> '[{"id":"50000000-0000-4000-8000-000000000001"}]'::jsonb),
  'A hold survives a new scan and replacement, even after the retention period');
-- A booking over budget must roll back until the borrower explicitly accepts.
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at) values
 ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004','active',now(),now());
insert into public.institution_membership_roles(membership_id,role) values('30000000-0000-4000-8000-000000000004','student');
set local role authenticated;
select pg_temp.identity(4);
select pg_temp.project('budget','{"budget":100}');
select set_config('test.budget_request',jsonb_build_object(
  'resource','40000000-0000-4000-8000-000000000001','starts',(current_date+2+time '10:00') at time zone 'Asia/Kolkata',
  'ends',(current_date+2+time '11:00') at time zone 'Asia/Kolkata','purpose','Research a surface with the imaging equipment',
  'project_id',current_setting('test.project'),'keys',array[gen_random_uuid()],
  'expected','[{"kind":"student","hourly_rate":50,"project":null}]'::jsonb)::text,true);
select throws_ok($$select public.booking_pilot('book',current_setting('test.budget_request')::jsonb)$$,
  'P0001','Review the budget warning before linking this booking.','Cap requires explicit consent');
select is((select count(*) from public.bookings where requester_user_id=auth.uid()),0::bigint,'No partial booking');
select lives_ok($$select public.booking_pilot('book',current_setting('test.budget_request')::jsonb||'{"over_budget":"yes"}')$$,'Accept project overrun');
select is((pg_temp.project('statement')->>'planned')::numeric,50::numeric,'Planning statement uses the accepted rate');
select public.cancel_resource_booking((pg_temp.project('statement')#>>'{sessions,0,id}')::uuid);
select is((pg_temp.project('statement')->>'planned')::numeric,0::numeric,'Cancellation releases the estimate');
reset role;
insert into resourcehub_private.access_applications(id,user_id,kind,email,valid_from,valid_until,details) values
 ('50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004','institution','applicant4@network.test',
  current_date,current_date+90,'{"domain":"network.test","name":"Independent college","website":"https://network.test"}');
set local role authenticated;
select pg_temp.identity(1);
select throws_ok($$select pg_temp.pilot('verify','{"id":"50000000-0000-4000-8000-000000000002","domain":"other.test","checked":"yes","slug":"independent-college"}')$$,
  'P0001','Domain mismatch.','Operator cannot substitute a different email domain');
select is(pg_temp.pilot('verify','{"id":"50000000-0000-4000-8000-000000000002","domain":"network.test","checked":"yes","slug":"independent-college"}'),
  'true'::jsonb,'Independent operator verifies the approved campus');
reset role;
select ok(exists(select from public.institutions i join public.institution_memberships m on m.institution_id=i.id join public.institution_membership_roles r on r.membership_id=m.id
  where i.slug='independent-college' and i.staff_mfa_required and r.role='institution_admin' and m.user_id='10000000-0000-4000-8000-000000000004'),'New admin is subject to mandatory MFA');
select * from finish();
rollback;
