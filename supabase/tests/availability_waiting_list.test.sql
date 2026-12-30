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

INSERT INTO public.bookings (
  id, institution_id, resource_id, requester_membership_id, requester_user_id,
  starts_at, ends_at, purpose, status
)
VALUES
  ('00000000-0000-4000-8000-000000009823',
    '00000000-0000-4000-8000-000000009815',
    '00000000-0000-4000-8000-000000009821',
    '00000000-0000-4000-8000-000000009817',
    '00000000-0000-4000-8000-000000009811',
    '2035-01-02 10:00:00+05:30', '2035-01-02 12:00:00+05:30',
    'Confirmed availability test booking', 'approved'),
  ('00000000-0000-4000-8000-000000009824',
    '00000000-0000-4000-8000-000000009815',
    '00000000-0000-4000-8000-000000009821',
    '00000000-0000-4000-8000-000000009817',
    '00000000-0000-4000-8000-000000009811',
    '2035-01-02 13:00:00+05:30', '2035-01-02 14:00:00+05:30',
    'Pending availability test booking', 'pending');

set local role anon;
select is(public.catalogue_window('00000000-0000-4000-8000-000000009821','2035-01-02','08:00','10:00',120),
  null::jsonb,'No catalogue times for anonymous visitors');
reset role;
-- The schedule has the same authorization as the picker and no identities.
select ok(not has_function_privilege('anon','public.resource_week_schedule(uuid,date)','execute'),
  'Anonymous visitors cannot retrieve a member schedule');
select ok(not has_table_privilege('authenticated','resourcehub_private.maintenance_windows','select'),
  'Maintenance details stay private');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009813',true);
select throws_ok($$select * from public.resource_week_schedule('00000000-0000-4000-8000-000000009821')$$,
  '42501','Schedule unavailable.','Membership in a different institution is insufficient');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009812',true);
select is(public.catalogue_window('00000000-0000-4000-8000-000000009822','2035-01-02','08:00','10:00',120),
  null::jsonb,'No catalogue times for other campuses');
select is(public.catalogue_window('00000000-0000-4000-8000-000000009821','2035-01-02','08:00','10:00',120)->>'kind',
  'match','A contiguous two-hour session fits exactly');
select is(public.catalogue_window('00000000-0000-4000-8000-000000009821','2035-01-02','12:00','14:00',120)->>'start',
  '14:00','A pending request splits openings and a nearby option follows');
-- The picker rolls over at midnight in India even when the test runner uses UTC.
select throws_ok($$select * from public.resource_week_schedule('00000000-0000-4000-8000-000000009821',
  (statement_timestamp() at time zone 'Asia/Kolkata')::date-1)$$,
  '22023','Date outside the booking calendar.','Cannot browse historical weeks');
select is((select count(*) from public.resource_week_schedule('00000000-0000-4000-8000-000000009821')),
  7::bigint,'Week view defaults to seven local dates');
select is((select count(*) from public.resource_week_schedule('00000000-0000-4000-8000-000000009821',
  (statement_timestamp() at time zone 'Asia/Kolkata')::date+3650)),
  1::bigint,'The last week stops at the picker horizon');
select throws_ok($$select * from public.resource_week_schedule('00000000-0000-4000-8000-000000009821',
  (statement_timestamp() at time zone 'Asia/Kolkata')::date+3651)$$,
  '22023','Date outside the booking calendar.','Cannot browse beyond the last bookable day in IST');
select is((select periods from public.resource_week_schedule('00000000-0000-4000-8000-000000009821','2035-01-02')
  where day='2035-01-02'), (select jsonb_agg(jsonb_build_object('step',30,'state',kind,'start',a,'end',b) order by a)
  from (values ('Open','2035-01-02 08:00+05:30'::timestamptz,'2035-01-02 10:00+05:30'::timestamptz),
    ('Confirmed','2035-01-02 10:00+05:30','2035-01-02 12:00+05:30'),('Open','2035-01-02 12:00+05:30','2035-01-02 13:00+05:30'),
    ('Pending','2035-01-02 13:00+05:30','2035-01-02 14:00+05:30'),('Open','2035-01-02 14:00+05:30','2035-01-02 20:00+05:30')
  ) as expected(kind,a,b)), 'Another student sees only time and status, with open gaps and a separate pending request');
reset role;

insert into public.bookings(institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
select institution_id,resource_id,requester_membership_id,requester_user_id,
  '2035-02-01 23:15+05:30','2035-02-02 01:15+05:30','Overnight measurement run','approved'
from public.bookings where id='00000000-0000-4000-8000-000000009823';
insert into resourcehub_private.maintenance_windows(resource_id,starts_at,ends_at,note)
values ('00000000-0000-4000-8000-000000009821','2035-02-02 11:00+05:30','2035-02-02 12:00+05:30','Private staff note');
select is((select count(*) from public.resource_week_schedule('00000000-0000-4000-8000-000000009821','2035-02-01')
  where periods @> '[{"state":"Confirmed"}]'),2::bigint,'Overnight sessions appear on both dates even outside picker hours');
select ok((select periods @> '[{"state":"Maintenance"}]' and periods::text not like '%Private staff note%'
  and (periods->0->>'end')::timestamptz='2035-02-02 01:15+05:30'::timestamptz
  from public.resource_week_schedule('00000000-0000-4000-8000-000000009821','2035-02-02') where day='2035-02-02'),
  'Maintenance is distinguished without notes and the precise overnight end is preserved');

SELECT ok(
  (SELECT count(*) = 10
   FROM pg_catalog.pg_attribute AS attribute
   WHERE attribute.attrelid = 'public.waiting_list_entries'::regclass
     AND attribute.attname = ANY (ARRAY[
       'id', 'institution_id', 'resource_id', 'requester_membership_id',
       'requester_user_id', 'starts_at', 'ends_at', 'status', 'created_at',
       'updated_at'
     ])
     AND NOT attribute.attisdropped),
  'The pre-existing waiting-list table exposes every column used by its RPCs'
);
SELECT ok(
  (SELECT relation.relrowsecurity
   FROM pg_catalog.pg_class AS relation
   WHERE relation.oid = 'public.waiting_list_entries'::regclass),
  'The pre-existing waiting-list table retains row-level security'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_row
    WHERE index_row.indrelid = 'public.waiting_list_entries'::regclass
      AND index_row.indisunique
      AND index_row.indisvalid
      AND pg_catalog.pg_get_indexdef(index_row.indexrelid)
        LIKE '%(resource_id, requester_user_id, starts_at, ends_at)%'
      AND pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid)
        ILIKE '%waiting%'
      AND pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid)
        ILIKE '%offered%'
      AND pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid)
        ILIKE '%accepted%'
  ),
  'The pre-existing table has the active-request partial unique index required by ON CONFLICT'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.waiting_list_entries'::regclass
      AND constraint_row.contype = 'c'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%ends_at > starts_at%'
  )
  AND EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.waiting_list_entries'::regclass
      AND constraint_row.contype = 'c'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%status%'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%waiting%'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%offered%'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%accepted%'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%expired%'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%cancelled%'
  )
  AND EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.waiting_list_entries'::regclass
      AND constraint_row.contype = 'p'
  )
  AND (
    SELECT count(*) = 5
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.waiting_list_entries'::regclass
      AND constraint_row.contype = 'f'
  ),
  'The pre-existing table retains its primary key, interval/status checks and all four original foreign keys plus the cancellation watch'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009811', true);

SELECT is(
  (SELECT has_confirmed_conflict
   FROM public.get_resource_booking_availability(
     '00000000-0000-4000-8000-000000009821',
     '2035-01-02 11:00:00+05:30',
     '2035-01-02 11:30:00+05:30'
   )),
  true,
  'Availability detects an overlapping confirmed booking'
);
SELECT is(
  (SELECT has_pending_conflict
   FROM public.get_resource_booking_availability(
     '00000000-0000-4000-8000-000000009821',
     '2035-01-02 13:15:00+05:30',
     '2035-01-02 13:45:00+05:30'
   )),
  true,
  'Availability reports overlapping pending requests as a soft conflict'
);
SELECT is(
  (SELECT has_confirmed_conflict OR has_pending_conflict
   FROM public.get_resource_booking_availability(
     '00000000-0000-4000-8000-000000009821',
     '2035-01-02 12:00:00+05:30',
     '2035-01-02 13:00:00+05:30'
   )),
  false,
  'Adjacent half-open intervals do not conflict'
);
SELECT is(
  (SELECT resource_available AND NOT has_confirmed_conflict AND NOT has_pending_conflict
   FROM public.get_resource_booking_availability(
     '00000000-0000-4000-8000-000000009821',
     '2035-01-02 15:00:00+05:30',
     '2035-01-02 16:00:00+05:30'
   )),
  true,
  'An unblocked time is reported as available'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_resource_booking_availability(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 12:00:00+05:30',
    '2035-01-02 11:00:00+05:30'
  )$$,
  '22023',
  'The requested time range is invalid.',
  'Availability rejects an invalid time interval'
);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009813', true);
SELECT throws_ok(
  $$SELECT * FROM public.get_resource_booking_availability(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 11:00:00+05:30',
    '2035-01-02 11:30:00+05:30'
  )$$,
  '42501',
  'Active student membership required.',
  'A student from another institution cannot inspect booking conflicts'
);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009811', true);

SELECT lives_ok(
  $$SELECT public.join_resource_waiting_list(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 11:00:00+05:30',
    '2035-01-02 11:30:00+05:30'
  )$$,
  'An eligible student can join the queue for a confirmed conflict'
);
SELECT throws_ok(
  $$SELECT public.join_resource_waiting_list(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 11:00:00+05:30',
    '2035-01-02 11:30:00+05:30'
  )$$,
  '23505',
  'Already joined this waiting list.',
  'A duplicate active wait-list request is rejected'
);
SELECT is(
  (SELECT event_type FROM public.activity_events
   WHERE event_type = 'waiting_list_joined'
     AND resource_id = '00000000-0000-4000-8000-000000009821'
   ORDER BY created_at DESC LIMIT 1),
  'waiting_list_joined',
  'A successful queue join persists its activity event'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009812', true);
SELECT lives_ok(
  $$SELECT public.join_resource_waiting_list(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 11:00:00+05:30',
    '2035-01-02 11:30:00+05:30'
  )$$,
  'A second eligible student can join the same exact-time queue'
);
SELECT is(
  (SELECT queue_position
   FROM public.list_my_resource_waiting_list()
   WHERE resource_id = '00000000-0000-4000-8000-000000009821'),
  2::bigint,
  'Queue rank follows creation order and only returns the authenticated user entry'
);
SELECT throws_ok(
  $$SELECT public.join_resource_waiting_list(
    '00000000-0000-4000-8000-000000009822',
    '2035-01-02 11:00:00+05:30',
    '2035-01-02 11:30:00+05:30'
  )$$,
  '42501',
  'Active student membership required.',
  'A student cannot join a queue for another institution'
);
SELECT throws_ok(
  $$SELECT public.join_resource_waiting_list(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 12:00:00+05:30',
    '2035-01-02 13:00:00+05:30'
  )$$,
  '22023',
  'The requested time is not blocked by a confirmed booking.',
  'A waiting-list entry cannot be created for an unblocked interval'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009811', true);
SELECT throws_ok(
  $$SELECT public.cancel_resource_waiting_list(
    (SELECT id FROM public.waiting_list_entries
     WHERE requester_user_id = '00000000-0000-4000-8000-000000009812'
       AND resource_id = '00000000-0000-4000-8000-000000009821')
  )$$,
  'P0002',
  'Waiting-list entry not found.',
  'A user cannot cancel another user waiting-list entry'
);
SELECT lives_ok(
  $$SELECT public.cancel_resource_waiting_list(
    (SELECT id FROM public.waiting_list_entries
     WHERE requester_user_id = '00000000-0000-4000-8000-000000009811'
       AND resource_id = '00000000-0000-4000-8000-000000009821')
  )$$,
  'A user can cancel their own active waiting-list entry'
);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009812', true);
SELECT is(
  (SELECT queue_position
   FROM public.list_my_resource_waiting_list()
   WHERE resource_id = '00000000-0000-4000-8000-000000009821'),
  1::bigint,
  'Queue positions recalculate after an earlier entry is cancelled'
);


-- Releasing a confirmed booking offers only intervals without another conflict.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009811', true);
SELECT public.cancel_resource_booking('00000000-0000-4000-8000-000000009823');
SELECT is((SELECT count(*) FROM public.list_my_resource_waiting_list()), 0::bigint,
  'A cancelled entry stays out of the queue after a matching release');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009812', true);
SELECT is((SELECT status FROM public.list_my_resource_waiting_list()), 'offered',
  'The active student sees their offer when a conflict is cancelled');
select ok((select periods @> '[{"state":"Your offer"}]' and not periods @> '[{"state":"Confirmed"}]'
  from public.resource_week_schedule('00000000-0000-4000-8000-000000009821','2035-01-02') where day='2035-01-02'),
  'Cancelled bookings disappear and the claimant sees their offer');
SELECT is((SELECT queue_position FROM public.list_my_resource_waiting_list()), NULL::bigint,
  'An offer does not display a queue position');
SELECT is((SELECT count(*) FROM public.notifications WHERE title = 'Waiting-list offer'), 1::bigint,
  'A released interval sends exactly one in-app notification');
SELECT lives_ok(
  $$SELECT public.request_resource_booking(
    '00000000-0000-4000-8000-000000009821',
    '2035-01-02 11:00:00+05:30', '2035-01-02 11:30:00+05:30', 'Request the newly available session'
  )$$, 'An offered student can submit an ordinary booking request'
);
SELECT is((SELECT count(*) FROM public.list_my_resource_waiting_list()), 0::bigint,
  'An accepted offer is no longer actionable');
SELECT is((SELECT status FROM public.waiting_list_entries WHERE requester_user_id = auth.uid()), 'accepted',
  'Submitting the matching request consumes the offer');
SELECT public.cancel_resource_booking((SELECT id FROM public.bookings WHERE requester_user_id = auth.uid()));
SELECT is((SELECT status FROM public.waiting_list_entries WHERE requester_user_id = auth.uid()), 'cancelled',
  'Withdrawing the matching request allows the same student to queue again');
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009811', true);
-- A released interval has only one temporary holder, even for overlapping requests.
INSERT INTO public.bookings (
  id, institution_id, resource_id, requester_membership_id, requester_user_id,
  starts_at, ends_at, purpose, status
) VALUES (
  '00000000-0000-4000-8000-000000009825','00000000-0000-4000-8000-000000009815',
  '00000000-0000-4000-8000-000000009821','00000000-0000-4000-8000-000000009817',
  '00000000-0000-4000-8000-000000009811','2035-01-03 12:00+05:30','2035-01-03 14:00+05:30',
  'Temporary queue test booking','approved');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009812',true);
SELECT public.join_resource_waiting_list('00000000-0000-4000-8000-000000009821','2035-01-03 12:00+05:30','2035-01-03 13:00+05:30');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009811',true);
SELECT public.join_resource_waiting_list('00000000-0000-4000-8000-000000009821','2035-01-03 12:30+05:30','2035-01-03 13:30+05:30');
SELECT public.cancel_resource_booking('00000000-0000-4000-8000-000000009825');
SELECT is((SELECT status FROM public.list_my_resource_waiting_list()),'waiting','Only the first overlapping request receives an offer');
SELECT throws_ok($$select public.request_resource_booking('00000000-0000-4000-8000-000000009821',
  '2035-01-03 12:30+05:30','2035-01-03 13:30+05:30','Cannot jump the queue')$$,
  '23P01','This time is held for a waiting-list offer.','Direct requests cannot skip a hold');
SELECT ok(not has_function_privilege('authenticated','public.process_waiting_list_expiry()','EXECUTE'),
  'Only the scheduler may run expiration');
UPDATE public.waiting_list_entries SET offer_expires_at=now()+interval '2 minutes' WHERE status='offered';
SELECT public.process_waiting_list_expiry();
SELECT public.process_waiting_list_expiry();
SELECT is((select count(*) from public.notifications where dedupe_key like 'unseen-offer:%' and institution_id='00000000-0000-4000-8000-000000009815'),
  1::bigint,'Unread offer nearing expiry alerts manager once');
UPDATE public.waiting_list_entries SET offer_expires_at = now() - interval '1 second' WHERE status = 'offered';
SELECT public.process_waiting_list_expiry();
SELECT is((SELECT status FROM public.list_my_resource_waiting_list()),'offered','Expiring an offer advances the queue');
SELECT ok((SELECT offer_expires_at > now() FROM public.list_my_resource_waiting_list()),'Offers show the deadline');
SELECT throws_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009824',
  '00000000-0000-4000-8000-000000009821','2035-01-06 12:00+05:30','2035-01-06 13:00+05:30','bad')$$,
  '22023','Booking details are invalid.','A failed replacement fails the entire reschedule');
SELECT is((select status from public.bookings where id='00000000-0000-4000-8000-000000009824'),'pending',
  'The original is intact after rollback');
SELECT lives_ok($$select public.reschedule_resource_booking('00000000-0000-4000-8000-000000009824',
  '00000000-0000-4000-8000-000000009821','2035-01-06 12:00+05:30','2035-01-06 13:00+05:30','Rebook after a lesson')$$,
  'A valid replacement succeeds');
SELECT is((select status from public.bookings where id='00000000-0000-4000-8000-000000009824'),'cancelled',
  'Successful replacement retires the old slot');
SELECT throws_ok($$select public.set_booking_hours('00000000-0000-4000-8000-000000009815',9,17,15,10)$$,
  '42501','Institution administrator required.','Students cannot change the opening hours');
UPDATE resourcehub_private.institution_accountability_settings SET opening_hour=9, closing_hour=17, step_minutes=15
  WHERE institution_id='00000000-0000-4000-8000-000000009815';
SELECT is((SELECT count(*) FROM public.resource_day_slots('00000000-0000-4000-8000-000000009821','2035-01-05')),
  32::bigint,'The grid follows the configured interval and opening hours');
SELECT is((SELECT starts_at FROM public.resource_day_slots('00000000-0000-4000-8000-000000009821','2035-01-05')
  WHERE label='09:00'),'2035-01-05 03:30Z'::timestamptz,'The grid converts institution-local times to actual instants');
select is((select (periods->0->>'start')::timestamptz
  from public.resource_week_schedule('00000000-0000-4000-8000-000000009821','2035-01-05') where day='2035-01-05'),
  '2035-01-05 03:30Z'::timestamptz,'Weekly windows follow institution-local opening hours');
SELECT throws_ok($$select public.request_resource_booking('00000000-0000-4000-8000-000000009821',
  '2035-01-05 12:00Z','2035-01-05 13:00Z','Booking outside local hours')$$,
  '22023','Outside booking hours.','Local hours are enforced in the database');

UPDATE public.resources
SET availability = 'unavailable'
WHERE id = '00000000-0000-4000-8000-000000009821';
select ok(not exists(select 1 from public.resource_week_schedule('00000000-0000-4000-8000-000000009821','2035-01-05')
  where periods @> '[{"state":"Open"}]'), 'Unavailable listings do not advertise open slots');
SELECT is(
  (SELECT resource_available
   FROM public.get_resource_booking_availability(
     '00000000-0000-4000-8000-000000009821',
     '2035-01-02 15:00:00+00',
     '2035-01-02 16:00:00+00'
   )),
  false,
  'Unavailable resources are not reported as bookable'
);
UPDATE public.resources
SET availability = 'available'
WHERE id = '00000000-0000-4000-8000-000000009821';
UPDATE public.institutions
SET is_active = false
WHERE id = '00000000-0000-4000-8000-000000009815';
SELECT is(
  (SELECT resource_available
   FROM public.get_resource_booking_availability(
     '00000000-0000-4000-8000-000000009821',
     '2035-01-02 15:00:00+00',
     '2035-01-02 16:00:00+00'
   )),
  false,
  'Resources at inactive institutions are not reported as bookable'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009813', true);
SELECT is(
  (SELECT count(*)::integer FROM public.waiting_list_entries
   WHERE resource_id = '00000000-0000-4000-8000-000000009821'),
  0,
  'RLS prevents another institution user from reading wait-list records'
);
RESET ROLE;

SELECT ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']::text[]
   FROM pg_catalog.pg_proc
   WHERE oid = 'public.get_resource_booking_availability(uuid,timestamp with time zone,timestamp with time zone)'::regprocedure)
  AND NOT has_function_privilege(
    'anon',
    'public.get_resource_booking_availability(uuid,timestamp with time zone,timestamp with time zone)',
    'EXECUTE'
  ),
  'Availability RPC is SECURITY DEFINER with a fixed search_path and no anonymous execution'
);
SELECT ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']::text[]
   FROM pg_catalog.pg_proc
   WHERE oid = 'public.list_my_resource_waiting_list()'::regprocedure)
  AND NOT has_function_privilege(
    'anon',
    'public.list_my_resource_waiting_list()',
    'EXECUTE'
  ),
  'Queue ranking RPC is SECURITY DEFINER with a fixed search_path and no anonymous execution'
);
SELECT ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']::text[]
   FROM pg_catalog.pg_proc
   WHERE oid = 'public.cancel_resource_waiting_list(uuid)'::regprocedure)
  AND NOT has_function_privilege(
    'anon',
    'public.cancel_resource_waiting_list(uuid)',
    'EXECUTE'
  ),
  'Cancellation RPC is SECURITY DEFINER with a fixed search_path and no anonymous execution'
);

SELECT * FROM finish();
ROLLBACK;
