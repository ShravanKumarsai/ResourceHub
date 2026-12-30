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
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at) values
 ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004','active',now(),now());
insert into public.institution_membership_roles(membership_id,role) values
 ('30000000-0000-4000-8000-000000000004','student'),('30000000-0000-4000-8000-000000000002','student');
insert into resourcehub_private.asset_rules(resource_id,asset_tag)
  select id,'Lab-'||right(id::text,1) from public.resources where institution_id='20000000-0000-4000-8000-000000000002';
update public.resources set approval_mode='automatic' where institution_id='20000000-0000-4000-8000-000000000002';
create function pg_temp.lab(action text,params jsonb default '{}',n int default 1) returns jsonb language sql as $$
  select public.lab_operations(action,params||jsonb_build_object('resource','40000000-0000-4000-8000-00000000000'||n))
$$;
create function pg_temp.times(days int) returns jsonb language sql as $$
 select jsonb_build_object('start',(current_date+days+time '10:00') at time zone 'Asia/Kolkata',
   'end',(current_date+days+time '11:00') at time zone 'Asia/Kolkata')
$$;
select ok(not has_function_privilege('anon','public.project_finance(text,jsonb)','execute'),'No anonymous grant access');
select ok(not has_table_privilege('authenticated','resourcehub_private.project_invoices','select'),'No direct invoice reads');
set local role authenticated;
select pg_temp.identity(4);
select set_config('test.project',public.research_hub('create','{"name":"Imaging","proposal":"Study surface patterns of polymers","budget":500}')#>>'{}',true);
create function pg_temp.finance(op text, params jsonb default '{}') returns jsonb language sql as $$
  select public.project_finance(op,params||jsonb_build_object('id',current_setting('test.project')))
$$;
select is(pg_temp.finance('allocate','{"centre":"CHEM","amount":"90"}'),'true'::jsonb,'Lead assigns grant');
select is(pg_temp.finance('event','{"key":"60000000-0000-4000-8000-000000000001","kind":"Experiment","description":"Sample preparation","date":"2030-06-01"}'),'true'::jsonb,'Lead shares plan');
select throws_ok($$select pg_temp.finance('event','{"kind":"Outcome","description":"Published results","date":"2030-06-01"}')$$,'P0001',null,'Outputs require linked sessions');
select is(jsonb_array_length(pg_temp.finance('ledger')->'events'),1,'Timeline persisted');
select pg_temp.identity(3);
select throws_ok($$select pg_temp.finance('ledger')$$,'42501',null,'Other staff cannot read project ledger');
select pg_temp.lab('settings',jsonb_build_object('pool','Benches','due',current_date+10,'turnaround',15,'grace',10),n)
  from generate_series(1,2) n;
select pg_temp.identity(4);
select set_config('test.request',(pg_temp.times(3)||jsonb_build_object('purpose','Measure stress on both samples',
  'items',(select jsonb_agg(v||jsonb_build_object('key',gen_random_uuid())) from jsonb_array_elements(pg_temp.lab('quote',pg_temp.times(3))) v)))::text,true);
select is(jsonb_array_length(pg_temp.lab('reserve',current_setting('test.request')::jsonb)),2,'Sessions created');
select set_config('test.session',(select id::text from public.bookings where requester_user_id=auth.uid() order by id limit 1),true);
select public.research_hub('link',jsonb_build_object('id',current_setting('test.project'),'booking',current_setting('test.session')));
select throws_ok($$select pg_temp.finance('submit',jsonb_build_object('booking',current_setting('test.session')))$$,'P0001',null,'Unreturned loans cannot be invoiced');
reset role;
-- Seed a synthetic commitment to exercise the finance review independently of handover.
insert into resourcehub_private.project_invoices(id,project_id,booking_id,campus_id,submitted_by,charge)
  values('70000000-0000-4000-8000-000000000001',current_setting('test.project')::uuid,current_setting('test.session')::uuid,
    '20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004',60);
set local role authenticated;
select pg_temp.identity(4);
select is((pg_temp.finance('ledger')->>'available')::numeric,30::numeric,'Commitment reserves funds');
select throws_ok($$select pg_temp.finance('allocate','{"centre":"CHEM","amount":40}')$$,'P0001',null,'Cannot underfund a commitment');
create function pg_temp.review(op text) returns jsonb language sql as $$
  select public.project_finance(op,'{"campus":"20000000-0000-4000-8000-000000000002","id":"70000000-0000-4000-8000-000000000001","receipt":"TEST-1"}')
$$;
select pg_temp.identity(1);
select throws_ok($$select pg_temp.review('review')$$,'42501',null,'No cross-campus review');
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.review('approve')$$,'42501',null,'No approval without MFA');
select pg_temp.identity(2);
select throws_ok($$select pg_temp.review('settle')$$,'P0001',null,'Approval precedes settlement');
select is(pg_temp.review('approve'),'true'::jsonb,'Host administrator approves');
select is(pg_temp.review('settle'),'true'::jsonb,'Host records a receipt');
select throws_ok($$select pg_temp.review('settle')$$,'P0001',null,'Cannot settle twice');
select pg_temp.identity(4);
select is((pg_temp.finance('ledger')->>'paid')::numeric,60::numeric,'Settled amount is spent');
select is((pg_temp.finance('ledger')->>'reserved')::numeric,0::numeric,'Settlement releases commitment');
select * from finish();
rollback;
