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
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at) values
 ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004','active',now(),now());
insert into public.institution_membership_roles(membership_id,role) values
 ('30000000-0000-4000-8000-000000000004','student'),('30000000-0000-4000-8000-000000000002','student');
-- Recorded loan hours trigger the same disruption workflow as a repair.
insert into public.bookings(id,institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status,booked_rate)
select ('50000000-0000-4000-8000-00000000000'||n)::uuid,'20000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004',
 now()+make_interval(days=>n*2-3),now()+make_interval(days=>n*2-3,hours=>2),'Shared equipment for training.',
 case n when 1 then 'completed' else 'approved' end,50 from generate_series(1,2)n;
insert into public.condition_reports(id,booking_id,phase,rating,checklist,recorded_by)
select ('60000000-0000-4000-8000-00000000000'||n)::uuid,'50000000-0000-4000-8000-000000000001',
  case n when 1 then 'check_out' else 'check_in' end,'good',array['Checked'],'10000000-0000-4000-8000-000000000004'
  from generate_series(1,2)n;
insert into public.handover_records(booking_id,institution_id,resource_id,student_user_id,check_out_report_id,
 check_in_report_id,checked_out_at,checked_in_at,check_in_deadline,returned_on_time,return_confirmed_at,return_confirmed_by,
 return_rating,return_notes)
select id,institution_id,resource_id,requester_user_id,'60000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000002',starts_at,ends_at,ends_at,true,ends_at,'10000000-0000-4000-8000-000000000003',
 'good','Ready to return.' from public.bookings where id='50000000-0000-4000-8000-000000000001';
insert into resourcehub_private.pilot_operators values('10000000-0000-4000-8000-000000000001',now()+interval '1 day');
insert into auth.sessions(id,user_id,created_at,updated_at)
select ('90000000-0000-4000-8000-00000000000'||n)::uuid,'10000000-0000-4000-8000-000000000004'::uuid,now(),now()
from generate_series(1,2)n;
insert into storage.objects(id,bucket_id,name,version,created_at)
values('50000000-0000-4000-8000-000000000003','access-evidence',
  '10000000-0000-4000-8000-000000000004/50000000-0000-4000-8000-000000000003.pdf','1',now()-interval '8 days');
create function pg_temp.ledger(op text, fields jsonb default '{}') returns jsonb language sql as $$
 select public.project_ledger(op,jsonb_build_object('project',current_setting('test.project'),'campus','20000000-0000-4000-8000-000000000002')||fields)
$$;
set local role authenticated;
select pg_temp.identity(4);
select set_config('request.jwt.claims',(auth.jwt()||'{"session_id":"90000000-0000-4000-8000-000000000001"}')::text,true);
select is(jsonb_array_length(public.safety_center('account','{}')->'devices'),2,'Only my sessions');
select throws_ok($$select public.safety_center('revoke','{"id":"90000000-0000-4000-8000-000000000001"}')$$,'42501',null,'Cannot revoke current device');
select is(public.safety_center('revoke','{"id":"90000000-0000-4000-8000-000000000002"}'),'true'::jsonb,'Revoked second device');
select is(jsonb_array_length(public.safety_center('account','{}')->'devices'),1,'Only one remaining');
select is(public.safety_center('consent','{"decision":"no"}'),'true'::jsonb,'Consent recorded');
select is(public.safety_center('account','{}')#>>'{history,0,decision}','false','Consent history');
select is(public.safety_center('dispute','{"campus":"20000000-0000-4000-8000-000000000002","note":"Review my application decision."}'),'true'::jsonb,'Hold created');
select throws_ok($$select public.safety_center('network','{}')$$,'42501',null,'No student network statistics');
select is(jsonb_array_length(public.safety_center('find','{"q":"approved"}')),1,'Find own reservation');
select set_config('test.project',public.research_hub('create','{"name":"Imaging","proposal":"Study surface patterns of polymers","budget":500}')#>>'{}',true);
select is(public.research_hub('link',jsonb_build_object('id',current_setting('test.project'),'booking','50000000-0000-4000-8000-000000000001')),'true'::jsonb,'Completed session shared');
select is(pg_temp.ledger('entry','{"kind":"experiment","summary":"Microscope training","date":"2027-05-12"}'),'true'::jsonb,'Plan experiment');
select throws_ok($$select pg_temp.ledger('entry','{"kind":"publication","summary":"Paper","date":"2027-05-12","booking":"50000000-0000-4000-8000-000000000002"}')$$,'42501',null,'Cannot link unrelated session');
select is(pg_temp.ledger('entry','{"kind":"publication","summary":"Paper","date":"2027-05-12","booking":"50000000-0000-4000-8000-000000000001"}'),'true'::jsonb,'Publish project result');
select is(pg_temp.ledger('fund','{"centre":"LAB01","allocation":125}'),'true'::jsonb,'Grant allocated');
select is(pg_temp.ledger('submit',jsonb_build_object('fund',pg_temp.ledger('read')#>>'{funds,0,id}','booking','50000000-0000-4000-8000-000000000001','amount',1)),'true'::jsonb,'Computed invoice');
select is((pg_temp.ledger('read')#>>'{funds,0,committed}')::numeric,100::numeric,'Server computes usage from rate and custody');
select set_config('test.invoice',pg_temp.ledger('read')#>>'{invoices,0,id}',true);
select throws_ok($$select pg_temp.ledger('finance')$$,'42501',null,'Students cannot approve');
select throws_ok($$select pg_temp.ledger('supervise')$$,'42501',null,'Students cannot open faculty view');
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.ledger('finance')$$,'42501',null,'Admin finance needs MFA');
select pg_temp.identity(2);
select throws_ok($$select pg_temp.ledger('read')$$,'42501',null,'Finance has no project access');
select is(jsonb_array_length(public.safety_center('find','{"q":"approved"}')),0,'No cross-user reservation search');
select is(jsonb_array_length(pg_temp.ledger('finance')),1,'Campus can see charge');
select is(pg_temp.ledger('approve',jsonb_build_object('id',current_setting('test.invoice'))),'true'::jsonb,'Campus approves');
select is(pg_temp.ledger('settle',jsonb_build_object('id',current_setting('test.invoice'),'receipt','BANK-1234')),'true'::jsonb,'Campus settles');
select throws_ok($$select pg_temp.ledger('settle',jsonb_build_object('id',current_setting('test.invoice'),'receipt','BANK-1234'))$$,'P0001',null,'Duplicate settlement rejected');
select is(public.campus_impact('20000000-0000-4000-8000-000000000002',30)->>'projects','1','One linked project');
select is((public.campus_impact('20000000-0000-4000-8000-000000000002',30)->>'hours')::numeric,2::numeric,'Two hours in custody');
select throws_ok($$select public.campus_impact('20000000-0000-4000-8000-000000000001',30)$$,'42501',null,'Campus boundary');
select pg_temp.identity(4);
select is((pg_temp.ledger('read')#>>'{funds,0,spent}')::numeric,100::numeric,'Settlement included exactly once');
set local role service_role;
select is(jsonb_array_length(public.scan_evidence('pending','{}')),1,'Service checks queue');
select is(jsonb_array_length(public.scan_evidence('retention','{}')),0,'Dispute blocks orphan review');
set local role authenticated;
select pg_temp.identity(1);
select ok(public.safety_center('network','{}')#>>'{scanner,polled}' is not null,'Operator sees queue heartbeat');
select is(public.safety_center('network','{}')#>>'{scanner,pending}','1','Monitor pending scan');
select is(public.safety_center('resolve',jsonb_build_object('id',public.safety_center('network','{}')#>>'{disputes,0,id}','note','Registrar has completed review.')),'true'::jsonb,'Operator resolves');
set local role service_role;
select is(jsonb_array_length(public.scan_evidence('retention','{}')),1,'Eligible for review after hold release');
select * from finish();
rollback;
