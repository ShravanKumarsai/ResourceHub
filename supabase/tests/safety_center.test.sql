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
select ok(not has_function_privilege('anon','public.safety_center(text,jsonb)','execute'),'Anonymous visitors cannot access sessions');
select ok(not has_table_privilege('authenticated','resourcehub_private.research_consent','select'),'Consent cannot be read directly');
insert into auth.sessions(id,user_id,created_at,updated_at) values
 ('80000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004',now(),now()),
 ('80000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004',now(),now()),
 ('80000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002',now(),now());
set local role authenticated;
select pg_temp.identity(4);
select set_config('request.jwt.claims',(auth.jwt()||'{"session_id":"80000000-0000-4000-8000-000000000001"}'::jsonb)::text,true);
select is(public.safety_center('recent','{}'),'true'::jsonb,'New session is fresh');
select lives_ok($$select public.research_hub('export','{}')$$,'New session can export');
reset role;
update auth.sessions set created_at=now()-interval '1 hour' where id='80000000-0000-4000-8000-000000000001';
set local role authenticated;
select is(public.safety_center('recent','{}'),'false'::jsonb,'Refresh time cannot substitute for recent sign-in');
select throws_ok($$select public.research_hub('export','{}')$$,'42501',null,'The export RPC also requires a recent session');
select throws_ok($$select public.safety_center('revoke','{"id":"80000000-0000-4000-8000-000000000002"}')$$,'42501',null,'Old session cannot revoke another');
reset role;
update auth.sessions set created_at=now() where id='80000000-0000-4000-8000-000000000001';
set local role authenticated;
select is(jsonb_array_length(public.safety_center('mine','{}')->'sessions'),2,'Only own sessions listed');
select throws_ok($$select public.safety_center('revoke','{"id":"80000000-0000-4000-8000-000000000001"}')$$,'42501',null,'Cannot revoke current session');
select throws_ok($$select public.safety_center('revoke','{"id":"80000000-0000-4000-8000-000000000003"}')$$,'42501',null,'Cannot revoke another person’s session');
select is(public.safety_center('revoke','{"id":"80000000-0000-4000-8000-000000000002"}'),'true'::jsonb,'Device revoked');
select is(jsonb_array_length(public.safety_center('mine','{}')->'sessions'),1,'Revoked device removed');
select is(public.safety_center('consent','{"allowed":false}'),'true'::jsonb,'User declines contact');
select is(public.safety_center('consent','{"allowed":false}'),'true'::jsonb,'Retry safe');
select is(jsonb_array_length(public.safety_center('mine','{}')->'preferences'),1,'Duplicate preference suppressed');
select is(public.safety_center('consent','{"allowed":true}'),'true'::jsonb,'User changes contact choice');
select is(jsonb_array_length(public.safety_center('mine','{}')->'preferences'),2,'History retained');
select pg_temp.identity(2);
select is(jsonb_array_length(public.safety_center('mine','{}')->'preferences'),0,'Preferences private');
select throws_ok($$select public.safety_center('operator','{}')$$,'42501',null,'Campus admin has no global access');
select throws_ok($$select public.safety_center('dispute','{"id":"50000000-0000-4000-8000-000000000001","note":"Please check the decision."}')$$,'42501',null,'Cannot dispute another applicant’s case');
select pg_temp.identity(4);
select is(public.safety_center('dispute','{"id":"50000000-0000-4000-8000-000000000001","note":"Please check the decision."}'),'true'::jsonb,'Own dispute opened');
select set_config('test.dispute',public.safety_center('mine','{}')#>>'{disputes,0,id}',true);
reset role;
set local role service_role;
select ok(not (public.scan_evidence('retention','{}') @> '[{"id":"50000000-0000-4000-8000-000000000003"}]'::jsonb),'Hold includes old orphaned evidence');
select ok(public.scan_evidence('pending','{}') is not null,'Scanner reads queue');
reset role;
set local role authenticated;
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.safety_center('operator','{}')$$,'42501',null,'Operator must use MFA');
select pg_temp.identity(1);
select ok(public.safety_center('operator','{}')#>>'{scanner,polled}' is not null,'Heartbeat recorded');
select is(public.safety_center('resolve',jsonb_build_object('id',current_setting('test.dispute'),'note','We independently reviewed this decision.')),'true'::jsonb,'Independent operator resolves');
reset role;
set local role service_role;
select ok(public.scan_evidence('retention','{}') @> '[{"id":"50000000-0000-4000-8000-000000000003"}]'::jsonb,'Retention review resumes');
reset role;
-- A learner with verified TOTP must complete the challenge on direct calls too.
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values ('80000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000004','totp','verified',now(),now());
set local role authenticated;
select pg_temp.identity(4,'aal1');
select throws_ok($$select public.case_workflow('mine','{}')$$,'42501',null,'Enrolled learner needs MFA for applications');
select throws_ok($$select public.safety_desk('list','{}')$$,'42501',null,'Enrolled learner needs MFA for training');
select pg_temp.identity(4,'aal2');
select lives_ok($$select public.case_workflow('mine','{}')$$,'Verified learner can open applications');
select lives_ok($$select public.safety_desk('list','{}')$$,'Verified learner can open training');
reset role;
select * from finish();
rollback;
