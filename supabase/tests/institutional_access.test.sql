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
select ok(not has_function_privilege('authenticated','resourcehub_private.verify_university(uuid,text,text,text)','execute'),'No self-service operator access');
set local role anon;
select lives_ok($$select public.campus_access('directory','{}')$$,'Directory can be browsed before signing in');
select throws_ok($$select public.campus_access('mine','{}')$$,'P0001','Sign in to continue.','Anonymous requests cannot read applicant data');
set local role authenticated;
select pg_temp.identity(4);
create function pg_temp.enroll() returns jsonb language sql as $$
 select public.campus_access('apply',jsonb_build_object('kind','student','institution_id','20000000-0000-4000-8000-000000000001',
   'valid_until',current_date+180,'details',jsonb_build_object('student_id','S4','department','Physics','year','2')))
$$;
select throws_ok($$select pg_temp.enroll()$$,'P0001','Use your university email or ask your college to verify your enrollment details and graduation date.',
 'An external inbox alone does not prove enrollment');
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.campus_access('admin','{"institution_id":"20000000-0000-4000-8000-000000000001"}')$$,
 'P0001','Verified campus administrator required.','Even a campus admin needs MFA');
select pg_temp.identity(1);
select public.campus_access('roster',jsonb_build_object('institution_id','20000000-0000-4000-8000-000000000001',
 'rows',jsonb_build_array(jsonb_build_object('email','applicant4@network.test','student_id','S4','department','Physics','valid_until',current_date+181))));
select pg_temp.identity(4);
select set_config('test.enrollment',pg_temp.enroll()#>>'{}',true);
select throws_ok($$select public.campus_access('review',jsonb_build_object('id',current_setting('test.enrollment'),'decision','approve'))$$,
 'P0001','Verified independent administrator required.','Applicants cannot approve themselves');
select pg_temp.identity(2);
select throws_ok($$select public.campus_access('review',jsonb_build_object('id',current_setting('test.enrollment'),'decision','approve'))$$,
 'P0001','Verified independent administrator required.','A different institution cannot approve enrollment');
select pg_temp.identity(1);
select public.campus_access('review',jsonb_build_object('id',current_setting('test.enrollment'),'decision','approve'));
select pg_temp.identity(3);
select public.campus_access('policy','{"resource_id":"40000000-0000-4000-8000-000000000001","mode":"external","visitor_rate":200}');
select pg_temp.identity(4);
select set_config('test.visit',public.campus_access('apply',jsonb_build_object('kind','visit','resource_id','40000000-0000-4000-8000-000000000001',
 'home_id','20000000-0000-4000-8000-000000000001','institution_id','20000000-0000-4000-8000-000000000002','valid_from',current_date+2,
 'valid_until',current_date+9,'details',jsonb_build_object('project','Diffraction','proposal','Measure diffraction at the host campus.')))#>>'{}',true);
select pg_temp.identity(2);
select is(jsonb_array_length(public.campus_access('admin','{"institution_id":"20000000-0000-4000-8000-000000000002"}')->'applications'),0,
 'Host cannot see the application before endorsement');
select throws_ok($$select public.campus_access('review',jsonb_build_object('id',current_setting('test.visit'),'decision','approve'))$$,
 'P0001','Verified independent administrator required.','Direct RPC cannot skip endorsement');
select pg_temp.identity(1);
select public.campus_access('review',jsonb_build_object('id',current_setting('test.visit'),'decision','endorse'));
select pg_temp.identity(2);
select public.campus_access('review',jsonb_build_object('id',current_setting('test.visit'),'decision','approve'));
select pg_temp.identity(4);
select is(public.campus_access('quote','{"resource_id":"40000000-0000-4000-8000-000000000001"}')->>'kind','visit','Visitor grant is distinct from student membership');
select is(public.campus_access('quote','{"resource_id":"40000000-0000-4000-8000-000000000002"}')->>'allowed','false','No lateral access to another instrument');
create function pg_temp.reserve(days int) returns uuid language sql as $$
  select public.request_resource_booking('40000000-0000-4000-8000-000000000001',
   (current_date+days+time '10:00') at time zone 'Asia/Kolkata',(current_date+days+time '11:00') at time zone 'Asia/Kolkata',
   'Institutional workflow validation',gen_random_uuid())
$$;
select throws_ok('select pg_temp.reserve(12)','42501','Institutional access does not cover this booking.','Grant must cover the entire booking');
select lives_ok('select pg_temp.reserve(3)','Endorsed student can book in the approved period');
select is((select booked_rate from public.bookings where resource_id='40000000-0000-4000-8000-000000000001'),200::numeric,'Visitor price captured on booking');
select pg_temp.identity(1);
select public.campus_access('review',jsonb_build_object('id',current_setting('test.enrollment'),'decision','revoke','note','Enrollment ended'));
select pg_temp.identity(4);
select throws_ok('select pg_temp.reserve(5)','42501','Institutional access does not cover this booking.','Home revocation stops further bookings');
select pg_temp.identity(2);
select is(jsonb_array_length(public.campus_access('admin','{"institution_id":"20000000-0000-4000-8000-000000000002"}')->'affected'),1,'Future booking flagged for review');
reset role;
select * from finish();
rollback;
