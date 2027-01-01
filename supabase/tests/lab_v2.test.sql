-- Independent approval, protected work and inventory, forecasting and campus isolation.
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
create function pg_temp.work(kind text,fields jsonb default '{}') returns jsonb language sql as $$
  select public.service_desk(kind,fields||'{"id":"40000000-0000-4000-8000-000000000001"}'::jsonb)
$$;
set local role authenticated;
select pg_temp.identity(1);
select throws_ok($$select pg_temp.work('lab_read')$$,'42501',null,'Other campuses cannot read asset records');
select is(pg_temp.work('lab_overview'),'[]'::jsonb,'No foreign manager inventory');
select pg_temp.identity(3);
select lives_ok($$select pg_temp.work('lab_asset','{"floor":"North","cell":"f4","acquisition":"1234","revision":"0"}')$$,'Place a new asset');
select is(pg_temp.work('lab_read')#>>'{asset,grid_ref}','F4','Store canonical room coordinates');
select throws_ok($$select pg_temp.work('lab_asset','{"floor":"East","revision":"1"}')$$,'23514',null,'Reject partial location');
select throws_ok($$select pg_temp.work('lab_asset','{"revision":"9"}')$$,'P0001',null,'Stale edits rejected');
select lives_ok($$select pg_temp.work('interval','{"hours":"12"}')$$,'Service interval');
select is((pg_temp.work('lab_read')->>'remaining')::numeric,12::numeric,'Confirmed meter hours remaining');
select is(pg_temp.work('lab_read')->>'forecast',null::text,'No forecast with zero usage');
select lives_ok($$select pg_temp.work('stock','{"item":"Slides","quantity":"2","minimum":"4","revision":"0"}')$$,'Track stock');
select is(pg_temp.work('lab_overview')#>>'{0,low}','1','Manager sees reorder alert');
select lives_ok($$select pg_temp.work('lab_request','{"key":"50000000-0000-4000-8000-000000000001","units":"10","estimate":"300","item":"Slides"}')$$,'Open restock');
select throws_ok($$select pg_temp.work('lab_request','{"key":"50000000-0000-4000-8000-000000000002","units":"10","estimate":"300","item":"Slides"}')$$,'23505',null,'Prevent duplicate purchase requests');
select throws_ok($$select pg_temp.work('lab_approve','{"purchase":"50000000-0000-4000-8000-000000000001"}')$$,'42501',null,'Cannot approve own request');
select throws_ok($$select pg_temp.work('retire','{"note":"End of life","confirm":"Visitor instrument 1"}')$$,'P0001',null,'Prevent retirement with a pending purchase');
select pg_temp.identity(1);
select is(pg_temp.work('lab_reviews'),'[]'::jsonb,'Outside administrators cannot read supplies');
select throws_ok($$select pg_temp.work('lab_approve','{"purchase":"50000000-0000-4000-8000-000000000001"}')$$,'42501',null,'Other administrators cannot approve this campus');
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.work('lab_approve','{"purchase":"50000000-0000-4000-8000-000000000001"}')$$,'42501',null,'MFA required for approvals');
select pg_temp.identity(2);
select is(pg_temp.work('lab_reviews')#>>'{0,item}','slides','Independent campus reviewer sees the request');
select lives_ok($$select pg_temp.work('lab_approve','{"purchase":"50000000-0000-4000-8000-000000000001"}')$$,'Approve independently');
select pg_temp.identity(3);
select throws_ok($$select pg_temp.work('lab_receive','{"purchase":"50000000-0000-4000-8000-000000000001","confirm":"yes","paid":"400"}')$$,'23514',null,'Enforce approved amount');
select lives_ok($$select pg_temp.work('lab_receive','{"purchase":"50000000-0000-4000-8000-000000000001","confirm":"yes","paid":"260"}')$$,'Receive supplies');
select throws_ok($$select pg_temp.work('lab_receive','{"purchase":"50000000-0000-4000-8000-000000000001","confirm":"yes","paid":"260"}')$$,'P0001',null,'Cannot receive twice');
select is(pg_temp.work('read')#>>'{stock,0,quantity}','12','Increase stock once');
select is((pg_temp.work('lab_read')->>'total')::numeric,1494::numeric,'Acquisition and delivered supplies count once');
select lives_ok($$select pg_temp.work('open','{"note":"Broken lid hinge"}')$$,'Open service case');
select set_config('test.job',pg_temp.work('read')#>>'{job,id}',true);
select lives_ok($$select pg_temp.work('assign',jsonb_build_object('job',current_setting('test.job'),'technician','10000000-0000-4000-8000-000000000002'))$$,'Assign technician');
select lives_ok($$select pg_temp.work('lab_deadline',jsonb_build_object('job',current_setting('test.job'),'technician','10000000-0000-4000-8000-000000000002','until',now()+interval '2 days'))$$,'Assign deadline');
select throws_ok($$select pg_temp.work('lab_deadline',jsonb_build_object('job',current_setting('test.job'),'technician','10000000-0000-4000-8000-000000000002','until',now()+interval '3 days'))$$,'P0001',null,'Stale deadline cannot overwrite current one');
select pg_temp.identity(2);
select ok(pg_temp.work('read')#>>'{job,due_at}' is not null,'Assigned technician can read the deadline');
select throws_ok($$select pg_temp.work('lab_read')$$,'42501',null,'Technician cannot view acquisition and purchase details');
select * from finish();
rollback;
