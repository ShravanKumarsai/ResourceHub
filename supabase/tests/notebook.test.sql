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
create function pg_temp.identity(n int, assurance text default 'aal2') returns void language plpgsql as $$
declare who text:='10000000-0000-4000-8000-00000000000'||n;
begin
 perform set_config('request.jwt.claim.sub',who,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',who,'role','authenticated','aal',assurance)::text,true);
end $$;
set local role authenticated;
select pg_temp.identity(4);
select set_config('test.project',public.research_hub('create','{"name":"Imaging","proposal":"Study surface patterns of polymers","budget":500}')#>>'{}',true);
create function pg_temp.notes(op text, fields jsonb default '{}') returns jsonb language sql as $$
 select public.project_notebook(op,fields||jsonb_build_object('project',current_setting('test.project')))
$$;
select ok(not has_function_privilege('anon','public.project_notebook(text,jsonb)','execute'),'No anonymous access');
select is(pg_temp.notes('add',jsonb_build_object('kind','Milestone','entry','70000000-0000-4000-8000-000000000002','due',current_date,'content','Review data')),'true'::jsonb,'Save milestone');
select is(public.research_hub('mine','{}')#>>'{projects,0,total}','1','Project cards include milestones');
create function pg_temp.revision() returns jsonb language sql as $$
  select public.research_hub('revise',jsonb_build_object('id',current_setting('test.project'),'phase','on hold','revision',1,'proposal','Study surface patterns with optical instruments.'))
$$;
select is(pg_temp.revision(),'true'::jsonb,'Lead updates status and proposal');
select is(public.research_hub('detail',jsonb_build_object('id',current_setting('test.project')))#>>'{history,0,proposal}','Study surface patterns of polymers','Retain previous proposal');
select throws_ok($$select pg_temp.revision()$$,'P0001',null,'Out of date revision rejected');
select is(jsonb_array_length(pg_temp.notes('due')),1,'Upcoming work on home screen');
select throws_ok($$select pg_temp.notes('add',jsonb_build_object('kind','Publication','entry',gen_random_uuid(),'doi','10.1234/abc','content','Article'))$$,'P0001',null,'Publication requires real usage');
select throws_ok($$select pg_temp.notes('add',jsonb_build_object('kind','Feedback','entry',gen_random_uuid(),'content','Unsafe'))$$,'42501',null,'Cannot impersonate faculty');
select pg_temp.identity(3);
select throws_ok($$select pg_temp.revision()$$,'42501',null,'Only lead can revise');
select throws_ok($$select pg_temp.notes('list')$$,'42501',null,'Staff cannot browse projects');
reset role;
insert into resourcehub_private.project_people(project_id,person,capacity,address,decision)
 values(current_setting('test.project')::uuid,auth.uid(),'supervisor','applicant3@network.test','accepted');
set local role authenticated;
select pg_temp.identity(3,'aal1');
select throws_ok($$select pg_temp.notes('add',jsonb_build_object('kind','Feedback','entry',gen_random_uuid(),'content','Needs review'))$$,'42501',null,'Requires MFA');
select pg_temp.identity(3);
select is(pg_temp.notes('add',jsonb_build_object('kind','Feedback','entry',gen_random_uuid(),'content','Needs review')),'true'::jsonb,'Confirmed supervisor can comment');
select is(jsonb_array_length(pg_temp.notes('list')->'entries'),2,'Shared notebook');
select throws_ok($$select pg_temp.notes('complete','{"entry":"70000000-0000-4000-8000-000000000002"}')$$,'P0001',null,'Only author or lead can complete milestones');
reset role;
update resourcehub_private.project_people set decision='revoked' where project_id=current_setting('test.project')::uuid;
set local role authenticated;
select throws_ok($$select pg_temp.notes('list')$$,'42501',null,'Revocation takes effect immediately');
select pg_temp.identity(4);
select is(pg_temp.notes('complete','{"entry":"70000000-0000-4000-8000-000000000002"}'),'true'::jsonb,'Lead closes milestone');
select is(jsonb_array_length(pg_temp.notes('due')),0,'Closed work removed from dashboard');
select * from finish();
rollback;
