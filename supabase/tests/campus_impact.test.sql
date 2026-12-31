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
select ok(not has_function_privilege('anon','public.campus_impact(uuid,integer)','execute'),'Anonymous visitors cannot query metrics');
set local role authenticated;
select pg_temp.identity(1);
select ok((public.campus_impact(null,30)->>'active')::int>=2,'Current operator can load totals');
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.campus_impact(null,30)$$,'42501',null,'Operator needs MFA');
select pg_temp.identity(2);
select throws_ok($$select public.campus_impact(null,30)$$,'42501',null,'Campus admin cannot load global totals');
select throws_ok($$select public.campus_impact('20000000-0000-4000-8000-000000000001',30)$$,'42501',null,'Cannot read a different university');
select throws_ok($$select public.campus_impact('20000000-0000-4000-8000-000000000002',360)$$,'P0001',null,'Fixed windows only');
select is(public.campus_impact('20000000-0000-4000-8000-000000000002',7)->'heatmap','[]'::jsonb,'Empty weeks have no usage');
select is(public.campus_impact('20000000-0000-4000-8000-000000000002',90)#>>'{service,jobs}','0','Empty service count');
select pg_temp.identity(3);
select throws_ok($$select public.campus_impact('20000000-0000-4000-8000-000000000002',30)$$,'42501',null,'Equipment owner is not an administrator');
select * from finish();
rollback;
