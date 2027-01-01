-- Two independent universities, one student, two reviewers and a manager.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select ('10000000-0000-4000-8000-00000000000'||n)::uuid,'authenticated','authenticated',
  'applicant'||n||'@network.test',now(),'{}','{}',now(),now() from generate_series(1,4) n;
create function pg_temp.identity(n int, assurance text default 'aal2') returns void language plpgsql as $$
declare who text:='10000000-0000-4000-8000-00000000000'||n;
begin
 perform set_config('request.jwt.claim.sub',who,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',who,'role','authenticated','aal',assurance)::text,true);
end $$;
set local role authenticated;
select pg_temp.identity(1,'aal1');
select is(public.today_agenda()->'drafts','[]'::jsonb,'starts empty');
select set_config('test.revision',public.save_personal_draft('{"kind":"student","details":{"department":"Physics"}}',null)::text,true);
select is(public.today_agenda()->'drafts','["student"]'::jsonb,'saved draft in personal queue');
select throws_ok($$select public.save_personal_draft('{"kind":"student","details":{}}',null)$$,'40001',null,'stale tab cannot overwrite');
select lives_ok($$select public.save_personal_draft('{"kind":"student","details":{"department":"Geology"}}',current_setting('test.revision')::timestamptz)$$,'resumes with current version');
select set_config('test.other',public.save_personal_draft('{"kind":"student","draft_id":"50000000-0000-4000-8000-000000000001","details":{"department":"Physics"}}',null)::text,true);
select is(jsonb_array_length(public.today_agenda()->'draft_items'),2,'Two independent student drafts');
select is(jsonb_array_length(public.case_workflow('mine','{}')->'drafts'),2,'Both drafts can be resumed');
select throws_ok($$select public.case_workflow('discard','{"kind":"student","draft_id":"50000000-0000-4000-8000-000000000001","version":"2026-01-01"}')$$,'40001',null,'Stale deletion rejected');
select pg_temp.identity(3);
select is(jsonb_array_length(public.today_agenda()->'draft_items'),0,'Draft keys remain private');
select pg_temp.identity(1);
select lives_ok($$select public.case_workflow('discard',jsonb_build_object('kind','student','draft_id','50000000-0000-4000-8000-000000000001','version',current_setting('test.other')))$$,'Delete only selected draft');
select is(public.case_workflow('mine','{}')#>>'{drafts,0,details,department}','Geology','Sibling survives');
select is(public.campus_access('reminder_counts','{}')->>'/access','0','Action counts limited to viewer');
select pg_temp.identity(3);
select is(public.today_agenda()->'drafts','[]'::jsonb,'other account cannot see it');
select * from finish();
rollback;
