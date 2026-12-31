-- Only service workers can publish fixed signals. Only current MFA operators can read totals.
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
select pg_temp.identity(1);
select throws_ok($$select public.operations_health()$$,'42501',null,'MFA alone does not grant operator access');
select throws_ok($$select public.ops_signal('scanner_complete')$$,'42501',null,'Users cannot forge health');
select throws_ok($$select * from resourcehub_private.ops_counters$$,'42501',null,'No direct reads');
reset role;
insert into resourcehub_private.pilot_operators(person,until_at) values
 ('10000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 ('10000000-0000-4000-8000-000000000002',now()-interval '1 hour');
insert into resourcehub_private.ops_counters(bucket,event,latest)
 values(now()-interval '40 days','worker_failed',now()-interval '40 days');
select ok(not has_function_privilege('anon','public.operations_health()','execute'),'No anonymous statistics');
select ok(not has_function_privilege('anon','public.ops_signal(text)','execute'),'No anonymous signals');
set local role service_role;
select ok(public.ops_signal('error_route'),'Service records a route error');
select ok(public.ops_signal('error_route'),'Errors coalesce');
select ok(public.ops_signal('scanner_complete'),'Confirmed scanner pass');
select ok(public.ops_signal('worker_failed'),'Worker failure counted');
select ok(public.ops_signal('worker_complete'),'Worker recovery counted');
select throws_ok($$select public.ops_signal('other')$$,'23514',null,'Arbitrary payload rejected');
reset role;
select is_empty($$select from resourcehub_private.ops_counters where bucket < now()-interval '31 days'$$,'Expired counters removed');
set local role authenticated;
select pg_temp.identity(1,'aal1');
select throws_ok($$select public.operations_health()$$,'42501',null,'Password-only operator denied');
select pg_temp.identity(2);
select throws_ok($$select public.operations_health()$$,'42501',null,'Expired operator denied');
select pg_temp.identity(1);
select is(public.operations_health()->'errors'->>'route','2','MFA operator sees combined route total');
select is(public.operations_health()->>'workerIssues','1','Worker incidents counted separately');
select ok(public.operations_health()->>'scanner' is not null,'Scanner status available');
select ok((public.operations_health()->>'lastSuccess')::timestamptz >= (public.operations_health()->>'lastIssue')::timestamptz,'Worker recovery visible');
select * from finish();
rollback;
