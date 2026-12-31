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
create function pg_temp.setup(op text,d jsonb default '{}') returns jsonb language sql as $$
  select public.campus_setup(op,d||'{"campus":"20000000-0000-4000-8000-000000000002"}')
$$;
update public.resources set listed=false where id='40000000-0000-4000-8000-000000000002';
insert into resourcehub_private.campus_profiles(institution_id,departments)
  values ('20000000-0000-4000-8000-000000000002',array['Physics']);
insert into resourcehub_private.campus_roster(institution_id,email,student_id,department,valid_until)
  values ('20000000-0000-4000-8000-000000000002','applicant4@network.test','S4','Physics',current_date+180);
select ok(not has_function_privilege('anon','public.campus_setup(text,jsonb)','execute'),'No public access to setup');
set local role authenticated;
select pg_temp.identity(1);
select throws_ok($$select pg_temp.setup('snapshot')$$,'42501','Verified administrator required.','No cross-campus enrollment data');
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.setup('snapshot')$$,'42501','Verified administrator required.','MFA required');
select pg_temp.identity(2);
select is(pg_temp.setup('snapshot')#>>'{enrollment,0,email}','applicant4@network.test','Admin sees roster');
select pg_temp.setup('brand','{"latitude":"13.1","longitude":"80","accent":"orange","motto":"Research"}');
select pg_temp.setup('lab','{"department":"Physics","attest":"yes","name":"Optics","services":"Light testing","operators":"Lab desk","instructions":"","certifications":""}');
select set_config('test.lab',public.research_directory()#>>'{labs,0,id}',true);
select pg_temp.setup('equipment',jsonb_build_object('id','40000000-0000-4000-8000-000000000001',
  'lab',current_setting('test.lab'),'samples','Metal','method','SEM','resolution','nm'));
select throws_ok($$select pg_temp.setup('equipment','{"id":"40000000-0000-4000-8000-000000000002"}')$$,
  'P0001','Unknown resource.','Draft stays private');
select set_config('test.invite',pg_temp.setup('invite','{"kind":"student","email":"applicant4@network.test"}')->>'token',true);
select set_config('test.staff',pg_temp.setup('invite','{"kind":"resource_owner","email":"applicant4@network.test"}')->>'token',true);
select throws_ok($$select pg_temp.setup('inspect',jsonb_build_object('token',current_setting('test.invite')))$$,
  '42501','Invitation unavailable.','Invitation bound to verified email');
set local role anon;
select is(public.research_directory()#>>'{capabilities,0,method}','SEM','Public directory shows published equipment');
select ok(strpos(public.research_directory()::text,'@network.test')=0,'Directory excludes contacts from roster and invitations');
set local role authenticated;
select pg_temp.identity(4,'aal1');
select is(pg_temp.setup('inspect',jsonb_build_object('token',current_setting('test.invite')))->>'department','Physics','Preview uses roster values');
select pg_temp.setup('accept',jsonb_build_object('token',current_setting('test.invite'),'year','2028'));
select throws_ok($$select pg_temp.setup('accept',jsonb_build_object('token',current_setting('test.invite')))$$,
  '42501','Invitation unavailable.','Replay rejected');
select pg_temp.setup('accept',jsonb_build_object('token',current_setting('test.staff')));
reset role;
select is((select status from resourcehub_private.access_applications where user_id='10000000-0000-4000-8000-000000000004'),'pending','Student application still requires review');
select is((select status from public.institution_memberships where user_id='10000000-0000-4000-8000-000000000004'),'pending','No staff self-approval');
set local role authenticated;
select pg_temp.identity(2);
select pg_temp.setup('unpublish',jsonb_build_object('id',current_setting('test.lab')));
select is(public.research_directory()->'capabilities','[]'::jsonb,'Unpublishing removes capabilities');
select * from finish();
rollback;
