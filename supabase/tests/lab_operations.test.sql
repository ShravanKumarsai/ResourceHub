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
insert into resourcehub_private.asset_rules(resource_id,asset_tag)
  select id,'Lab-'||right(id::text,1) from public.resources where institution_id='20000000-0000-4000-8000-000000000002';
update public.resources set approval_mode='automatic' where institution_id='20000000-0000-4000-8000-000000000002';
create function pg_temp.lab(action text,params jsonb default '{}',n int default 1) returns jsonb language sql as $$
  select public.lab_operations(action,params||jsonb_build_object('resource','40000000-0000-4000-8000-00000000000'||n))
$$;
create function pg_temp.times(days int) returns jsonb language sql as $$
 select jsonb_build_object('start',(current_date+days+time '10:00') at time zone 'Asia/Kolkata',
   'end',(current_date+days+time '11:00') at time zone 'Asia/Kolkata')
$$;
select ok(not has_function_privilege('anon','public.lab_operations(text,jsonb)','execute'),'No anonymous access');
select ok(not has_table_privilege('authenticated','resourcehub_private.lab_units','select'),'No direct table access');
set local role authenticated;
select pg_temp.identity(3);
select pg_temp.lab('settings',jsonb_build_object('pool','Benches','due',current_date+10,'turnaround',15,'grace',10),n)
  from generate_series(1,2) n;
select is(pg_temp.lab('dashboard')->>'supervised','true','Pooling requires supervised handover');
select throws_ok($$select pg_temp.lab('settings',jsonb_build_object('due',current_date+20))$$,'P0001','Submit inspection evidence to renew.','Manager cannot self-renew');
select pg_temp.lab('inspect',jsonb_build_object('next',current_date+30,'evidence','Service certificate #1001'));
select pg_temp.identity(2);
select set_config('test.review',pg_temp.lab('inspections','{"campus":"20000000-0000-4000-8000-000000000002"}')->0->>'id',true);
select pg_temp.identity(3);
select throws_ok($$select pg_temp.lab('approve',jsonb_build_object('id',current_setting('test.review')))$$,'42501','Independent administrator verification required.','Submitter cannot review inspection');
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.lab('approve',jsonb_build_object('id',current_setting('test.review')))$$,'42501','Independent administrator verification required.','Reviewer must have MFA');
select pg_temp.identity(2);
select pg_temp.lab('approve',jsonb_build_object('id',current_setting('test.review')));
select pg_temp.identity(4);
select is(pg_temp.lab('options')->>'due',(current_date+30)::text,'Independent review renews first unit only');
select throws_ok($$select pg_temp.lab('dashboard')$$,'42501','Manager access required.','Student cannot inspect attendance');
select is(jsonb_array_length(pg_temp.lab('quote',pg_temp.times(12))),1,'Expired calibration filters individual units');
select is(jsonb_array_length(pg_temp.lab('quote',pg_temp.times(3))),2,'Two interchangeable units are available');
select set_config('test.request',(pg_temp.times(3)||jsonb_build_object('purpose','Measure stress on both samples',
  'items',(select jsonb_agg(v||jsonb_build_object('key',gen_random_uuid())) from jsonb_array_elements(pg_temp.lab('quote',pg_temp.times(3))) v)))::text,true);
select throws_ok($$select pg_temp.lab('reserve',jsonb_set(current_setting('test.request')::jsonb,'{items,1,rate}','0'))$$,
  'P0001','Pool changed. Review availability again.','A stale price cancels the batch');
select is(jsonb_array_length(pg_temp.lab('reserve',current_setting('test.request')::jsonb)),2,'Batch books both units');
select is(pg_temp.lab('quote',pg_temp.times(3)),'[]'::jsonb,'No duplicate allocation');
select is(pg_temp.lab('quote',pg_temp.times(3)||jsonb_build_object('start',(current_date+3+time '11:00') at time zone 'Asia/Kolkata',
  'end',(current_date+3+time '12:00') at time zone 'Asia/Kolkata')),'[]'::jsonb,'Turnaround enforced on adjacent slots');
select ok(jsonb_array_length(pg_temp.lab('month',jsonb_build_object('month',current_date+3)))>0,'Month schedule aggregates upcoming days');
reset role;
insert into public.bookings(id,resource_id,institution_id,requester_user_id,requester_membership_id,starts_at,ends_at,status,purpose)
values('50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',
 '10000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000004',now()-interval '3 minutes',now()+interval '90 minutes','approved','Sample no-show booking');
set local role authenticated;
select pg_temp.identity(3);
select throws_ok($$select pg_temp.lab('no_show','{"booking":"50000000-0000-4000-8000-000000000001"}')$$,'P0001',
 'Recheck the collection status and grace period.','Grace period is protected');
reset role;
update public.bookings set starts_at=now()-interval '20 minutes' where id='50000000-0000-4000-8000-000000000001';
insert into public.waiting_list_entries(resource_id,institution_id,requester_membership_id,requester_user_id,starts_at,ends_at,status)
select resource_id,institution_id,'30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',starts_at,ends_at,'waiting'
 from public.bookings where id='50000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.identity(3);
select pg_temp.lab('no_show','{"booking":"50000000-0000-4000-8000-000000000001"}');
select is(jsonb_array_length(pg_temp.lab('dashboard')->'late'),0,'Released session removed from attendance list');
select is(jsonb_array_length(pg_temp.lab('dashboard')->'offers'),1,'Remaining complete steps offered to eligible waitlist');
select pg_temp.identity(4);
select is(jsonb_array_length(pg_temp.lab('absences')),1,'Borrower sees an appeal deadline');
select pg_temp.lab('appeal','{"booking":"50000000-0000-4000-8000-000000000001","evidence":"I checked in at another desk."}');
select throws_ok($$select pg_temp.lab('appeal','{"booking":"50000000-0000-4000-8000-000000000001","evidence":"Repeat submission."}')$$,'42501','Appeal unavailable.','Only one appeal');
select * from finish();
rollback;
