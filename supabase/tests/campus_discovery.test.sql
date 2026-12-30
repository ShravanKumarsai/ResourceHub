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

set local role anon;
select is(public.campus_setup('public','{}')->'labs','[]'::jsonb,'No lab records until published');
select throws_ok($$select public.campus_setup('admin','{}')$$,'42501','Sign in first.','Anonymous access cannot read staff data');
set local role authenticated;
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.campus_setup('admin','{"institution_id":"20000000-0000-4000-8000-000000000001"}')$$,
  '42501','Verified campus administrator required.','MFA required');
select pg_temp.identity(2);
select throws_ok($$select public.campus_setup('brand','{"institution_id":"20000000-0000-4000-8000-000000000001","accent":"teal"}')$$,
  '42501','Verified campus administrator required.','Other campuses cannot publish a pin');
select pg_temp.identity(1);
select public.campus_setup('brand','{"institution_id":"20000000-0000-4000-8000-000000000001","mark":"HOME","accent":"teal","latitude":12,"longitude":80}');
select ok(public.campus_setup('public','{}')->'profiles' @> '[{"mark":"HOME","accent":"teal"}]'::jsonb,'Public branding for a verified campus');
select public.campus_setup('roster',jsonb_build_object('institution_id','20000000-0000-4000-8000-000000000001',
 'rows',jsonb_build_array(jsonb_build_object('email','applicant4@network.test','student_id','S4','department','Physics',
 'valid_until',current_date+5,'academic_year',3))));
select is(public.campus_setup('admin','{"institution_id":"20000000-0000-4000-8000-000000000001"}')#>>'{renewals,0,academic_year}','3','Review expiring enrollment by year');
select set_config('test.code',public.campus_setup('invite',
 '{"institution_id":"20000000-0000-4000-8000-000000000001","kind":"student","email":"applicant4@network.test"}')#>>'{}',true);
select ok(position('applicant4' in public.campus_setup('public','{}')::text)=0,'No email in public directory');
select throws_ok($$select public.campus_setup('accept',jsonb_build_object('id',current_setting('test.code')))$$,
 '42501','Invitation unavailable.','Wrong inbox cannot redeem a link');
select pg_temp.identity(4);
select is(public.campus_setup('accept',jsonb_build_object('id',current_setting('test.code')))->>'kind','student','Recipient can start an application');
select throws_ok($$select public.campus_setup('accept',jsonb_build_object('id',current_setting('test.code')))$$,
 '42501','Invitation unavailable.','Invitation cannot be reused');
reset role;
select is((select count(*) from public.institution_memberships where user_id='10000000-0000-4000-8000-000000000004'),0::bigint,'Student still needs review');
set local role authenticated;
select pg_temp.identity(1);
select set_config('test.code',public.campus_setup('invite',
 '{"institution_id":"20000000-0000-4000-8000-000000000001","kind":"resource_owner","email":"applicant4@network.test"}')#>>'{}',true);
reset role;
update resourcehub_private.campus_invites set expires_at=now()-interval '1 day' where id=current_setting('test.code')::uuid;
set local role authenticated;
select pg_temp.identity(4);
select throws_ok($$select public.campus_setup('accept',jsonb_build_object('id',current_setting('test.code')))$$,
 '42501','Invitation unavailable.','Expired link is denied');
select pg_temp.identity(1);
select set_config('test.code',public.campus_setup('invite',
 '{"institution_id":"20000000-0000-4000-8000-000000000001","kind":"resource_owner","email":"applicant4@network.test"}')#>>'{}',true);
select pg_temp.identity(4);
select is(public.campus_setup('accept',jsonb_build_object('id',current_setting('test.code')))->>'kind','resource_owner','Staff request submitted');
reset role;
select is((select status::text from public.institution_memberships where user_id='10000000-0000-4000-8000-000000000004'),'pending','Staff access requires separate approval');
select * from finish();
rollback;
