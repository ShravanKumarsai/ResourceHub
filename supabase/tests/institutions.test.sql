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
update resourcehub_private.campus_profiles set departments=array['Physics','Law'] where institution_id='20000000-0000-4000-8000-000000000001';
insert into auth.sso_providers(id,resource_id,created_at,updated_at) values ('90000000-0000-4000-8000-000000000001','rh-test-provider',now(),now());
insert into auth.sso_domains(id,sso_provider_id,domain,created_at,updated_at)
values(gen_random_uuid(),'90000000-0000-4000-8000-000000000001','college.example',now(),now());
create function pg_temp.payload() returns jsonb language sql as $$
 select '{"institution_id":"20000000-0000-4000-8000-000000000001","department":"Physics"}'::jsonb
$$;
set local role anon;
select ok(public.campus_sso('COLLEGE.EXAMPLE'),'Verified SSO domain');
select ok(not public.campus_sso('invalid.example'),'Ignore unknown domains');
select ok(not public.campus_sso('college.example','sso:00000000-0000-4000-8000-000000000000'),'Reject mismatched provider');
select ok(public.campus_sso('college.example','sso:90000000-0000-4000-8000-000000000001'),'Verified provider and domain');
select throws_ok($$select public.semester('read',pg_temp.payload())$$,'42501',null,'No anonymous roster access');
set local role authenticated;
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.semester('preview',pg_temp.payload())$$,'42501',null,'Require MFA');
select pg_temp.identity(2);
select throws_ok($$select public.semester('read',pg_temp.payload())$$,'42501',null,'No cross-campus access');
select pg_temp.identity(1);
select is(public.semester('read',pg_temp.payload())->'sso','true'::jsonb,'SSO status in campus setup');
select throws_ok($$select public.semester('policy',pg_temp.payload()||'{"department":"Unknown","max_days":30,"require_roster":true}')$$,'P0001',null,'Reject unknown departments');
select is(public.semester('policy',pg_temp.payload()||'{"max_days":5,"require_roster":true}'),'true'::jsonb,'Set short approval window');
select public.campus_access('roster',pg_temp.payload()||jsonb_build_object(
 'rows',jsonb_build_array(jsonb_build_object('email','applicant4@network.test','student_id','S4','department','Physics','valid_until',current_date+90))));
select pg_temp.identity(4);
select set_config('test.id',public.case_workflow('apply',pg_temp.payload()||jsonb_build_object('kind','student','valid_until',current_date+10,
 'details',jsonb_build_object('student_id','S4','department','Physics','year','2')) )#>>'{}',true);
select pg_temp.identity(1);
create function pg_temp.approve() returns jsonb language sql as $$
 select public.campus_access('review',pg_temp.payload()||jsonb_build_object('id',current_setting('test.id'),'decision','approve','note','Enrollment validated.'))
$$;
select throws_ok($$select pg_temp.approve()$$,'P0001','Exceeds department approval period.','Department rules apply to individual approvals');
select public.semester('policy',pg_temp.payload()||'{"max_days":120,"require_roster":true}');
select lives_ok($$select pg_temp.approve()$$,'Eligible enrollment approved');
select is(jsonb_array_length(public.semester('preview',pg_temp.payload()||'{"department":"Law"}')),0,'No other department rows');
select is(jsonb_array_length(public.semester('preview',pg_temp.payload()||'{"q":"s4"}')),1,'Filter matching roster');
select set_config('test.rows',public.semester('preview',pg_temp.payload())::text,true);
create function pg_temp.change(mode text, days integer) returns jsonb language sql as $$
 select public.semester(mode,pg_temp.payload()||jsonb_build_object('rows',current_setting('test.rows')::jsonb,'until',current_date+days,'confirm',mode))
$$;
select throws_ok($$select pg_temp.change('renew',95)$$,'P0001','Update the verified roster before extending beyond its end date.','Roster expiry is a hard bound');
select is(pg_temp.change('renew',60),'1'::jsonb,'Renew one matched enrollment');
select throws_ok($$select pg_temp.change('graduate',0)$$,'P0001','Enrollment changed. Preview the list again.','Reject stale preview');
select set_config('test.rows',public.semester('preview',pg_temp.payload())::text,true);
reset role;
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at) values
 ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','active',now(),now());
insert into public.institution_membership_roles(membership_id,role) values ('30000000-0000-4000-8000-000000000005','resource_owner');
insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,listed,hourly_rate)
values ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000003','Semiconductor trainer','Lab','Main','Test equipment in the campus lab.',true,0);
set local role authenticated;
select pg_temp.identity(4);
select set_config('test.booking', public.request_resource_booking('40000000-0000-4000-8000-000000000003',
    (current_date+4+time '10:00') at time zone 'Asia/Kolkata',
    (current_date+4+time '11:00') at time zone 'Asia/Kolkata','Campus training workshop',gen_random_uuid())::text,true);
select pg_temp.identity(1);
select is(public.semester('preview',pg_temp.payload())#>>'{0,busy}','true','Warn about an open booking');
select throws_ok($$select pg_temp.change('graduate',0)$$,'P0001','Resolve open bookings before graduation.','Booking added after preview blocks graduation');
reset role;
update public.bookings set status='cancelled',cancelled_at=now() where id=current_setting('test.booking')::uuid;
set local role authenticated;
select is(pg_temp.change('graduate',0),'1'::jsonb,'Graduate one matched enrollment');
select is(jsonb_array_length(public.semester('preview',pg_temp.payload())),0,'Graduate removed from active preview');
select is(jsonb_array_length(public.semester('read',pg_temp.payload())->'history'),4,'Policies, renewals and graduation audited');
reset role;
select ok(not resourcehub_private.enrolled('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001',current_date),'Graduation terminates booking access');
select * from finish();
rollback;
