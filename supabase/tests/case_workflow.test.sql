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
-- Separate reviewer at the same institution for disputed decisions.
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at)
 values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002','active',now(),now());
insert into public.institution_membership_roles(membership_id,role)
 values('30000000-0000-4000-8000-000000000005','institution_admin');
select ok(not has_function_privilege('authenticated','public.case_expiry_reminders()','execute'),'Expiry scheduler is service only');
set local role authenticated;
select pg_temp.identity(4);
select is(public.case_workflow('save','{"kind":"student","details":{"department":"Physics"}}'),'true'::jsonb,'Incomplete draft saved');
select is(public.case_workflow('mine','{}')#>>'{drafts,0,details,department}','Physics','Private draft restored');
select is(jsonb_array_length(public.case_workflow('directory','{}')->'policies'),0,'No equipment list in directory');
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.case_workflow('admin','{"institution_id":"20000000-0000-4000-8000-000000000001"}')$$,
 '42501','Access denied.','MFA protects reviewer data');
select pg_temp.identity(1);
select is(public.case_workflow('mine','{}')->'drafts','[]'::jsonb,'Reviewer cannot read drafts');
select public.campus_access('roster',jsonb_build_object('institution_id','20000000-0000-4000-8000-000000000001',
 'rows',jsonb_build_array(jsonb_build_object('email','applicant4@network.test','student_id','S4','department','Physics','valid_until',current_date+181))));
select is(jsonb_array_length(public.case_workflow('preview','{"institution_id":"20000000-0000-4000-8000-000000000001","rows":[{"email":"new@network.test"}]}')),2,'Preview addition and omission');
select pg_temp.identity(4);
create function pg_temp.enrollment() returns jsonb language sql as $$
 select jsonb_build_object('kind','student','institution_id','20000000-0000-4000-8000-000000000001',
   'valid_until',current_date+10,'details',jsonb_build_object('student_id','S4','department','Physics','year','2'))
$$;
select public.case_workflow('discard','{"kind":"student"}');
select set_config('test.key',gen_random_uuid()::text,true);
select set_config('test.version',public.save_personal_draft(pg_temp.enrollment()||jsonb_build_object('draft_id',current_setting('test.key')),null)::text,true);
create function pg_temp.submit_draft() returns text language sql as $$
  select public.case_workflow('apply',pg_temp.enrollment()||jsonb_build_object('draft_id',current_setting('test.key'),'version',current_setting('test.version')))#>>'{}'
$$;
select set_config('test.id',pg_temp.submit_draft(),true);
select is(pg_temp.submit_draft(),current_setting('test.id'),'Retry after lost response returns original application');
select throws_ok($$select public.save_personal_draft(pg_temp.enrollment()||jsonb_build_object('draft_id',current_setting('test.key')),null)$$,'40001',null,'Late autosave cannot recreate a submitted draft');
select is(public.case_workflow('mine','{}')->'drafts','[]'::jsonb,'Successful submission clears saved draft');
create function pg_temp.payload() returns jsonb language sql as $$
 select jsonb_build_object('id',current_setting('test.id'),'institution_id','20000000-0000-4000-8000-000000000001','note','Correct your academic year')
$$;
select pg_temp.identity(1);
select is(public.case_workflow('admin',pg_temp.payload())#>>'{applications,0,details,year}','2','Reviewer sees submitted case');
select is(public.case_workflow('mine',pg_temp.payload())->'applications','[]'::jsonb,'Case deep link limited to applicant');
select public.case_workflow('correct',pg_temp.payload());
select pg_temp.identity(4);
select is(public.case_workflow('mine',pg_temp.payload())#>>'{applications,0,status}','correction','Correction sent back');
select public.case_workflow('resubmit',pg_temp.payload()||jsonb_set(pg_temp.enrollment(),'{details,year}','"3"'));
select pg_temp.identity(1);
select is(public.case_workflow('admin',pg_temp.payload())#>>'{applications,0,history,0,previous_details,year}','2','Previous version preserved');
select public.campus_access('review',pg_temp.payload()||'{"decision":"reject"}');
select pg_temp.identity(4);
select ok((public.case_workflow('mine',pg_temp.payload())#>>'{applications,0,appeal_by}')::timestamptz>now(),'Appeal window is open');
select public.case_workflow('appeal',pg_temp.payload()||'{"note":"Please review the attached details."}');
select pg_temp.identity(1);
select throws_ok($$select public.campus_access('review',pg_temp.payload()||'{"decision":"approve"}')$$,
 'P0001','Another administrator must review this appeal.','Initial reviewer cannot decide the appeal');
select pg_temp.identity(2);
select public.campus_access('review',pg_temp.payload()||'{"decision":"approve"}');
select ok(jsonb_array_length(public.case_workflow('admin','{"institution_id":"20000000-0000-4000-8000-000000000001","view":"history"}')->'events')>=5,'History available after approval');
select pg_temp.identity(3);
select public.campus_access('policy','{"resource_id":"40000000-0000-4000-8000-000000000001","mode":"external","visitor_rate":200}');
select is(jsonb_array_length(public.case_workflow('owner','{}')->'resources'),2,'Manager only sees their own current resources');
select is(public.case_workflow('owner','{"q":"instrument 1"}')#>>'{policies,0,mode}','external','Selected policy loaded after manager search');
select pg_temp.identity(4);
select is(jsonb_array_length(public.case_workflow('owner','{}')->'resources'),0,'Applicant has no manager resources');
select is(jsonb_array_length(public.case_workflow('equipment','{"institution_id":"20000000-0000-4000-8000-000000000002","kind":"visit"}')),1,'Only eligible equipment returned');
reset role;
select ok(exists(select 1 from public.notifications where details->>'applicationId'=current_setting('test.id') and details->>'url'='/access?case='||current_setting('test.id')),'Notification links to case');
set local role service_role;
select is(public.case_expiry_reminders(),1,'One renewal reminder');
select is(public.case_expiry_reminders(),0,'Retry does not duplicate');
set local role authenticated;
select pg_temp.identity(4);
select public.case_workflow('apply',pg_temp.enrollment()||jsonb_build_object('valid_until',current_date+100));
reset role;
update public.notifications set dedupe_key=null where details->>'applicationId'=current_setting('test.id');
select is(public.case_expiry_reminders(),0,'Suppress additional reminders during renewal');
set local role authenticated;
select pg_temp.identity(1);
select public.campus_access('roster',jsonb_build_object('institution_id','20000000-0000-4000-8000-000000000001',
 'rows',(select jsonb_agg(jsonb_build_object('email',n||'@network.test','student_id','EX'||n,'department','Physics','valid_until',current_date+90))
    from generate_series(1,17) n)));
select is(jsonb_array_length(public.case_workflow('admin','{"institution_id":"20000000-0000-4000-8000-000000000001","view":"roster"}')->'roster'),15,'Roster first page bounded');
select is(jsonb_array_length(public.case_workflow('admin','{"institution_id":"20000000-0000-4000-8000-000000000001","view":"roster","page":2}')->'roster'),3,'Older entries reachable');
select is(public.case_workflow('admin','{"institution_id":"20000000-0000-4000-8000-000000000001","view":"roster"}')->'applications','[]'::jsonb,'No private cases on roster tab');
select public.case_workflow('remove','{"institution_id":"20000000-0000-4000-8000-000000000001","email":"applicant4@network.test","student_id":"S4"}');
select pg_temp.identity(4);
select is(public.case_workflow('mine',pg_temp.payload())#>>'{applications,0,status}','approved','Roster removal does not revoke a grant');
select * from finish();
rollback;
