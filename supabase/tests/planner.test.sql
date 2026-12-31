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
create function pg_temp.plan_data() returns jsonb language sql as $$
 select jsonb_build_object('ids',jsonb_build_array('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
   'filters',jsonb_build_object('from',current_date+4,'until',current_date+4,'minutes',60,'travel',60,'after','10:00','before','11:30'))
$$;
select ok(not has_function_privilege('anon','public.session_planner(text,jsonb)','execute'),'Anonymous access denied');
select ok(not has_table_privilege('authenticated','resourcehub_private.planner_saved','select'),'No direct plan access');
set local role authenticated;
select pg_temp.identity(4);
select is(jsonb_array_length(public.session_planner('options','{}')->'resources'),2,'Authorized catalogue');
select is(public.session_planner('search',pg_temp.plan_data())->0->'times','["10:00","10:30"]'::jsonb,'Only full hour starts within the window');
select throws_ok($$select public.session_planner('search',jsonb_set(pg_temp.plan_data(),'{ids,1}',pg_temp.plan_data()->'ids'->0))$$,
 '22023','Choose distinct resources.','Duplicate rejected');
select set_config('test.kit',public.session_planner('save',pg_temp.plan_data()||'{"label":"Optics"}')#>>'{}',true);
select is(jsonb_array_length(public.session_planner('options','{}')->'saved'),1,'Can load kit');
select pg_temp.identity(2);
select is(jsonb_array_length(public.session_planner('options','{}')->'saved'),0,'Kits are personal');
select throws_ok($$select public.session_planner('remove',jsonb_build_object('id',current_setting('test.kit')))$$,
 '42501','Saved plan unavailable.','Cannot remove another kit');
select pg_temp.identity(4);
select set_config('test.session',(pg_temp.plan_data()||jsonb_build_object('token',gen_random_uuid(),'purpose','Optical assembly work',
 'terms',public.session_planner('search',pg_temp.plan_data())->0->'terms','day',current_date+4,'time','10:30'))::text,true);
select throws_ok($$select public.session_planner('reserve',jsonb_set(current_setting('test.session')::jsonb,'{terms,1,expected,hourly_rate}','1'))$$,
 'P0001','Plan changed. Search again.','Price changes invalidate every item');
select throws_ok($$select public.session_planner('reserve',jsonb_set(current_setting('test.session')::jsonb,'{day}',to_jsonb(current_date+5)))$$,
 'P0001','Plan changed. Search again.','Reservation must stay inside searched dates');
select set_config('test.tickets',public.session_planner('reserve',current_setting('test.session')::jsonb)::text,true);
select is(jsonb_array_length(current_setting('test.tickets')::jsonb),2,'One atomic submission books both resources');
select is(public.session_planner('reserve',current_setting('test.session')::jsonb),current_setting('test.tickets')::jsonb,'Submission retries return the same tickets');
select pg_temp.identity(2);
select is(public.session_planner('search',pg_temp.plan_data()),'[]'::jsonb,'Overlapping slots excluded');
select public.session_planner('watch',pg_temp.plan_data()||'{"label":"Morning"}');
reset role;
select is(resourcehub_private.notify_planner_matches(),0,'No notification until both resources are free');
update public.bookings set status='cancelled' where requester_user_id='10000000-0000-4000-8000-000000000004';
select is(resourcehub_private.notify_planner_matches(),1,'Availability sends one alert');
select is(resourcehub_private.notify_planner_matches(),0,'No repeated alerts');
select is((select count(*) from public.notifications where details->>'type'='planner_match' and recipient_id='10000000-0000-4000-8000-000000000002'),1::bigint,'Alert delivered to subscriber');
-- The learner also holds a booking on the other campus ending at 09:30.
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at)
select ('31000000-0000-4000-8000-00000000000'||n)::uuid,'20000000-0000-4000-8000-000000000001',
 ('10000000-0000-4000-8000-00000000000'||n)::uuid,'active',now(),now() from generate_series(2,3) n;
insert into public.institution_membership_roles(membership_id,role) values
 ('31000000-0000-4000-8000-000000000002','student'),('31000000-0000-4000-8000-000000000003','resource_owner');
insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,listed,hourly_rate)
 values ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',
 '31000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','Home scope','Lab','Main','Imaging instrument for home students.',true,50);
insert into public.bookings(resource_id,institution_id,requester_membership_id,requester_user_id,starts_at,ends_at,status,purpose)
 values ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',
 '31000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',
 (current_date+4+time '08:30') at time zone 'Asia/Kolkata',(current_date+4+time '09:30') at time zone 'Asia/Kolkata',
 'approved','Home lab preparation');
set local role authenticated;
select pg_temp.identity(2);
select is(public.session_planner('search',pg_temp.plan_data())->0->'times','["10:30"]'::jsonb,'Cross-campus gap applied with exact boundary accepted');
select is(public.session_planner('search',jsonb_set(pg_temp.plan_data(),'{filters,travel}','30'))->0->'times',
 '["10:00","10:30"]'::jsonb,'Shorter travel preference permits an earlier slot');
select throws_ok($$select public.session_planner('save',jsonb_set(pg_temp.plan_data(),'{ids,1}','"40000000-0000-4000-8000-000000000003"'))$$,
 '42501','Choose accessible resources on one campus.','Cross-campus simultaneous requests denied');
select * from finish();
rollback;
