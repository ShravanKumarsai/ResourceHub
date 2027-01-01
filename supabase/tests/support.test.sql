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
insert into resourcehub_private.pilot_operators(person,until_at)
values ('10000000-0000-4000-8000-000000000001',now()+interval '1 hour');
set local role authenticated;
select pg_temp.identity(3,'aal1');
select ok(not has_function_privilege('anon','public.support_action(text,jsonb)','execute'),'No anonymous tickets');
select ok(not has_table_privilege('authenticated','resourcehub_private.help_messages','select'),'No direct read');
select throws_ok($$select public.support_action('create','{"subject":"Login","body":"   "}')$$,'22023',null,'No empty messages');
select throws_ok($$select public.support_action('create','{"subject":"Login","body":"Help","campus":"20000000-0000-4000-8000-000000000001"}')$$,'42501',null,'Current membership required');
select set_config('test.help', public.support_action('create','{"subject":"Login","body":"Help","campus":"20000000-0000-4000-8000-000000000002"}')->>'id',true);
select set_config('test.platform', public.support_action('create','{"subject":"Catalogue","body":"Missing category"}')->>'id',true);
create function pg_temp.read_ticket(staff boolean default true, platform boolean default false) returns jsonb language sql as $$
 select public.support_snapshot(jsonb_build_object('id',current_setting(case when platform then 'test.platform' else 'test.help' end),
 'view',case when staff then 'staff' else 'own' end))
$$;
create function pg_temp.act_ticket(op text, rev int) returns jsonb language sql as $$
 select public.support_action(op,jsonb_build_object('id',current_setting('test.help'),'body','A reply','revision',rev))
$$;
select is(pg_temp.read_ticket(false)->>'total','2','Requester sees both tickets');
select is(pg_temp.read_ticket(false)#>>'{ticket,messages,0,body}','Help','Correct body');
select pg_temp.identity(4);
select is(pg_temp.read_ticket(false)->>'ticket',null,'Other requester blocked');
select throws_ok($$select pg_temp.act_ticket('reply',1)$$,'42501',null,'Cannot reply to other accounts');
select pg_temp.identity(1);
select is(pg_temp.read_ticket()->>'ticket',null,'Platform operator cannot access another campus');
select is(pg_temp.read_ticket(true,true)#>>'{ticket,subject}','Catalogue','Operator can access platform tickets');
select pg_temp.identity(2,'aal1');
select is(pg_temp.read_ticket()->>'ticket',null,'MFA required to read');
select throws_ok($$select pg_temp.act_ticket('reply',1)$$,'42501',null,'MFA required to reply');
select pg_temp.identity(2);
select is(pg_temp.read_ticket(true,true)->>'ticket',null,'Campus admin cannot read platform tickets');
select is(pg_temp.read_ticket()->>'total','1','Only assigned campus tickets');
select is(public.support_snapshot('{"pilot":"20000000-0000-4000-8000-000000000002"}')->>'waiting','1','Pilot count');
select throws_ok($$select public.support_snapshot('{"pilot":"20000000-0000-4000-8000-000000000001"}')$$,'42501',null,'No cross-campus pilot');
select is(pg_temp.act_ticket('reply',1)->>'state','answered','Admin replies');
select throws_ok($$select pg_temp.act_ticket('reply',1)$$,'40001',null,'Stale revision blocked');
select pg_temp.identity(3);
select is(pg_temp.read_ticket(false)#>>'{ticket,messages,1,staff}','true','Verified staff reply');
select is(pg_temp.act_ticket('close',2)->>'state','closed','Requester closes ticket');
select pg_temp.identity(2);
select throws_ok($$select pg_temp.act_ticket('reopen',3)$$,'42501',null,'Staff cannot reopen');
select pg_temp.identity(3);
select is(pg_temp.act_ticket('reopen',3)->>'state','waiting','Requester reopens ticket');
reset role;
update resourcehub_private.pilot_operators set until_at=now()-interval '1 hour' where person='10000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.identity(1);
select is(pg_temp.read_ticket(true,true)->>'ticket',null,'Expired operator cannot access tickets');
select * from finish();
rollback;
