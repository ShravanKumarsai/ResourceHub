-- Changes require reviewing the exact overload, credential scope and denial fixtures.
-- Ignore extension-owned routines, whose availability differs across hosted and local installations.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);
create temporary table reviewed(signature text primary key, audience text not null) on commit drop;

-- Service processes only. Scheduler claims, expiry, overdue actions and opt-in calendar feed.
insert into reviewed values
  ('public.booking_calendar_feed(text)','service_role'),
  ('public.claim_notification_delivery_jobs(text[], integer)','service_role'),
  ('public.finish_notification_delivery_job(uuid, text, text, text)','service_role'),
  ('public.process_overdue_handover_flags(integer)','service_role'),
  ('public.process_waiting_list_expiry()','service_role'),
  ('public.queue_scheduled_booking_notifications()','service_role');

-- Public counts only. Active institutions and listed equipment, no identities.
insert into reviewed values
  ('public.get_public_landing_stats()','anon,authenticated');

-- Active campus administrators. Validate the target institution before viewing people or changing policy.
insert into reviewed values
  ('public.get_institution_accountability_settings(uuid)','authenticated'),
  ('public.get_institution_member_late_flag_counts(uuid, uuid[])','authenticated'),
  ('public.get_institution_reservation_limits(uuid)','authenticated'),
  ('public.list_institution_membership_directory(uuid)','authenticated'),
  ('public.list_pending_membership_applicants(uuid)','authenticated'),
  ('public.review_institution_membership(uuid, text, text[])','authenticated'),
  ('public.set_booking_hours(uuid, integer, integer, integer, integer)','authenticated'),
  ('public.set_institution_accountability_settings(uuid, integer, integer, text)','authenticated'),
  ('public.set_institution_reservation_limits(uuid, integer, integer)','authenticated'),
  ('public.transfer_institution_admin(uuid, uuid)','authenticated'),
  ('public.update_institution_name(uuid, text)','authenticated'),
  ('resourcehub_private.institution_observations(uuid, timestamp with time zone, timestamp with time zone)','authenticated'),
  ('resourcehub_private.set_campus_access(uuid, boolean, text, integer)','authenticated');

-- Current campus managers. Match equipment ownership or an explicit authorized collection shift.
insert into reviewed values
  ('public.archive_resource(uuid)','authenticated'),
  ('public.assign_collection_shift(uuid, uuid, timestamp with time zone)','authenticated'),
  ('public.get_owned_student_late_flag_counts(uuid[])','authenticated'),
  ('public.list_owned_booking_requesters(uuid[])','authenticated'),
  ('public.manage_return_repair(uuid, text, text, boolean)','authenticated'),
  ('public.repair_update(uuid, text, text, timestamp with time zone, text)','authenticated'),
  ('public.restore_resource(uuid)','authenticated'),
  ('public.review_resource_booking(uuid, text, text)','authenticated'),
  ('public.review_resource_handover(uuid, text, text, text)','authenticated'),
  ('resourcehub_private.delete_owned_resource(uuid)','authenticated');

-- Signed-in users. Scope preference, subscription, export and queue operations to the session account.
insert into reviewed values
  ('public.delete_notification_push_subscription(text)','authenticated'),
  ('public.get_my_late_return_summary()','authenticated'),
  ('public.list_my_resource_waiting_list()','authenticated'),
  ('public.set_booking_calendar(boolean)','authenticated'),
  ('public.upsert_notification_push_subscription(text, text, text)','authenticated');

-- Student workflows. Require active campus access, a visible resource or the caller’s own booking.
insert into reviewed values
  ('public.appeal_booking(uuid, text)','authenticated'),
  ('public.booking_choice_preview(uuid, timestamp with time zone[], timestamp with time zone[])','authenticated'),
  ('public.cancel_resource_booking(uuid)','authenticated'),
  ('public.cancel_resource_waiting_list(uuid)','authenticated'),
  ('public.cancel_weekly_remaining(uuid)','authenticated'),
  ('public.get_resource_booking_availability(uuid, timestamp with time zone, timestamp with time zone)','authenticated'),
  ('public.join_resource_waiting_list(uuid, timestamp with time zone, timestamp with time zone)','authenticated'),
  ('public.repair_alternatives(uuid)','authenticated'),
  ('public.request_resource_booking(uuid, timestamp with time zone, timestamp with time zone, text)','authenticated'),
  ('public.request_resource_booking(uuid, timestamp with time zone, timestamp with time zone, text, uuid)','authenticated'),
  ('public.request_weekly_sessions(uuid, timestamp with time zone, timestamp with time zone, text, uuid[])','authenticated'),
  ('public.reschedule_resource_booking(uuid, uuid, timestamp with time zone, timestamp with time zone, text)','authenticated'),
  ('public.reschedule_resource_booking_once(uuid, uuid, uuid, timestamp with time zone, timestamp with time zone, text)','authenticated'),
  ('public.resource_day_slots(uuid, date)','authenticated'),
  ('public.save_repair_preference(uuid, timestamp with time zone, timestamp with time zone)','authenticated'),
  ('public.set_ranked_repair_preferences(uuid, timestamp with time zone[], timestamp with time zone[], boolean, numeric)','authenticated'),
  ('public.set_repair_preference(uuid, timestamp with time zone, timestamp with time zone, boolean, numeric)','authenticated'),
  ('public.watch_repair_slot(uuid, integer)','authenticated'),
  ('public.withdraw_booking_move(uuid)','authenticated'),
  ('resourcehub_private.resource_week_schedule(uuid, date)','authenticated');

-- RLS predicates. Resolve session membership, ownership and evidence visibility without exposing raw rows.
insert into reviewed values
  ('resourcehub_private.access_file(text, boolean)','authenticated'),
  ('resourcehub_private.campus_access(text, jsonb)','anon,authenticated'),
  ('resourcehub_private.can_clear_upload(uuid)','authenticated'),
  ('resourcehub_private.can_inspect_handover_evidence(text)','authenticated'),
  ('resourcehub_private.has_active_resource_role(uuid, text)','authenticated'),
  ('resourcehub_private.is_institution_admin(uuid)','authenticated');

-- Operational views and incident changes. Validate campus membership, the requested action and its participant or staff scope.
insert into reviewed values
  ('public.booking_hours(uuid)','authenticated'),
  ('public.booking_workspace(boolean, text, text, text, jsonb)','authenticated'),
  ('public.collection_desk(text, uuid, text)','authenticated'),
  ('public.equipment_operations(uuid, text, jsonb)','authenticated'),
  ('public.record_booking_condition_report(uuid, text, text, text, text[], text[])','authenticated'),
  ('public.report_resource_incident_with_evidence(uuid, uuid, text, text, text, text[], uuid)','authenticated'),
  ('public.training_tasks(boolean)','authenticated'),
  ('public.update_resource_incident(uuid, text, text)','authenticated');

-- Campus pilot. Separate audited staff actions, personal projects and the service-only processor.
insert into reviewed values
  ('resourcehub_private.campus_review_counts(uuid)','authenticated'),
  ('resourcehub_private.catalogue_fit(uuid, date, jsonb, integer)','anon,authenticated'),
  ('resourcehub_private.booking_pilot(text, jsonb)','authenticated'),
  ('resourcehub_private.case_workflow(text, jsonb)','authenticated'),
  ('resourcehub_private.case_expiry_reminders()','service_role'),
  ('resourcehub_private.lab_operations(text, jsonb)','authenticated'),
  ('resourcehub_private.research_hub(text, jsonb)','authenticated'),
  ('resourcehub_private.pilot_admin(text, jsonb)','authenticated'),
  ('resourcehub_private.campus_setup(text, jsonb)','anon,authenticated'),
  ('resourcehub_private.service_desk(text, jsonb)','authenticated'),
  ('resourcehub_private.project_finance(text, jsonb)','authenticated'),
  ('resourcehub_private.campus_impact(uuid, integer)','authenticated'),
  ('resourcehub_private.safety_desk(text, jsonb)','authenticated'),
  ('resourcehub_private.session_planner(text, jsonb)','authenticated'),
  ('resourcehub_private.safety_center(text, jsonb)','authenticated'),
  ('resourcehub_private.scan_evidence(text, jsonb)','service_role');

insert into reviewed values
  ('resourcehub_private.discovery_page(jsonb)','anon,authenticated'),
  ('resourcehub_private.discovery_community(text, jsonb)','authenticated'),
  ('resourcehub_private.booking_intent(text, jsonb)','authenticated'),
  ('resourcehub_private.project_notebook(text, jsonb)','authenticated'),
  ('resourcehub_private.campus_sso(text, text)','anon,authenticated'),
  ('resourcehub_private.semester(text, jsonb)','authenticated'),
  ('resourcehub_private.ops_signal(text)','service_role'),
  ('resourcehub_private.operations_health()','authenticated'),
  ('resourcehub_private.support_snapshot(jsonb)','authenticated'),
  ('resourcehub_private.support_action(text, jsonb)','authenticated'),
  ('resourcehub_private.today_agenda()','authenticated'),
  ('resourcehub_private.save_personal_draft(jsonb, timestamp with time zone)','authenticated');

create temporary view effective_grants as
select n.nspname||'.'||p.proname||'('||pg_catalog.oidvectortypes(p.proargtypes)||')' as signature,
  concat_ws(',',case when has_function_privilege('anon',p.oid,'execute') then 'anon' end,
    case when has_function_privilege('authenticated',p.oid,'execute') then 'authenticated' end,
    case when has_function_privilege('service_role',p.oid,'execute') then 'service_role' end) as audience,
  p.proconfig
from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname in ('public','resourcehub_private') and p.prosecdef
  and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('service_role',p.oid,'execute'))
  and not exists (select from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e');
select set_eq('select signature, audience from effective_grants','select signature, audience from reviewed',
  'Each callable security definer matches an approved overload and role set');
select is_empty($$select signature from effective_grants where not coalesce('search_path=""'=any(proconfig),false)$$,
  'Every privileged entry point fixes search_path to the empty string');
select is_empty($$select relname from pg_class where relnamespace in ('public'::regnamespace,'resourcehub_private'::regnamespace)
  and relkind in ('r','p') and not relrowsecurity and not exists (
    select from pg_depend d where d.classid='pg_class'::regclass and d.objid=pg_class.oid and d.deptype='e'
  )$$,'RLS on every application table including internal ledgers');
select is_empty($$select relname from pg_class where relnamespace='resourcehub_private'::regnamespace
  and relkind in ('r','p') and (has_table_privilege('anon',oid,'select,insert,update,delete') or
    has_table_privilege('authenticated',oid,'select,insert,update,delete'))$$,
  'Application users have no direct grants on private tables');
select * from finish();
rollback;
