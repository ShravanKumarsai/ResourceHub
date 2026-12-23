BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT no_plan();

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES
  ('00000000-0000-4000-8000-000000009811', 'authenticated', 'authenticated',
    'availability-student-a@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009812', 'authenticated', 'authenticated',
    'availability-student-b@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009813', 'authenticated', 'authenticated',
    'availability-student-other@example.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000009814', 'authenticated', 'authenticated',
    'availability-resource-owner@example.invalid', '', now(), '{}', '{}', now(), now());

INSERT INTO public.institutions (id, name, slug)
VALUES
  ('00000000-0000-4000-8000-000000009815', 'Availability Test Institution', 'availability-test'),
  ('00000000-0000-4000-8000-000000009816', 'Availability Other Institution', 'availability-other');

INSERT INTO public.institution_memberships (
  id, institution_id, user_id, status, reviewed_at, verified_at
)
VALUES
  ('00000000-0000-4000-8000-000000009817',
    '00000000-0000-4000-8000-000000009815',
    '00000000-0000-4000-8000-000000009811', 'active', now(), now()),
  ('00000000-0000-4000-8000-000000009818',
    '00000000-0000-4000-8000-000000009815',
    '00000000-0000-4000-8000-000000009812', 'active', now(), now()),
  ('00000000-0000-4000-8000-000000009819',
    '00000000-0000-4000-8000-000000009816',
    '00000000-0000-4000-8000-000000009813', 'active', now(), now()),
  ('00000000-0000-4000-8000-000000009820',
    '00000000-0000-4000-8000-000000009815',
    '00000000-0000-4000-8000-000000009814', 'active', now(), now());

INSERT INTO public.institution_membership_roles (membership_id, role)
VALUES
  ('00000000-0000-4000-8000-000000009817', 'student'),
  ('00000000-0000-4000-8000-000000009818', 'student'),
  ('00000000-0000-4000-8000-000000009819', 'student'),
  ('00000000-0000-4000-8000-000000009820', 'resource_owner');

INSERT INTO public.resources (
  id, institution_id, owner_membership_id, owner_user_id, name, category,
  location, description, approval_mode, listed
)
VALUES
  ('00000000-0000-4000-8000-000000009821',
    '00000000-0000-4000-8000-000000009815',
    '00000000-0000-4000-8000-000000009820',
    '00000000-0000-4000-8000-000000009814',
    'Availability test machine', 'Equipment', 'Test lab',
    'A test resource with sufficient description length.', 'owner', true),
  ('00000000-0000-4000-8000-000000009822',
    '00000000-0000-4000-8000-000000009816',
    '00000000-0000-4000-8000-000000009819',
    '00000000-0000-4000-8000-000000009813',
    'Other institution machine', 'Equipment', 'Other lab',
    'A test resource with sufficient description length.', 'owner', true);

update public.resources set name='Hydraulic press', training=array['Manager induction'], safety=array['Read the safety sheet']
 where id='00000000-0000-4000-8000-000000009821';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009811',true);
select is(public.equipment_operations('00000000-0000-4000-8000-000000009821','request')->>'status','pending','Hydraulic equipment requires review');
select throws_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009821','verify','{}')$$,'42501','Equipment unavailable.','Students cannot verify themselves');
select throws_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009821','schedule','{}')$$,'42501','Equipment unavailable.','Students cannot block equipment');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009813',true);
select is(public.equipment_operations('00000000-0000-4000-8000-000000009821')->'reviews',null::jsonb,'No outsider access to requests');
select throws_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009821','request')$$,'42501','Training review unavailable.','No cross-campus verification');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009814',true);
select lives_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009821','schedule',
  jsonb_build_object('start',current_date+12+time '10:00','end',current_date+12+time '12:00','note','Service'))$$,'Owner schedules maintenance');
select lives_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009821','verify',
  jsonb_build_object('member','00000000-0000-4000-8000-000000009817','until',now()+interval '15 days'))$$,'Owner grants expiring clearance');
reset role;
create function pg_temp.reserve(d integer) returns void language sql as $$
 insert into public.bookings(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
 values('00000000-0000-4000-8000-000000009815','00000000-0000-4000-8000-000000009821',
 '00000000-0000-4000-8000-000000009817','00000000-0000-4000-8000-000000009811',current_date+d+time '10:00',current_date+d+time '11:00','Equipment verification test','approved')
$$;
select throws_ok('select pg_temp.reserve(12)','23514','Maintenance is scheduled for this time.','Service blocks booking');
select throws_ok('select pg_temp.reserve(17)','42501','Safety clearance required.','Expired training blocks approval');
select lives_ok('select pg_temp.reserve(11)','Valid training allows booking');
select lives_ok($$select public.equipment_operations('00000000-0000-4000-8000-000000009821','decline',
  jsonb_build_object('member','00000000-0000-4000-8000-000000009817'))$$,'Owner can revoke training');
select throws_ok('select pg_temp.reserve(13)','42501','Safety clearance required.','Revocation takes effect immediately');
update public.resources set name='Heavy machinery', description='Renamed equipment with manager training.'
 where id='00000000-0000-4000-8000-000000009821';
select throws_ok('select pg_temp.reserve(13)','42501','Safety clearance required.','Renaming cannot remove mandatory review');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009811',true);
select is((select count(*) from public.training_tasks(false)),1::bigint,'Borrower can see clearance task after revocation');
select is((select count(*) from public.training_tasks(true)),0::bigint,'Borrower cannot see manager training tasks');
reset role;
select * from finish();
rollback;
