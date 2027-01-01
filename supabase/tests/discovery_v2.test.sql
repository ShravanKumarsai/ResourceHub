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
select ('40000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'20000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','Visitor instrument '||n,'Lab','Main','Shared instrument for visiting students.',true,50
from generate_series(1,14) n;
create function pg_temp.identity(n int, assurance text default 'aal2') returns void language plpgsql as $$
declare who text:='10000000-0000-4000-8000-00000000000'||n;
begin
 perform set_config('request.jwt.claim.sub',who,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',who,'role','authenticated','aal',assurance)::text,true);
end $$;
set local role anon;
select is((public.discovery_page('{"q":"Visitor instrument"}')->>'total')::int,14,'count before pagination');
select is(jsonb_array_length(public.discovery_page('{"q":"Visitor instrument"}')->'rows'),12,'bounded first page');
select is(jsonb_array_length(public.discovery_page('{"q":"Visitor instrument","page":2}')->'rows'),2,'second page');
select is((public.discovery_page('{"q":"Visitor instrument","max":"49.99"}')->>'total')::int,0,'pricing filter');
select is(jsonb_array_length(public.discovery_page('{"q":"missing-term","ids":["40000000-0000-4000-8000-000000000001"]}')->'selected'),1,'comparison survives a new search');
select ok(not has_function_privilege('anon','public.discovery_community(text,jsonb)','execute'),'anonymous users cannot write');
set local role authenticated;
select pg_temp.identity(3);
select public.discovery_community('save','{"label":"My filters","filters":"q=example"}');
select is(public.discovery_page('{}')#>>'{saved,0,label}','My filters','saved search belongs to its creator');
select public.discovery_community('request','{"id":"20000000-0000-4000-8000-000000000002","label":"Gas analyser"}');
select throws_ok($$select public.discovery_community('request','{"id":"20000000-0000-4000-8000-000000000001","label":"Gas analyser"}')$$,'42501',null,'no request outside active campus');
select throws_ok($$select public.discovery_community('rate','{"id":"40000000-0000-4000-8000-000000000001","stars":5}')$$,'42501',null,'cannot rate without qualifying booking');
select pg_temp.identity(2);
select is(jsonb_array_length(public.discovery_page('{}')->'saved'),0,'private searches stay private');
select is(public.discovery_page('{}')#>>'{demand,0,label}','Gas analyser','campus admin can read aggregate demand');
select pg_temp.identity(1);
select is(jsonb_array_length(public.discovery_page('{}')->'demand'),0,'other campus admins cannot see demand');
select * from finish();
rollback;
