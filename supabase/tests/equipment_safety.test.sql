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
-- Recorded loan hours trigger the same disruption workflow as a repair.
insert into public.bookings(id,institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
select ('50000000-0000-4000-8000-00000000000'||n)::uuid,'20000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004',
 now()+make_interval(days=>n*2-3),now()+make_interval(days=>n*2-3,hours=>2),'Shared equipment for training.',
 case n when 1 then 'completed' else 'approved' end from generate_series(1,2)n;
insert into public.condition_reports(id,booking_id,phase,rating,checklist,recorded_by)
select ('60000000-0000-4000-8000-00000000000'||n)::uuid,'50000000-0000-4000-8000-000000000001',
  case n when 1 then 'check_out' else 'check_in' end,'good',array['Checked'],'10000000-0000-4000-8000-000000000004'
  from generate_series(1,2)n;
insert into public.handover_records(booking_id,institution_id,resource_id,student_user_id,check_out_report_id,
 check_in_report_id,checked_out_at,checked_in_at,check_in_deadline,returned_on_time,return_confirmed_at,return_confirmed_by,
 return_rating,return_notes)
select id,institution_id,resource_id,requester_user_id,'60000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000002',starts_at,ends_at,ends_at,true,ends_at,'10000000-0000-4000-8000-000000000003',
 'good','Ready to return.' from public.bookings where id='50000000-0000-4000-8000-000000000001';
update public.resources set training=array['Lab induction'],safety=array['Wear goggles'] where institution_id='20000000-0000-4000-8000-000000000002';
create function pg_temp.life(action text,params jsonb default '{}',n int default 1) returns jsonb language sql as $$
  select public.equipment_safety(action,params||jsonb_build_object('id','40000000-0000-4000-8000-00000000000'||n))
$$;
create function pg_temp.publish(n int) returns jsonb language sql as $$
  select pg_temp.life('publish',jsonb_build_object('revision',n,'note','Review the local safety procedure before starting.',
   'question','What must you wear?','answer','Goggles','video','https://host.example/video'))
$$;
select ok(not has_function_privilege('anon','public.equipment_safety(text,jsonb)','execute'),'No anonymous access');
select ok(not has_table_privilege('authenticated','resourcehub_private.lab_sop','select'),'No direct answer access');
set local role authenticated;
select pg_temp.identity(1);
select throws_ok($$select pg_temp.life('training')$$,'42501','Membership required.','Foreign staff denied');
select pg_temp.identity(3);
select is(jsonb_array_length(pg_temp.life('index','{"area":"equipment"}')),2,'Owner index');
select is(pg_temp.life('training')->'sop','null'::jsonb,'No placeholder procedure before publication');
select is(pg_temp.life('equipment')->'passport','null'::jsonb,'No phantom passport');
select pg_temp.life('passport','{"purchased":"2025-01-01","price":5000,"warranty":"2027-01-01","hours":1}');
select is(pg_temp.life('equipment')->'passport'->>'price','5000.00','Private price');
select is(pg_temp.life('equipment')->>'due','true','Service due after recorded use');
select is(pg_temp.life('equipment')->>'repair','true','Usage limit pauses the asset');
reset role;
select ok((select disrupted_at is not null from public.bookings where id='50000000-0000-4000-8000-000000000002'),'Existing reservations gain disruption priority');
set local role authenticated;
select pg_temp.life('stock','{"label":"Gloves","quantity":3,"minimum":5}');
select throws_ok($$select pg_temp.life('stock','{"label":"Gloves","quantity":5,"minimum":5}')$$,'P0001','Stock changed. Refresh before counting again.','Duplicate count rejected');
select pg_temp.life('stock',jsonb_build_object('label','Gloves','quantity',10,'minimum',5,'stamp',pg_temp.life('equipment')->'stock'->0->>'updated_at'));
select is(pg_temp.life('equipment')->'stock'->0->>'quantity','10','Current count accepted');
select pg_temp.life('assign','{"technician":"10000000-0000-4000-8000-000000000003","note":"Check bearings."}');
select set_config('life.job',pg_temp.life('equipment')->'orders'->0->>'id',true);
select pg_temp.identity(4);
select throws_ok($$select pg_temp.life('equipment')$$,'42501','Permission denied.','No student equipment access');
select throws_ok($$select pg_temp.life('report',jsonb_build_object('order',current_setting('life.job'),'amount',23,'note','Checked bearings.'))$$,
 '42501','Permission denied.','Only assigned technician can report');
select pg_temp.identity(3);
select pg_temp.life('report',jsonb_build_object('order',current_setting('life.job'),'amount',23,'note','Checked bearings.'));
select throws_ok($$select pg_temp.life('clear',jsonb_build_object('order',current_setting('life.job')))$$,
 'P0001','An independent reviewer and service report are required.','No self clearance');
select pg_temp.identity(2,'aal1');
select throws_ok($$select pg_temp.life('clear',jsonb_build_object('order',current_setting('life.job')))$$,
 'P0001','Two-step verification required.','MFA required');
select pg_temp.identity(2);
select pg_temp.life('clear',jsonb_build_object('order',current_setting('life.job')));
select is(pg_temp.life('equipment')->'orders'->0->>'cleared','true','Independent approval');
select is(pg_temp.life('equipment')->>'repair','false','Independent review releases preventive hold');
select pg_temp.identity(3);
select pg_temp.publish(0);
select pg_temp.identity(4);
select throws_ok($$select public.equipment_operations('40000000-0000-4000-8000-000000000001','request')$$,'P0001',
 'The student must pass the latest safety quiz first.','Legacy review request respects safety quiz');
select is(pg_temp.life('training')->'sop'->>'answer',null,'No answer disclosure');
select throws_ok($$select pg_temp.life('pass','{"revision":1,"answer":"wrong","confirm":"yes"}')$$,'P0001',
 'Review the procedure and try the question again.','Incorrect answer rejected');
select throws_ok($$select pg_temp.life('pass','{"revision":1,"answer":"goggles"}')$$,'P0001',
 'Review and accept the latest instructions.','Explicit acknowledgement required');
select pg_temp.life('pass','{"revision":1,"answer":"goggles","confirm":"yes"}');
select is(pg_temp.life('training')->>'qualified','false','Quiz alone insufficient');
select pg_temp.life('request');
select pg_temp.identity(3);
select pg_temp.life('verify',jsonb_build_object('member','30000000-0000-4000-8000-000000000004','until',now()+interval '6 months','confirm','yes'));
select pg_temp.identity(4);
select is(pg_temp.life('training')->>'qualified','true','Verified practical and quiz both satisfied');
select pg_temp.identity(3);
select pg_temp.publish(1);
select throws_ok($$select public.equipment_operations('40000000-0000-4000-8000-000000000001','verify',jsonb_build_object(
 'member','30000000-0000-4000-8000-000000000004','until',now()+interval '2 months'))$$,'P0001',
 'The student must pass the latest safety quiz first.','Legacy verification checks latest revision');
select pg_temp.identity(4);
select is(pg_temp.life('training')->>'qualified','false','Revision invalidates prior acknowledgements');
reset role;
-- Student from partner university also enrolled at host.
insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at) values
 ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','active',now(),now());
insert into public.institution_membership_roles(membership_id,role) values
 ('30000000-0000-4000-8000-000000000005','student'),('30000000-0000-4000-8000-000000000001','resource_owner');
insert into public.resources(id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,listed,hourly_rate,training,safety)
values ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Hydraulic press','Lab','Main','Shared instrument for visiting students.',true,50,
 array['Training'],array['Safety']);
insert into resourcehub_private.asset_clearance(resource_id,member_id,decision,valid_until,reviewer)
 values('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000005','verified',now()+interval '2 months','10000000-0000-4000-8000-000000000001');
insert into resourcehub_private.partnerships(from_id,to_id,requested_by,status) values ('20000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','active');
set local role authenticated;
select pg_temp.identity(2);
select pg_temp.life('recognize','{"source":"40000000-0000-4000-8000-000000000003"}');
select is(pg_temp.life('training')->>'qualified','false','Partner certificate cannot bypass local safety procedure');
select pg_temp.life('pass','{"revision":2,"answer":"goggles","confirm":"yes"}');
select is(pg_temp.life('training')->>'qualified','true','Equivalent training from active partner recognized');
reset role;
update resourcehub_private.partnerships set status='revoked' where from_id='20000000-0000-4000-8000-000000000001';
set local role authenticated;
select is(pg_temp.life('training')->>'qualified','false','Partnership revocation ends recognition immediately');
select pg_temp.identity(4);
select pg_temp.life('emergency','{"note":"Unsafe conditions in the main room."}');
reset role;
select is((select count(*)::integer from public.notifications where institution_id='20000000-0000-4000-8000-000000000002'
  and title='Critical safety report'),2,'Both manager and administrator alerted');
set local role authenticated;
select pg_temp.identity(3);
select pg_temp.life('retire','{"confirm":"yes","note":"Decommissioned and recycled."}',2);
select is(pg_temp.life('equipment','{}',2)->'passport'->>'retirement','Decommissioned and recycled.','Audit reason retained');
select throws_ok($$select public.restore_resource('40000000-0000-4000-8000-000000000002')$$,'23514',
  'A retired asset cannot be restored.','Retirement is permanent');
select * from finish();
rollback;
