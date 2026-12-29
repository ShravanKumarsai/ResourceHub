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
-- A different approval on the same instrument must not fill the gap between grants.
reset role;
insert into resourcehub_private.access_applications(kind,user_id,email,institution_id,resource_id,valid_from,valid_until,details,status)
  select 'researcher',user_id,email,institution_id,resource_id,current_date+15,current_date+20,'{"project":"Laser"}','approved'
  from resourcehub_private.access_applications where id=current_setting('test.visit')::uuid;
create function pg_temp.terms(days int,hours int default 1) returns jsonb language sql as $$
  select resourcehub_private.access_quote(r,auth.uid(),(current_date+days+time '23:00') at time zone 'Asia/Kolkata',
   ((current_date+days+time '23:00') at time zone 'Asia/Kolkata') + make_interval(hours=>hours))
  from public.resources r where id='40000000-0000-4000-8000-000000000001'
$$;
select is(pg_temp.terms(9)->>'allowed','true','End exactly at midnight IST is covered');
select is(pg_temp.terms(9,2)->>'allowed','false','Crossing the midnight boundary is denied');
select is(pg_temp.terms(10)->>'allowed','false','Gap is blocked');
select is(pg_temp.terms(17)->>'kind','researcher','Later independent approval is bookable');
set local role authenticated;
select is(public.campus_access('quote','{"resource_id":"40000000-0000-4000-8000-000000000001"}')#>>'{windows,1,project}','Laser','Second project shown in catalogue quote');
reset role;
update public.resources set use_cases=array['Optical mapping'], instructions=array['Sample prep: polish before imaging'],name='SEM 500'
  where id='40000000-0000-4000-8000-000000000001';
set local role anon;
select is(public.search_resource_catalogue('{"q":"surface imaging","access":["researchers"]}')->>'total','1','Task matches public SEM listings open to researchers');
select is(public.search_resource_catalogue('{"q":"optical mapping"}')->>'total','1','Owner supplied aliases are indexed');
select is(public.search_resource_catalogue('{"q":"polish before imaging"}')->>'total','1','Search includes sample preparation instructions');
select is(public.search_resource_catalogue('{"q":"SEM 500","access":["mine"]}')->>'total','0','Anonymous visitors cannot access personal matches');
set local role authenticated;
select pg_temp.identity(4);
select is(public.catalogue_fit('40000000-0000-4000-8000-000000000001',current_date+3,null,null,60)->>'prep','Sample prep: polish before imaging','Comparison includes staff preparation notes');
select is((public.catalogue_fit('40000000-0000-4000-8000-000000000001',current_date+3,null,null,60)->>'rate')::numeric,200::numeric,'Comparison uses visitor rate');
select is(public.search_resource_catalogue(jsonb_build_object('q','SEM 500','access',array['mine'],'date',current_date+3,'minutes',60))->>'total','1','Eligibility includes an approved period with available time');
select is(public.search_resource_catalogue(jsonb_build_object('q','SEM 500','access',array['mine'],'date',current_date+10,'minutes',60))->>'total','0','Eligibility excludes uncovered dates');
create function pg_temp.book(days int,rate numeric,weekly boolean default false,original uuid default null,unit int default 1)
returns jsonb language sql as $$
  select public.booking_pilot('book',jsonb_build_object('resource','40000000-0000-4000-8000-00000000000'||unit,
   'starts',(current_date+days+time '10:00') at time zone 'Asia/Kolkata','ends',(current_date+days+time '11:00') at time zone 'Asia/Kolkata',
   'purpose','A checked booking for university research','replaces',original,'keys',case when weekly then
    jsonb_build_array(gen_random_uuid(),gen_random_uuid()) else jsonb_build_array(gen_random_uuid()) end,
   'expected',(select jsonb_agg(jsonb_build_object('kind',case when unit=1 then 'visit' else 'researcher' end,'hourly_rate',rate,
     'project',case when unit=1 then 'Diffraction' else 'Spectra' end)) from generate_series(1,case when weekly then 2 else 1 end))))
$$;
select throws_ok('select pg_temp.book(3,200,true)','42501','Institutional access does not cover this booking.','Expiration during series rejects all weeks');
select throws_ok('select pg_temp.book(2,150,true)','P0001','Booking quote changed.','Stale weekly rate requires explicit confirmation');
select is((select count(*) from public.bookings where resource_id='40000000-0000-4000-8000-000000000001'),0::bigint,'No partial requests from stale or uncovered series');
select throws_ok('select pg_temp.reserve(12)','42501','Institutional access does not cover this booking.','Grant must cover the entire booking');
select lives_ok('select pg_temp.reserve(3)','Endorsed student can book in the approved period');
select is((select booked_rate from public.bookings where resource_id='40000000-0000-4000-8000-000000000001'),200::numeric,'Visitor price captured on booking');
select set_config('test.source',(select id::text from public.bookings where resource_id='40000000-0000-4000-8000-000000000001'),true);
reset role;
update public.bookings set status='approved',disrupted_at=now() where id=current_setting('test.source')::uuid;
set local role authenticated;
select throws_ok($$select pg_temp.book(5,150,false,current_setting('test.source')::uuid)$$,
  'P0001','Booking quote changed.','Repair move must reconfirm changed rates');
select is((select status::text from public.bookings where id=current_setting('test.source')::uuid),'approved','Original reservation survives the failed move');
reset role;
update public.bookings set disrupted_at=null where id=current_setting('test.source')::uuid;
insert into resourcehub_private.partnerships(from_id,to_id,requested_by,status) select home_id,institution_id,user_id,'active'
 from resourcehub_private.access_applications where id=current_setting('test.visit')::uuid;
update resourcehub_private.equipment_access set mode='partners',partner_rate=100 where resource_id='40000000-0000-4000-8000-000000000001';
select is((pg_temp.terms(3)->>'hourly_rate')::numeric,100::numeric,'Active partnership gives partner price');
update resourcehub_private.partnerships set status='revoked' where from_id='20000000-0000-4000-8000-000000000001';
select is(pg_temp.terms(3)->>'allowed','false','Revoked partnership no longer grants access to partner equipment');
select ok(public.booking_workspace(false,'all','all','')#>>'{rows,0,accessReview,deadline}' is not null,'Affected student sees deadline');
select pg_temp.identity(3);
select ok(public.booking_workspace(true,'all','all','')#>>'{rows,0,accessReview,owner}' is not null,'Manager sees ownership');
select public.queue_scheduled_booking_notifications();
select public.queue_scheduled_booking_notifications();
select is((select count(*) from public.notifications where details->>'type'='access_review' and details->>'bookingId'=current_setting('test.source')),
  2::bigint,'Exactly one notification per party despite scheduler retries');
update resourcehub_private.equipment_access set mode='external' where resource_id='40000000-0000-4000-8000-000000000001';
-- Check out a running session before the home college revokes the grant.
update resourcehub_private.access_applications set valid_from=current_date-1 where id=current_setting('test.visit')::uuid;
insert into public.bookings(id,institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
 select '50000000-0000-4000-8000-000000000001',institution_id,resource_id,requester_membership_id,requester_user_id,
 now()-interval '15 minutes',now()+interval '15 minutes','Existing loan before campus change','approved' from public.bookings where id=current_setting('test.source')::uuid;
set local role authenticated;
select pg_temp.identity(4);
select lives_ok($$select public.record_booking_condition_report('50000000-0000-4000-8000-000000000001',
 'check_out','good','',array['Item condition checked'])$$,'Checkout during a valid grant');
select pg_temp.identity(1);
select public.campus_access('review',jsonb_build_object('id',current_setting('test.enrollment'),'decision','revoke','note','Enrollment ended'));
select pg_temp.identity(4);
select throws_ok('select pg_temp.reserve(5)','42501','Institutional access does not cover this booking.','Home revocation stops further bookings');
select pg_temp.identity(2);
select is(jsonb_array_length(public.campus_access('admin','{"institution_id":"20000000-0000-4000-8000-000000000002"}')->'affected'),1,'Future booking flagged for review');
select pg_temp.identity(4);
select lives_ok($$select public.record_booking_condition_report('50000000-0000-4000-8000-000000000001',
 'check_in','good','',array['Returned condition checked'])$$,'Returning remains possible after access revocation');
reset role;
insert into resourcehub_private.equipment_access(resource_id,mode,visitor_rate) values('40000000-0000-4000-8000-000000000002','external',80);
insert into resourcehub_private.access_applications(kind,user_id,email,institution_id,resource_id,valid_from,valid_until,details,status)
  select 'researcher',user_id,email,institution_id,'40000000-0000-4000-8000-000000000002',current_date+2,current_date+9,'{"project":"Spectra"}','approved'
  from resourcehub_private.access_applications where id=current_setting('test.visit')::uuid;
set local role authenticated;
select is((select count(*) from public.repair_alternatives(current_setting('test.source')::uuid)),1::bigint,'Eligible alternative after revocation');
select lives_ok($$select pg_temp.book(3,80,false,current_setting('test.source')::uuid,2)$$,'Student can switch to another eligible unit');
reset role;
insert into public.institution_membership_roles(membership_id,role)
 select requester_membership_id,'student' from public.bookings where id=current_setting('test.source')::uuid;
select is(pg_temp.terms(17)->>'kind','student','Internal enrollment takes precedence over researcher grant');
select is((select count(*) from jsonb_array_elements(public.booking_workspace(false,'all','all','')->'rows') row_data
  where row_data->>'id'=current_setting('test.source')),1::bigint,'Overlapping identities do not duplicate bookings');
reset role;
select * from finish();
rollback;
