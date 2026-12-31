-- Two universities, two eligible borrowers, one manager and an unrelated reviewer.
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
create function pg_temp.selection() returns jsonb language sql as $$
 select jsonb_build_object('resource','40000000-0000-4000-8000-000000000001',
    'starts',(current_date+4+time '10:00') at time zone 'Asia/Kolkata',
    'ends',(current_date+4+time '11:00') at time zone 'Asia/Kolkata')
$$;
create function pg_temp.book_it() returns uuid language sql as $$
 select public.request_resource_booking((pg_temp.selection()->>'resource')::uuid,(pg_temp.selection()->>'starts')::timestamptz,
    (pg_temp.selection()->>'ends')::timestamptz,'[Group request for 2 people] Research session in the optics lab',gen_random_uuid())
$$;
select ok(not has_function_privilege('anon','public.booking_intent(text,jsonb)','execute'),'No anonymous holds or guest lookups');
select ok(not has_table_privilege('authenticated','resourcehub_private.booking_guests','select'),'No direct access to the guest list');
set local role authenticated;
select pg_temp.identity(1);
select throws_ok($$select public.booking_intent('hold',pg_temp.selection())$$,'42501','Active student membership required.','Unrelated campus cannot block a slot');
select pg_temp.identity(4);
select is(public.booking_intent('check',pg_temp.selection())->>'can_hold','true','Eligible student can hold a slot');
select set_config('test.mine',(public.booking_intent('hold',pg_temp.selection())->'mine')::text,true);
select is(public.booking_intent('hold',pg_temp.selection())->'mine',current_setting('test.mine')::jsonb,'Holding again never extends the deadline');
select is(public.booking_intent('check',pg_temp.selection())->>'has_confirmed_conflict','false','Holder can proceed');
select pg_temp.identity(2);
select is(public.booking_intent('check',pg_temp.selection())->>'has_confirmed_conflict','true','Second user sees the hold');
select is(public.booking_intent('check',pg_temp.selection())->>'can_join_waiting_list','false','No queue created just for a form hold');
select throws_ok($$select public.booking_intent('hold',pg_temp.selection())$$,'23P01','Hold unavailable.','Competing hold denied');
select throws_ok($$select pg_temp.book_it()$$,'23P01',null,'Competing booking denied even via legacy API');
select throws_ok($$select public.join_resource_waiting_list((pg_temp.selection()->>'resource')::uuid,(pg_temp.selection()->>'starts')::timestamptz,(pg_temp.selection()->>'ends')::timestamptz)$$,'23P01',null,'No orphaned legacy waiting requests');
select pg_temp.identity(4);
select public.booking_intent('release',pg_temp.selection()||jsonb_build_object('issued',current_setting('test.mine')::jsonb->>'issued'));
select throws_ok($$select public.booking_intent('hold',pg_temp.selection())$$,'23P01','Hold unavailable.','Anti-hoarding timer survives release');
select pg_temp.identity(2);
select is(public.booking_intent('hold',pg_temp.selection())->>'has_confirmed_conflict','false','Another student can take the released slot');
select set_config('test.booking',pg_temp.book_it()::text,true);
select is(public.booking_intent('check',pg_temp.selection())->>'mine',null,'Successful booking consumes the hold');
select set_config('test.token',public.booking_intent('invite',jsonb_build_object('booking',current_setting('test.booking')))->>'token',true);
select pg_temp.identity(1);
select throws_ok($$select public.booking_intent('join',jsonb_build_object('token',current_setting('test.token')))$$,'42501','Group unavailable.','A token never grants access');
select pg_temp.identity(4);
select is(public.booking_intent('join',jsonb_build_object('token',current_setting('test.token')))->>'joined','true','Eligible guest can join');
select throws_ok($$select public.booking_intent('group',jsonb_build_object('booking',current_setting('test.booking')))$$,'42501','Group unavailable.','Guests cannot see other participants');
select is(public.booking_intent('join',jsonb_build_object('token',current_setting('test.token')))->>'joined','true','Guest sign-up retries are idempotent');
select is(public.booking_intent('leave',jsonb_build_object('token',current_setting('test.token')))->>'left','true','Guest can withdraw consent');
select is(public.booking_intent('inspect',jsonb_build_object('token',current_setting('test.token')))->>'joined','false','Guest consent withdrawn');
select is(public.booking_intent('join',jsonb_build_object('token',current_setting('test.token')))->>'joined','true','Guest can rejoin an active group');
select pg_temp.identity(3);
select is(public.booking_intent('group',jsonb_build_object('booking',current_setting('test.booking')))->'attendees'->0->>'eligible','true','Owner can verify roster');
select is(public.booking_intent('group',jsonb_build_object('booking',current_setting('test.booking')))->>'token',null,'Owner cannot share private link');
select pg_temp.identity(2);
select public.booking_intent('rotate',jsonb_build_object('booking',current_setting('test.booking')));
select pg_temp.identity(4);
select throws_ok($$select public.booking_intent('join',jsonb_build_object('token',current_setting('test.token')))$$,'42501','Group unavailable.','Revoked link no longer works');
select * from finish();
rollback;
