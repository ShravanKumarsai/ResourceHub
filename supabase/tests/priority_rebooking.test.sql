begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-4000-8000-000000009601', 'authenticated', 'authenticated',
    'operational-student-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009602', 'authenticated', 'authenticated',
    'operational-manager-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009603', 'authenticated', 'authenticated',
    'operational-manager-b@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009604', 'authenticated', 'authenticated',
    'operational-outsider@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009605', 'authenticated', 'authenticated',
    'operational-student-b@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009606', 'authenticated', 'authenticated',
    'operational-admin-a@example.invalid', '', now(), '{}', '{}', now(), now());

insert into public.institutions (id, name, slug)
values
  ('00000000-0000-4000-8000-000000009611', 'Operational Test A', 'operational-test-a'),
  ('00000000-0000-4000-8000-000000009612', 'Operational Test B', 'operational-test-b');

insert into public.institution_memberships (
  id, institution_id, user_id, status, requested_role, reviewed_at, verified_at
)
values
  ('00000000-0000-4000-8000-000000009621',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009601', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009622',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009602', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009623',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009603', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009624',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009604', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009625',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009605', 'active', null, now(), now()),
  ('00000000-0000-4000-8000-000000009626',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009606', 'active', null, now(), now());

insert into public.institution_membership_roles (membership_id, role)
values
  ('00000000-0000-4000-8000-000000009621', 'student'),
  ('00000000-0000-4000-8000-000000009622', 'resource_owner'),
  ('00000000-0000-4000-8000-000000009623', 'resource_owner'),
  ('00000000-0000-4000-8000-000000009625', 'student'),
  ('00000000-0000-4000-8000-000000009626', 'institution_admin');

insert into public.resources (
  id, institution_id, owner_membership_id, owner_user_id, name, category,
  location, description, approval_mode, listed
)
values
  ('00000000-0000-4000-8000-000000009631',
    '00000000-0000-4000-8000-000000009611',
    '00000000-0000-4000-8000-000000009622',
    '00000000-0000-4000-8000-000000009602',
    'Operational resource A', 'Equipment', 'Test lab',
    'A test resource with sufficient description length.', 'owner', true),
  ('00000000-0000-4000-8000-000000009632',
    '00000000-0000-4000-8000-000000009612',
    '00000000-0000-4000-8000-000000009623',
    '00000000-0000-4000-8000-000000009603',
    'Operational resource B', 'Equipment', 'Test lab',
    'A test resource with sufficient description length.', 'owner', true);

insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,approval_mode,listed)
select v.id::uuid,institution_id,owner_membership_id,owner_user_id,v.title,category,location,description,v.policy,true
from public.resources cross join (values ('00000000-0000-4000-8000-000000009633','Owner alternative','owner'),
  ('00000000-0000-4000-8000-000000009634','Instant alternative','automatic')) v(id,title,policy) where public.resources.id='00000000-0000-4000-8000-000000009631';

-- Two confirmed students want the same hour. The later confirmation saves
-- first, and a third person is already waiting for the hour.
insert into public.institution_membership_roles(membership_id,role) values
  ('00000000-0000-4000-8000-000000009624','student'),('00000000-0000-4000-8000-000000009626','student');
insert into public.bookings(id,institution_id,resource_id,requester_membership_id,requester_user_id,
  starts_at,ends_at,purpose,status,reviewed_at,reviewed_by)
select id::uuid,'00000000-0000-4000-8000-000000009611','00000000-0000-4000-8000-000000009631',member::uuid,person::uuid,
  current_date+d+time '10:00',current_date+d+time '11:00','Confirmed training session',state,
  now()-age*interval '1 day','00000000-0000-4000-8000-000000009602'
from (values
  ('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009621','00000000-0000-4000-8000-000000009601',3,'approved',3),
  ('00000000-0000-4000-8000-000000009642','00000000-0000-4000-8000-000000009624','00000000-0000-4000-8000-000000009604',4,'approved',2),
  ('00000000-0000-4000-8000-000000009643','00000000-0000-4000-8000-000000009621','00000000-0000-4000-8000-000000009601',5,'approved',1),
  ('00000000-0000-4000-8000-000000009644','00000000-0000-4000-8000-000000009621','00000000-0000-4000-8000-000000009601',6,'pending',0)
) f(id,member,person,d,state,age);
insert into public.waiting_list_entries(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,status)
  select '00000000-0000-4000-8000-000000009611','00000000-0000-4000-8000-000000009631','00000000-0000-4000-8000-000000009626','00000000-0000-4000-8000-000000009606',current_date+d+time '10:00',current_date+d+time '11:00','waiting'
  from (values(3),(7)) v(d);
insert into resourcehub_private.notification_scheduled_events(booking_id,event_type,recipient_id,institution_id)
  values('00000000-0000-4000-8000-000000009641','booking_start_reminder','00000000-0000-4000-8000-000000009601','00000000-0000-4000-8000-000000009611');
select ok(not has_function_privilege('authenticated','resourcehub_private.apply_repair_preferences(public.resources)','EXECUTE'),
  'Clients cannot trigger priority processing');
select ok(not has_function_privilege('anon','public.set_repair_preference(uuid,timestamptz,timestamptz,boolean,numeric)','EXECUTE'),
  'Anonymous users cannot schedule a move');
select ok(not has_column_privilege('authenticated','public.bookings','auto_move_rate','UPDATE'),
  'Direct writes cannot enable automatic moves');
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select throws_ok($$select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+7+time '10:00',current_date+7+time '11:00',true,0)$$,'42501',null,'Students cannot volunteer another student');
select public.set_repair_preference('00000000-0000-4000-8000-000000009642',current_date+7+time '10:00',current_date+7+time '11:00',true,0);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select throws_ok($$select public.set_repair_preference('00000000-0000-4000-8000-000000009644',current_date+7+time '10:00',current_date+7+time '11:00',true,0)$$,'22023',null,'Pending sessions cannot acquire a confirmation');
select throws_ok($$select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+7+time '10:00',current_date+7+time '12:00',true,0)$$,'22023',null,'Duration cannot exceed original approval');
select throws_ok($$select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+7+time '10:00',current_date+7+time '11:00',true,10)$$,'P0001',null,'A stale displayed rate cannot authorize a move');
select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+7+time '10:00',current_date+7+time '11:00',true,0);
select public.set_repair_preference('00000000-0000-4000-8000-000000009643',current_date+8+time '10:00',current_date+8+time '11:00',true,0);
select public.save_repair_preference('00000000-0000-4000-8000-000000009643',current_date+8+time '10:00',current_date+8+time '11:00');
select ok((select auto_move_rate is null from public.bookings where id='00000000-0000-4000-8000-000000009643'),'Manual saves revoke previous consent');
select is((select starts_at::date from public.bookings where id='00000000-0000-4000-8000-000000009641'),current_date+3,'Resource remains blocked until repair');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select resourcehub_private.advance_queue('00000000-0000-4000-8000-000000009631');
select ok((select status='approved' and reviewed_by='00000000-0000-4000-8000-000000009602' and preferred_start is null
  and auto_move_rate is null and disrupted_at is null and repair_move_result='moved'
  and starts_at=current_date+7+time '10:00' and ends_at=current_date+7+time '11:00'
  from public.bookings where id='00000000-0000-4000-8000-000000009641'),'First confirmation wins the exact time and keeps its identity and approval');
select ok((select status='approved' and starts_at=current_date+4+time '10:00'
  and repair_move_result='conflict' and preferred_start is not null and auto_move_rate is null
  from public.bookings where id='00000000-0000-4000-8000-000000009642'),'Other student retains original slot and can review manually');
select ok((select status='waiting' from public.waiting_list_entries where starts_at::date=current_date+7),
  'Waiting list cannot preempt a priority move');
select ok((select status='offered' from public.waiting_list_entries where starts_at::date=current_date+3),
  'Waiting list receives the released slot');
select is((select starts_at::date from public.bookings where id='00000000-0000-4000-8000-000000009643'),current_date+5,'Old preferences remain manual');
select ok(not exists(select from resourcehub_private.notification_scheduled_events where booking_id='00000000-0000-4000-8000-000000009641'),
  'Old reminder no longer suppresses reminders for the new time');
select is((select count(*) from public.notifications where recipient_id='00000000-0000-4000-8000-000000009601' and title='Preferred time confirmed' and body like '%IST%'),
  1::bigint,'Student gets one confirmation in IST');
select ok(exists(select from public.notifications where recipient_id='00000000-0000-4000-8000-000000009604' and details->>'outcome'='conflict'),
  'Unsuccessful move has an actionable notice');
select ok(exists(select from public.notifications where recipient_id='00000000-0000-4000-8000-000000009602' and title='Priority rescheduling complete'),
  'Manager receives the results');
select is((select count(*) from public.activity_events where event_type='repair_rebooking'),2::bigint,'Both attempts are recorded');

-- A later incident must not reapply consent that has already been consumed.
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select is((select count(*) from public.activity_events where event_type='repair_rebooking'),2::bigint,'No repeat on a later repair');
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+9+time '10:00',current_date+9+time '11:00',true,0);
select public.set_repair_preference('00000000-0000-4000-8000-000000009643',current_date+10+time '10:00',current_date+10+time '11:00',true,0);
select public.set_repair_preference('00000000-0000-4000-8000-000000009643',null,null,false,null);
reset role;
update public.resources set hourly_rate=hourly_rate+1 where id='00000000-0000-4000-8000-000000009631';
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select ok((select repair_move_result='price' and starts_at::date=current_date+7 from public.bookings where id='00000000-0000-4000-8000-000000009641'),
  'A price increase requires manual review');
select ok((select preferred_start is null and auto_move_rate is null and starts_at::date=current_date+5 from public.bookings where id='00000000-0000-4000-8000-000000009643'),
  'Clearing the preference also clears automation');

update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+11+time '10:00',current_date+11+time '11:00',true,1);
select public.set_repair_preference('00000000-0000-4000-8000-000000009643',current_date+12+time '10:00',current_date+12+time '11:00',true,1);
update public.bookings set preferred_start=now()-interval '1 hour',preferred_end=now() where id='00000000-0000-4000-8000-000000009643';
insert into resourcehub_private.asset_rules(resource_id,require_review) values ('00000000-0000-4000-8000-000000009631',true);
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select is((select repair_move_result from public.bookings where id='00000000-0000-4000-8000-000000009641'),'eligibility','Training is rechecked');
select is((select repair_move_result from public.bookings where id='00000000-0000-4000-8000-000000009643'),'expired','An expired time stays unbooked');

update resourcehub_private.asset_rules set require_review=false where resource_id='00000000-0000-4000-8000-000000009631';
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
select public.set_repair_preference('00000000-0000-4000-8000-000000009641',current_date+13+time '10:00',current_date+13+time '11:00',true,1);
select public.set_repair_preference('00000000-0000-4000-8000-000000009643',current_date+14+time '10:00',current_date+14+time '11:00',true,1);
select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009641','00000000-0000-4000-8000-000000009633',current_date+15+time '10:00',current_date+15+time '11:00','Use another lab during maintenance');
insert into resourcehub_private.maintenance_windows(resource_id,starts_at,ends_at,note)
  values ('00000000-0000-4000-8000-000000009631',current_date+14+time '10:00',current_date+14+time '11:00','Scheduled service');
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select is((select repair_move_result from public.bookings where id='00000000-0000-4000-8000-000000009641'),'replacement','Outstanding alternative request takes precedence');
select is((select repair_move_result from public.bookings where id='00000000-0000-4000-8000-000000009643'),'unavailable','Scheduled service is never displaced');

-- Rank by the student's chosen order, then stop after exactly one success.
select ok(not has_function_privilege('anon','public.set_ranked_repair_preferences(uuid,timestamptz[],timestamptz[],boolean,numeric)','EXECUTE'),
  'Anonymous users cannot rank preferences');
select ok(not has_column_privilege('authenticated','public.bookings','repair_backups','UPDATE'),
  'Backup times cannot be written directly');
update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);

-- Use day offsets to express the ranking. The wrapper runs as the caller.
create function pg_temp.rank_times(id uuid,days integer[],automatic boolean default true)
returns void language sql as $$
  select public.set_ranked_repair_preferences(id,
    array(select current_date+d+time '10:00' from unnest(days) d),
    array(select current_date+d+time '11:00' from unnest(days) d),automatic,1)
$$;
select throws_ok($$select pg_temp.rank_times('00000000-0000-4000-8000-000000009642',array[20,21])$$,'42501',null,'Ranked changes require ownership');
select throws_ok($$select pg_temp.rank_times('00000000-0000-4000-8000-000000009644',array[20,21])$$,'22023',null,'A pending booking cannot use ranked automation');
select throws_ok($$select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[20,21,22,23])$$,'22023',null,'Maximum three choices');
select throws_ok($$select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[14,7])$$,'23P01',null,'Must include an open option');
select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[20,14,18]);
select throws_ok($$select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[19,20,19])$$,'22023',null,'Non-adjacent duplicates rejected');
select throws_ok($$select public.set_ranked_repair_preferences('00000000-0000-4000-8000-000000009643',
  array[now()],array[]::timestamptz[],true,1)$$,'22023',null,'Incomplete pairs rejected');
select throws_ok($$select public.set_ranked_repair_preferences('00000000-0000-4000-8000-000000009643',
  array[current_date+20+time '10:00',current_date+21+time '10:00'],
  array[current_date+20+time '11:00',current_date+21+time '12:00'],true,1)$$,'22023',null,'Every choice respects the approved duration');
select ok((select preferred_start::date=current_date+20 and jsonb_array_length(repair_backups)=2
  from public.bookings where id='00000000-0000-4000-8000-000000009643'),'An invalid edit keeps all previous choices');

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select pg_temp.rank_times('00000000-0000-4000-8000-000000009642',array[20,19,18]);
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009602',true);
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select ok((select starts_at::date=current_date+20 and repair_attempts=array['moved'] and repair_backups='[]'
  from public.bookings where id='00000000-0000-4000-8000-000000009642'),'First confirmed student wins first choice ahead of earlier dates');
select ok((select starts_at::date=current_date+18 and repair_attempts=array['conflict','unavailable','moved']
  and repair_backups='[]' and preferred_start is null and auto_move_rate is null and status='approved'
  from public.bookings where id='00000000-0000-4000-8000-000000009643'),'Second student skips the collision and service window and gets choice three');
select is((select count(*) from public.notifications where details->>'bookingId'='00000000-0000-4000-8000-000000009643'
  and body like '%choice 3%' and title='Preferred time confirmed'),1::bigint,'One confirmation for the successful choice');
select ok(not exists(select from public.bookings where starts_at::date=current_date+19),'Unused choices never hold slots');

update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009604',true);
select pg_temp.rank_times('00000000-0000-4000-8000-000000009642',array[14,21]);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009601',true);
select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[22,23,24]);
update public.bookings set preferred_start=now()-interval '1 hour',preferred_end=now() where id='00000000-0000-4000-8000-000000009643';
insert into resourcehub_private.maintenance_windows(resource_id,starts_at,ends_at,note)
  values ('00000000-0000-4000-8000-000000009631',current_date+21+time '10:00',current_date+21+time '11:00','Scheduled service');
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select ok((select starts_at::date=current_date+20 and status='approved' and jsonb_array_length(repair_backups)=1
  and auto_move_rate is null and repair_attempts=array['unavailable','unavailable']
  from public.bookings where id='00000000-0000-4000-8000-000000009642'),'No available choice retains original and list for manual review');
select ok((select starts_at::date=current_date+23 and repair_attempts=array['expired','moved']
  from public.bookings where id='00000000-0000-4000-8000-000000009643'),'Expired first choice falls through, no third attempt');

update public.resources set under_repair=true where id='00000000-0000-4000-8000-000000009631';
select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[24,25]);
select public.save_repair_preference('00000000-0000-4000-8000-000000009643',current_date+26+time '10:00',current_date+26+time '11:00');
select ok((select auto_move_rate is null and repair_backups='[]' from public.bookings where id='00000000-0000-4000-8000-000000009643'),'Legacy manual saves remove all automatic backups');
select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[24,25]);
select pg_temp.rank_times('00000000-0000-4000-8000-000000009643','{}',false);
select ok((select preferred_start is null and auto_move_rate is null and repair_backups='[]' from public.bookings where id='00000000-0000-4000-8000-000000009643'),'Empty list revokes all choices');
select pg_temp.rank_times('00000000-0000-4000-8000-000000009643',array[24,25],false);
update public.resources set under_repair=false where id='00000000-0000-4000-8000-000000009631';
select ok((select starts_at::date=current_date+23 and jsonb_array_length(repair_backups)=1 and repair_attempts='{}'
  from public.bookings where id='00000000-0000-4000-8000-000000009643'),'Manual ranked preferences remain available for review');
select * from finish();
rollback;
