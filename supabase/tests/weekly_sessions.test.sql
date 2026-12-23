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
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009811',true);
select lives_ok($$select public.request_weekly_sessions(
 '00000000-0000-4000-8000-000000009821',current_date+10+time '10:00',current_date+10+time '11:00','Weekly research project',
 array['12345678-1234-4000-8000-000000000001','12345678-1234-4000-8000-000000000002']::uuid[])$$,'Two weekly bookings');
select lives_ok($$select public.request_weekly_sessions(
 '00000000-0000-4000-8000-000000009821',current_date+10+time '10:00',current_date+10+time '11:00','Weekly research project',
 array['12345678-1234-4000-8000-000000000001','12345678-1234-4000-8000-000000000002']::uuid[])$$,'Retry is idempotent');
select is((select count(*) from public.bookings),2::bigint,'Only two sessions exist');
select throws_ok($$select public.request_weekly_sessions(
 '00000000-0000-4000-8000-000000009821',current_date+3+time '10:00',current_date+3+time '11:00','Project with a later conflict',
 array[gen_random_uuid(),gen_random_uuid()])$$,'23P01','You already have an overlapping booking for this resource.','Week two conflicts');
select is((select count(*) from public.bookings),2::bigint,'Entire attempted series rolls back');
select * from finish();
rollback;
