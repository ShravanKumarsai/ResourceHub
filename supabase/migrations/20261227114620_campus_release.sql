-- A single active loan per listing, including overdue collections.
create unique index one_open_loan_per_asset on public.bookings(resource_id) where status='in_use';
create index pending_inspections on public.handover_records(resource_id)
  where checked_in_at is not null and return_confirmed_at is null;

alter function public.record_booking_condition_report(uuid,text,text,text,text[],text[]) set schema resourcehub_private;
alter function public.review_resource_handover(uuid,text,text,text) set schema resourcehub_private;
revoke all on function resourcehub_private.record_booking_condition_report(uuid,text,text,text,text[],text[]),
  resourcehub_private.review_resource_handover(uuid,text,text,text) from public,anon,authenticated,service_role;

-- Hold damage and supervised returns immediately. Only release after every
-- inspection and repair has cleared. Existing priority and queue triggers run once.
create function resourcehub_private.sync_release_hold(p_booking_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  r public.resources;
  h public.handover_records;
  moment timestamptz:=clock_timestamp();
  paused boolean;
begin
  select * into strict h from public.handover_records where booking_id=p_booking_id;
  select * into strict r from public.resources where id=h.resource_id for no key update;
  select exists(select from public.handover_records hr
    left join public.condition_reports cr on cr.id=hr.check_in_report_id
    left join resourcehub_private.asset_rules ar on ar.resource_id=hr.resource_id
    where hr.resource_id=r.id and (
      (hr.repair_started_at is not null and hr.repair_finished_at is null)
      or (hr.checked_in_at is not null and hr.return_confirmed_at is null
        and (cr.rating='damaged' or exists(select from unnest(cr.checklist) c where c like 'Kit · Missing · %') or ar.mandatory or ar.require_review)))) into paused;
  if paused is distinct from r.under_repair then
    update public.resources set under_repair=paused where id=r.id;
    if paused then
      -- Preserve queue order without letting an unusable offer time out.
      update public.waiting_list_entries set status='waiting',offer_expires_at=null
        where resource_id=r.id and status='offered' and starts_at>moment and offer_expires_at>moment;
    else
      perform resourcehub_private.advance_queue(r.id);
    end if;

    insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
      select affected.person, r.institution_id,
        case when paused then 'Resource under maintenance' when h.repair_started_at is not null then 'Repair completed' else 'Inspection completed' end,
        case when paused then format('%s is under maintenance. Bookings and checkout are paused. Check My bookings before travelling.',r.name)
          else format('%s has cleared inspection or repair. Check My bookings for your current session or waiting-list status.',r.name) end,
        jsonb_build_object('type','repair_update','url','/student/bookings'),
        'repair:' || extract(epoch from moment) || ':' || h.id || ':' || paused || ':' || affected.person
      from (
        select requester_user_id as person from public.bookings where resource_id=r.id
          and status in ('pending','approved','in_use') and ends_at>moment
        union
        select requester_user_id from public.waiting_list_entries where resource_id=r.id
          and status in ('waiting','offered') and starts_at>moment
      ) affected;
  end if;
  return paused;
end $$;

revoke all on function resourcehub_private.sync_release_hold(uuid) from public,anon,authenticated,service_role;

create or replace function public.manage_return_repair(p_booking_id uuid, p_action text, p_notes text, p_safety_checked boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  r public.resources;
  h public.handover_records;

  moment timestamptz;
begin
  if actor is null then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action is null or p_action not in ('confirm','start','finish') or p_notes is null or length(p_notes)>2000 then
    raise exception 'Invalid repair action.' using errcode='22023';
  end if;

  select res.* into r from public.resources res
    join public.handover_records hr on hr.resource_id=res.id and hr.institution_id=res.institution_id
    where hr.booking_id=p_booking_id and res.owner_user_id=actor and hr.student_user_id<>actor
      and resourcehub_private.has_active_resource_role(res.institution_id,'resource_owner')
    for no key update of res;
  if not found then raise exception 'Assigned manager required.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || r.id::text,0));

  if p_action='confirm' then
    perform resourcehub_private.review_resource_handover(p_booking_id,'return','damaged',p_notes);
  end if;
  select * into h from public.handover_records where booking_id=p_booking_id and resource_id=r.id for update;
  if not found or h.return_confirmed_at is null or h.repair_finished_at is not null
    or (p_action='finish') <> (h.repair_started_at is not null) then
    raise exception 'This repair is no longer actionable.' using errcode='55000';
  end if;

  moment := clock_timestamp();
  if p_action='finish' then
    if p_safety_checked is not true or length(p_notes)>1000 or length(btrim(regexp_replace(p_notes,'[[:space:]]+',' ','g')))<10 then
      raise exception 'Describe the repair and safety check.' using errcode='22023';
    end if;
    update public.handover_records set repair_finished_at=moment, repair_finished_by=actor,
      repair_summary=btrim(p_notes), updated_at=moment where id=h.id;
  else
    if h.return_rating is distinct from 'damaged' and not exists(
      select from public.condition_reports where id=h.check_in_report_id and booking_id=h.booking_id and rating='damaged'
    ) then raise exception 'No return damage reported.' using errcode='55000'; end if;
    update public.handover_records set repair_started_at=moment, repair_started_by=actor,
      updated_at=moment where id=h.id;
  end if;

  return resourcehub_private.sync_release_hold(p_booking_id);
end $$;

create function public.record_booking_condition_report(
  p_booking_id uuid,p_phase text,p_rating text,p_notes text,p_checklist text[],p_evidence_paths text[] default '{}'
) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid; report_id uuid;
begin
  select r.id into rid from public.resources r join public.bookings b on b.resource_id=r.id
    where b.id=p_booking_id and b.requester_user_id=auth.uid() for no key update of r;
  if found then
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||rid::text,0));
    if p_phase='check_out' and (
      exists(select from public.bookings where resource_id=rid and id<>p_booking_id and status='in_use')
      or exists(select from public.handover_records where resource_id=rid and booking_id<>p_booking_id
        and checked_in_at is not null and return_confirmed_at is null)
    ) then raise exception 'Previous handover still open.' using errcode='55000'; end if;
  end if;
  report_id:=resourcehub_private.record_booking_condition_report(p_booking_id,p_phase,p_rating,p_notes,p_checklist,p_evidence_paths);
  if p_phase='check_in' then perform resourcehub_private.sync_release_hold(p_booking_id); end if;
  return report_id;
end $$;

create function public.review_resource_handover(p_booking_id uuid,p_phase text,p_rating text,p_notes text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare rid uuid; observed timestamptz;
begin
  if p_phase='return' and p_rating='damaged' then
    perform public.manage_return_repair(p_booking_id,'confirm',p_notes,true);
    return (select return_confirmed_at from public.handover_records where booking_id=p_booking_id);
  end if;
  select r.id into rid from public.resources r join public.handover_records h on h.resource_id=r.id
    where h.booking_id=p_booking_id and r.owner_user_id=auth.uid() for no key update of r;
  if found then perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||rid::text,0)); end if;
  observed:=resourcehub_private.review_resource_handover(p_booking_id,p_phase,p_rating,p_notes);
  if p_phase='return' then perform resourcehub_private.sync_release_hold(p_booking_id); end if;
  return observed;
end $$;
revoke all on function public.record_booking_condition_report(uuid,text,text,text,text[],text[]),
  public.review_resource_handover(uuid,text,text,text) from public,anon,service_role;
grant execute on function public.record_booking_condition_report(uuid,text,text,text,text[],text[]),
  public.review_resource_handover(uuid,text,text,text) to authenticated;

-- Reconcile any pre-existing uninspected returns.
do $$ declare bid uuid;
begin
  for bid in select distinct on (resource_id) booking_id from public.handover_records
    where checked_in_at is not null and return_confirmed_at is null
  loop perform resourcehub_private.sync_release_hold(bid); end loop;
end $$;

CREATE OR REPLACE FUNCTION resourcehub_private.create_resource_booking(
  p_resource_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_purpose text,
  p_idempotency_key uuid,
  p_replacing uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_now timestamptz;
  v_resource public.resources%rowtype;
  v_membership_id uuid;
  v_booking_id uuid;
  v_status text;
  v_event_id uuid;
  v_existing_resource_id uuid;
  v_existing_starts_at timestamptz;
  v_existing_ends_at timestamptz;
  v_existing_purpose text;
  v_institution_active boolean;
  v_max_active integer;
  v_max_concurrent integer;
  v_active_count bigint;
  v_overlapping_resource_count bigint;
  v_recent_attempts timestamptz[];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.'
      USING errcode = '42501';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required.'
      USING errcode = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text, 0)
  );
  v_now := pg_catalog.clock_timestamp();

  SELECT request.resource_id, request.starts_at, request.ends_at,
         request.purpose, request.booking_id
  INTO v_existing_resource_id, v_existing_starts_at, v_existing_ends_at,
       v_existing_purpose, v_booking_id
  FROM resourcehub_private.booking_request_idempotency AS request
  WHERE request.requester_user_id = v_actor
    AND request.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_resource_id IS DISTINCT FROM p_resource_id
      OR v_existing_starts_at IS DISTINCT FROM p_starts_at
      OR v_existing_ends_at IS DISTINCT FROM p_ends_at
      OR v_existing_purpose IS DISTINCT FROM pg_catalog.btrim(p_purpose)
    THEN
      RAISE EXCEPTION 'The idempotency key was already used for a different booking request.'
        USING errcode = '22023';
    END IF;

    RETURN v_booking_id;
  END IF;

  IF p_starts_at IS NULL
    OR p_ends_at IS NULL
    OR p_ends_at <= p_starts_at
    OR p_starts_at <= v_now
    OR p_purpose IS NULL
    OR pg_catalog.length(pg_catalog.btrim(p_purpose)) NOT BETWEEN 15 AND 5000
  THEN
    RAISE EXCEPTION 'Booking details are invalid.'
      USING errcode = '22023';
  END IF;

  SELECT resource.*
  INTO v_resource
  FROM public.resources AS resource
  JOIN public.institutions AS institution
    ON institution.id = resource.institution_id
  WHERE resource.id = p_resource_id
    AND resource.listed
    AND resource.availability <> 'unavailable'
    AND institution.is_active
  FOR SHARE OF resource, institution;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resource is unavailable.'
      USING errcode = 'P0002';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'resource-booking:' || v_resource.id::text,
      0
    )
  );

  IF p_ends_at - p_starts_at
    > pg_catalog.make_interval(hours => v_resource.max_duration_hours)
  THEN
    RAISE EXCEPTION 'Requested duration exceeds this resource limit.'
      USING errcode = '22023';
  END IF;

  SELECT institution.is_active,
         COALESCE(limits.max_active_reservations_per_user, 3),
         COALESCE(limits.max_concurrent_resources_per_user, 2)
  INTO v_institution_active, v_max_active, v_max_concurrent
  FROM public.institutions AS institution
  LEFT JOIN resourcehub_private.institution_reservation_limits AS limits
    ON limits.institution_id = institution.id
  WHERE institution.id = v_resource.institution_id;

  IF NOT FOUND OR NOT v_institution_active THEN
    RAISE EXCEPTION 'Resource is unavailable.'
      USING errcode = 'P0002';
  END IF;

  SELECT membership.id
  INTO v_membership_id
  FROM public.institution_memberships AS membership
  JOIN public.institution_membership_roles AS membership_role
    ON membership_role.membership_id = membership.id
  WHERE membership.institution_id = v_resource.institution_id
    AND membership.user_id = v_actor
    AND membership.status = 'active'
    AND membership_role.role = 'student'
  LIMIT 1;

  IF v_membership_id IS NULL THEN
    RAISE EXCEPTION 'Active student membership required.'
      USING errcode = '42501';
  END IF;

  INSERT INTO resourcehub_private.booking_request_rate_limits (
    requester_user_id,
    recent_attempts
  )
  VALUES (v_actor, '{}')
  ON CONFLICT (requester_user_id) DO NOTHING;

  SELECT rate_limit.recent_attempts
  INTO v_recent_attempts
  FROM resourcehub_private.booking_request_rate_limits AS rate_limit
  WHERE rate_limit.requester_user_id = v_actor
  FOR UPDATE;

  v_now := pg_catalog.clock_timestamp();

  SELECT COALESCE(
    pg_catalog.array_agg(attempt.attempted_at ORDER BY attempt.attempted_at),
    ARRAY[]::timestamptz[]
  )
  INTO v_recent_attempts
  FROM pg_catalog.unnest(v_recent_attempts) AS attempt(attempted_at)
  WHERE attempt.attempted_at > v_now - interval '1 minute';

  IF pg_catalog.cardinality(v_recent_attempts) >= 10 THEN
    RAISE EXCEPTION 'Booking request rate limit exceeded.'
      USING errcode = 'P0001';
  END IF;

  v_recent_attempts := pg_catalog.array_append(v_recent_attempts, v_now);

  UPDATE resourcehub_private.booking_request_rate_limits
  SET recent_attempts = v_recent_attempts
  WHERE requester_user_id = v_actor;

  IF EXISTS (
    SELECT 1
    FROM public.bookings AS booking
    WHERE booking.resource_id = v_resource.id
      AND booking.status IN ('approved', 'in_use')
      AND pg_catalog.tstzrange(booking.starts_at, booking.ends_at, '[)')
        && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'This resource already has a confirmed booking for the requested time.'
      USING errcode = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bookings AS booking
    WHERE booking.requester_user_id = v_actor
      AND booking.resource_id = v_resource.id
      AND booking.status IN ('pending', 'approved', 'in_use')
      AND pg_catalog.tstzrange(booking.starts_at, booking.ends_at, '[)')
        && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'You already have an overlapping booking for this resource.'
      USING errcode = '23P01';
  END IF;

  -- A pending move and its approved original consume one reservation.
  SELECT pg_catalog.count(distinct case when booking.status='pending' then
      coalesce(booking.replaces_booking_id,booking.id) else booking.id end)
  INTO v_active_count
  FROM public.bookings AS booking
  WHERE booking.institution_id = v_resource.institution_id
    AND booking.id IS DISTINCT FROM p_replacing
    AND booking.requester_user_id = v_actor
    AND booking.status IN ('pending', 'approved', 'in_use')
    AND (booking.status='in_use' OR booking.ends_at>v_now OR booking.disrupted_at IS NOT NULL);

  IF v_active_count >= v_max_active THEN
    RAISE EXCEPTION 'Active reservation limit reached.'
      USING errcode = 'P0001';
  END IF;

  SELECT pg_catalog.count(DISTINCT booking.resource_id)
  INTO v_overlapping_resource_count
  FROM public.bookings AS booking
  WHERE booking.institution_id = v_resource.institution_id
    AND booking.id IS DISTINCT FROM p_replacing
    AND booking.requester_user_id = v_actor
    AND booking.status IN ('pending', 'approved', 'in_use')
    AND pg_catalog.tstzrange(booking.starts_at, booking.ends_at, '[)')
      && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)');

  IF v_overlapping_resource_count >= v_max_concurrent THEN
    RAISE EXCEPTION 'Overlapping resource limit reached.'
      USING errcode = 'P0001';
  END IF;

  v_status := CASE
    WHEN v_resource.approval_mode = 'automatic' THEN 'approved'
    ELSE 'pending'
  END;

  v_now := pg_catalog.clock_timestamp();
  IF p_starts_at <= v_now THEN
    RAISE EXCEPTION 'Booking details are invalid.'
      USING errcode = '22023';
  END IF;

  INSERT INTO public.bookings (
    institution_id,
    resource_id,
    requester_membership_id,
    requester_user_id,
    starts_at,
    ends_at,
    purpose,
    status,
    reviewed_at,
    reviewed_by,
    replaces_booking_id
  )
  VALUES (
    v_resource.institution_id,
    v_resource.id,
    v_membership_id,
    v_actor,
    p_starts_at,
    p_ends_at,
    pg_catalog.btrim(p_purpose),
    v_status,
    CASE WHEN v_status = 'approved' THEN v_now ELSE NULL END,
    CASE WHEN v_status = 'approved' THEN v_actor ELSE NULL END,
    p_replacing
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO resourcehub_private.booking_request_idempotency (
    requester_user_id,
    idempotency_key,
    resource_id,
    starts_at,
    ends_at,
    purpose,
    booking_id
  )
  VALUES (
    v_actor,
    p_idempotency_key,
    v_resource.id,
    p_starts_at,
    p_ends_at,
    pg_catalog.btrim(p_purpose),
    v_booking_id
  );

  INSERT INTO public.activity_events (
    institution_id, actor_id, resource_id, booking_id, event_type, summary
  )
  VALUES (
    v_resource.institution_id, v_actor, v_resource.id, v_booking_id,
    'booking_requested', 'A booking was requested.'
  )
  RETURNING id INTO v_event_id;

  IF v_status = 'pending' THEN
    INSERT INTO public.notifications (
      recipient_id, institution_id, activity_event_id, title, body
    )
    VALUES (
      v_resource.owner_user_id,
      v_resource.institution_id,
      v_event_id,
      'Booking request',
      'A resource booking is awaiting review.'
    );
  ELSE
    INSERT INTO public.notifications (
      recipient_id, institution_id, activity_event_id, title, body
    )
    VALUES (
      v_actor,
      v_resource.institution_id,
      v_event_id,
      'Booking confirmed',
      'Your booking was automatically confirmed.'
    );
  END IF;

  RETURN v_booking_id;
END;
$$;

create or replace function resourcehub_private.finish_booking_move()
returns trigger language plpgsql security definer set search_path='' as $$
declare original public.bookings;
begin
  if new.status='approved' and new.replaces_booking_id is not null then
    -- A manager may decide days after submission. Check eligibility again.
    if not exists(select from public.resources r
      join public.institution_memberships m on m.id=new.requester_membership_id
        and m.institution_id=r.institution_id and m.user_id=new.requester_user_id
      join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='student'
      where r.id=new.resource_id and m.status='active' and r.listed and r.archived_at is null
        and r.availability<>'unavailable' and new.ends_at-new.starts_at<=make_interval(hours=>r.max_duration_hours))
      then raise exception 'Resource is unavailable.' using errcode='P0002'; end if;
    update public.bookings set status='cancelled',cancelled_at=clock_timestamp()
      where id=new.replaces_booking_id and requester_user_id=new.requester_user_id
        and institution_id=new.institution_id and status='approved'
        and (disrupted_at is not null or (resource_id=new.resource_id and starts_at>clock_timestamp()))
      returning * into original;
    if not found then raise exception 'This booking cannot be rescheduled.' using errcode='55000'; end if;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select owner_user_id,new.institution_id,'Booking moved',format('A student released their original session on %s.',name),
        jsonb_build_object('type','booking_moved','url','/owner/requests')
      from public.resources where id=original.resource_id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select new.requester_user_id,new.institution_id,'Replacement confirmed',
        format('%s moved from %s to %s IST. The original slot has been released.',name,
          to_char(original.starts_at at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),
          to_char(new.starts_at at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI')),
        jsonb_build_object('type','repair_update','url','/student/bookings')
      from public.resources where id=new.resource_id;
    insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary,metadata)
      values(new.institution_id,auth.uid(),new.resource_id,new.id,'booking_rescheduled','A replacement was confirmed.',
        jsonb_build_object('previous_booking_id',original.id));
  elsif tg_op='UPDATE' and old.status='approved' and new.status in ('cancelled','in_use') then
    -- If the original is used or cancelled first, a manager must never be able
    -- to approve the now-obsolete change.
    update public.bookings set status='cancelled',cancelled_at=clock_timestamp()
      where replaces_booking_id=new.id and status='pending';
    if found then
      insert into public.notifications(recipient_id,institution_id,title,body,details)
        values(new.requester_user_id,new.institution_id,'Replacement withdrawn',
          'Your original booking was used or cancelled. Its pending replacement has been withdrawn.',
          jsonb_build_object('type','repair_update','url','/student/bookings'));
    end if;
  end if;
  return new;
end $$;

create or replace function public.reschedule_resource_booking(
  p_booking_id uuid,p_resource_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,p_purpose text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  original public.bookings;
  replacement uuid;
  src uuid;
  rid uuid;
begin
  if actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select resource_id into src from public.bookings where id=p_booking_id and requester_user_id=actor;
  if not found or p_resource_id is null then
    raise exception 'This booking cannot be rescheduled.' using errcode='42501';
  end if;
  -- Stable order even if two students move between the same pair of assets.
  for rid in select distinct unnest(array[src,p_resource_id]) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('resource-retirement:'||rid::text,0));
  end loop;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  perform id from public.resources where id in (src,p_resource_id) order by id for share;
  select * into original from public.bookings where id=p_booking_id and requester_user_id=actor for update;
  if not found or original.status not in ('pending','approved')
    or (original.status='pending' and original.replaces_booking_id is not null)
    or (original.disrupted_at is null and (src<>p_resource_id or original.starts_at<=clock_timestamp()))
    or exists(select from public.bookings where replaces_booking_id=original.id and status='pending')
    or not exists(select from public.resources where id=p_resource_id and institution_id=original.institution_id)
    then raise exception 'This booking cannot be rescheduled.' using errcode='42501'; end if;
  if src=p_resource_id and original.starts_at=p_starts_at and original.ends_at=p_ends_at then
    raise exception 'Choose a different time.' using errcode='22023';
  end if;
  if original.status='approved' then
    -- Only this authorized path can discount one existing booking from limits.
    return resourcehub_private.create_resource_booking(p_resource_id,p_starts_at,p_ends_at,p_purpose,gen_random_uuid(),original.id);
  end if;
  perform public.cancel_resource_booking(p_booking_id);
  replacement:=public.request_resource_booking(p_resource_id,p_starts_at,p_ends_at,p_purpose);
  insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary,metadata)
    values(original.institution_id,actor,p_resource_id,replacement,'booking_rescheduled','A booking was rescheduled.',
      jsonb_build_object('previous_booking_id',original.id));
  return replacement;
end $$;

-- Store only the fingerprint and result of a committed change.
create table resourcehub_private.booking_moves (
  actor uuid not null, request_key uuid not null, fingerprint bytea not null,
  result_id uuid not null references public.bookings(id) on delete cascade,
  primary key(actor,request_key)
);
create index booking_move_result on resourcehub_private.booking_moves(result_id);
alter table resourcehub_private.booking_moves enable row level security;
revoke all on resourcehub_private.booking_moves from public,anon,authenticated,service_role;

create function public.reschedule_resource_booking_once(
  p_key uuid,p_booking_id uuid,p_resource_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,p_purpose text
) returns uuid language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  actor_id uuid:=auth.uid();
  signature bytea:=sha256(convert_to(jsonb_build_array(p_booking_id,p_resource_id,p_starts_at,p_ends_at,p_purpose)::text,'UTF8'));
  prior resourcehub_private.booking_moves;
  result uuid;
begin
  if actor_id is null or p_key is null then raise exception 'Missing request identity.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor_id::text||p_key::text,0));
  select * into prior from resourcehub_private.booking_moves where actor=actor_id and request_key=p_key;
  if found then
    if signature<>prior.fingerprint then raise exception 'This key belongs to another request.' using errcode='22023'; end if;
    if not exists(select from public.bookings b where b.id=prior.result_id and b.requester_user_id=actor_id
      and resourcehub_private.has_active_resource_role(b.institution_id,'student'))
      then raise exception 'Membership required.' using errcode='42501'; end if;
    return prior.result_id;
  end if;
  result:=public.reschedule_resource_booking(p_booking_id,p_resource_id,p_starts_at,p_ends_at,p_purpose);
  insert into resourcehub_private.booking_moves values(actor_id,p_key,signature,result);
  return result;
end $$;

create function resourcehub_private.require_decision_reason() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='approved' and not exists(select from public.bookings x
    where x.resource_id=new.resource_id and x.status='pending' and x.id<>new.id
      and x.starts_at<new.ends_at and x.ends_at>new.starts_at
      and (x.created_at,x.id)<(new.created_at,new.id)) then return new; end if;
  if length(btrim(regexp_replace(coalesce(new.decision_note,''),'[[:space:]]+',' ','g')))<5 then
    raise exception 'Explain the decision in at least five characters.' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.require_decision_reason() from public,anon,authenticated,service_role;
create trigger booking_decision_reason before update of status on public.bookings
  for each row when (new.status in ('approved','rejected') and old.status='pending')
  execute function resourcehub_private.require_decision_reason();

create function public.appeal_booking(p_booking_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare b public.bookings; ticket uuid;
begin
  select * into b from public.bookings where id=p_booking_id and status='rejected' and requester_user_id=auth.uid()
    and resourcehub_private.has_active_resource_role(institution_id,'student') for update;
  if not found then raise exception 'Booking cannot be appealed.' using errcode='42501'; end if;
  if p_reason is null or length(btrim(regexp_replace(p_reason,'[[:space:]]+',' ','g')))<10 or length(p_reason)>1500
    then raise exception 'Describe your appeal.' using errcode='22023'; end if;
  if exists(select from public.incidents where booking_id=b.id and title='Booking appeal' and reporter_user_id=auth.uid())
    then raise exception 'Appeal already submitted.' using errcode='55000'; end if;
  insert into public.incidents(institution_id,resource_id,booking_id,reporter_membership_id,reporter_user_id,severity,title,description)
    values(b.institution_id,b.resource_id,b.id,b.requester_membership_id,auth.uid(),'low','Booking appeal',btrim(p_reason))
    returning id into ticket;
  insert into public.incident_events(incident_id,institution_id,actor_id,to_status,note)
    values(ticket,b.institution_id,auth.uid(),'open','Student requested review of a declined booking.');
  insert into public.notifications(recipient_id,institution_id,title,body,details)
    select m.user_id,b.institution_id,'Booking appeal','A student requested a review. Open incidents to respond.',
      jsonb_build_object('type','booking_appeal','url','/institution/incidents')
      from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
      where m.institution_id=b.institution_id and m.status='active' and mr.role='institution_admin';
end $$;
revoke all on function public.appeal_booking(uuid,text),public.reschedule_resource_booking_once(uuid,uuid,uuid,timestamptz,timestamptz,text)
  from public,anon,service_role;
grant execute on function public.appeal_booking(uuid,text),public.reschedule_resource_booking_once(uuid,uuid,uuid,timestamptz,timestamptz,text)
  to authenticated;
-- Project only a proposed interval. resource_day_slots rechecks the caller's
-- active student membership and remains the single source of slot states.
create or replace function public.catalogue_window(
  p_resource uuid, p_day date, p_from time, p_until time, p_minutes integer
) returns jsonb language plpgsql security invoker stable set search_path='' as $$
declare
  result jsonb;
begin
  if current_user <> 'authenticated' or auth.uid() is null or p_day is null or p_minutes is null
     or p_minutes not between 15 and 1440 or p_minutes % 15 <> 0 then return null; end if;
  with slots as materialized (
    select starts_at, ends_at, state
    from public.resource_day_slots(p_resource,p_day)
    where zone='Asia/Kolkata'
  ), available as (
    select range_agg(tstzrange(starts_at, ends_at, '[)')) as windows
    from slots where state='Open'
  ), candidates as (
    select s.starts_at as a, s.starts_at + make_interval(mins=>p_minutes) as b
    from slots s cross join available w
    where s.state='Open'
      and w.windows @> tstzrange(s.starts_at,s.starts_at+make_interval(mins=>p_minutes),'[)')
      and exists(select from slots e where e.ends_at=s.starts_at+make_interval(mins=>p_minutes))
  ), ranked as (
    select a,b,
      (p_from is null or a >= ((p_day+p_from) at time zone 'Asia/Kolkata')) and
      (p_until is null or b <= ((p_day+p_until) at time zone 'Asia/Kolkata')) as fits
    from candidates
  )
  select jsonb_build_object(
    'kind', case when fits then 'match' else 'nearby' end,
    'start', to_char(a at time zone 'Asia/Kolkata','HH24:MI'),
    'end', to_char(b at time zone 'Asia/Kolkata','HH24:MI'))
  into result from ranked
  order by fits desc, abs(extract(epoch from a-((p_day+coalesce(p_from,'00:00'::time)) at time zone 'Asia/Kolkata'))), a
  limit 1;
  return coalesce(result,'{"kind":"none"}'::jsonb);
exception when insufficient_privilege or invalid_parameter_value then
  return null;
end $$;
revoke all on function public.catalogue_window(uuid,date,time,time,integer) from public,anon,authenticated,service_role;
-- PostgreSQL checks nested EXECUTE during planning even for anon searches.
-- Both caller role and membership must pass before returning any slot data.
grant execute on function public.catalogue_window(uuid,date,time,time,integer) to authenticated, anon;

CREATE OR REPLACE FUNCTION public.search_resource_catalogue(filters jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  words text;
  terms tsquery;
  requested integer;
  result jsonb;
  visit date;
  earliest time;
  latest time;
  minutes integer;
begin
  if jsonb_typeof(filters) is distinct from 'object' or octet_length(filters::text) > 32768 then
    raise exception 'Invalid catalogue request' using errcode = '22023';
  end if;
  if auth.uid() is not null and filters->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and filters->>'minutes' ~ '^[0-9]{1,4}$' then
    visit := (filters->>'date')::date;
    minutes := (filters->>'minutes')::integer;
    if filters->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then earliest := (filters->>'start')::time; end if;
    if filters->>'until' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then latest := (filters->>'until')::time; end if;
  end if;
  words := lower(btrim(left(filters->>'q',160)));
  words := coalesce(regexp_replace(normalize(words, NFKD), U&'[\0300-\036F]', '', 'g'), '');
  terms := case when words <> '' then plainto_tsquery('english', words) end;
  requested := case when filters->>'page' ~ '^[1-9][0-9]{0,7}$' then (filters->>'page')::int else 1 end;

  with inventory as (
    select r.id, r.max_duration_hours, r.name, case when r.under_repair then 'unavailable' else r.availability end as availability, r.created_at, r.hourly_rate, i.name as campus,
      btrim(regexp_replace(r.category, '\s+', ' ', 'g')) as category,
      lower(regexp_replace(normalize(r.name, NFKD), U&'[\0300-\036F]', '', 'g')) as title,
      lower(regexp_replace(normalize(concat_ws(' ', r.name, r.category, i.name, r.location, r.description,
        array_to_string(r.highlights,' '), r.specifications::text, array_to_string(r.use_cases,' ')), NFKD),
        U&'[\0300-\036F]', '', 'g')) as body
    from public.resources r join public.institutions i on i.id = r.institution_id
    where r.listed and r.archived_at is null and i.is_active
      and case filters->>'cost' when 'free' then r.hourly_rate = 0 when 'paid' then r.hourly_rate > 0 else true end
  ), matches as materialized (
    select id, max_duration_hours, name, category, campus, availability, created_at, hourly_rate,
      case when words = '' then 0 when title = words then 5
           when starts_with(title,words) then 4 when strpos(title, words) > 0 then 3
           when to_tsvector('english', title) @@ terms then 2
           when strpos(lower(category), words) > 0 then 1 else 0 end as score,
      coalesce(filters->'categories','[]') = '[]' or (filters->'categories') ? category as cat_ok,
      coalesce(filters->'institutions','[]') = '[]' or (filters->'institutions') ? campus as campus_ok,
      coalesce(filters->'availability','[]') = '[]' or (filters->'availability') ? availability as status_ok
    from inventory
    where words = '' or to_tsvector('english',body) @@ terms
       or not exists (select from unnest(regexp_split_to_array(words,'\s+')) t where strpos(body,t) = 0)
  ), chosen as materialized (
    select *, case when visit is not null and availability <> 'unavailable'
      and minutes <= max_duration_hours*60 then public.catalogue_window(id,visit,earliest,latest,minutes)
      end as opening
    from matches where cat_ok and campus_ok and status_ok
  ), summary as (
    select count(*) as total, least(requested,greatest(1,(count(*)+11)/12)) as page from chosen
  ), ranked as (
    select id, opening, row_number() over (order by
      case opening->>'kind' when 'match' then 0 when 'nearby' then 1 when 'none' then 2 else 3 end,
      case when filters->>'sort' = 'price' then hourly_rate end,
      case when filters->>'sort' = 'name' then lower(name) end,
      case when filters->>'sort' = 'availability' then availability end,
      case when coalesce(filters->>'sort','relevance') = 'relevance' then score end desc,
      created_at desc, id) as pos
    from chosen order by pos
    limit 12 offset (select (page - 1) * 12 from summary)
  ), entries as (
    select ranked.pos, ranked.opening, left(r.description,500) as description, r.id, r.institution_id, r.name, r.category, r.location,
      r.image_path, r.specifications, r.highlights, r.under_repair,
      case when r.under_repair then 'unavailable' else r.availability end as availability, r.hourly_rate, r.max_duration_hours,
      r.approval_mode, r.training, r.eligibility, r.safety, r.listed,
      jsonb_build_object('name',i.name) as institutions
    from ranked join public.resources r on r.id = ranked.id
    join public.institutions i on i.id = r.institution_id
  )
  select jsonb_build_object(
    'total', summary.total, 'page', summary.page,
    'rows', coalesce((select jsonb_agg(to_jsonb(e)-'pos' order by e.pos) from entries e),'[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_array(category,n) order by n desc, category)
       from (select category,count(*) filter(where campus_ok and status_ok) n from matches group by category) c),'[]'),
    'institutions', coalesce((select jsonb_agg(jsonb_build_array(campus,n) order by campus)
       from (select campus,count(*) filter(where cat_ok and status_ok) n from matches group by campus) i),'[]'),
    'availability', coalesce((select jsonb_agg(jsonb_build_array(availability,n))
       from (select availability,count(*) filter(where cat_ok and campus_ok) n from matches group by availability) a),'[]')
  ) into result from summary;
  return result;
end;
$function$;

-- Keep merged openings aligned with the authoritative campus time step.
create or replace function resourcehub_private.resource_week_schedule(p_resource_id uuid, p_start date)
returns table(day date, today date, zone text, periods jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text;
  v_step integer;
  v_today date;
  v_start date;
  v_available boolean;
begin
  select coalesce(s.timezone,'UTC'), coalesce(s.step_minutes,30), not r.under_repair and r.availability <> 'unavailable'
  into v_zone, v_step, v_available
  from public.resources r
  join public.institutions i on i.id = r.institution_id and i.is_active
  left join resourcehub_private.institution_accountability_settings s on s.institution_id = i.id
  where r.id = p_resource_id and r.listed and r.archived_at is null
    and auth.uid() is not null and resourcehub_private.has_active_resource_role(i.id,'student');
  if not found then
    raise exception 'Schedule unavailable.' using errcode = '42501';
  end if;
  v_today := (statement_timestamp() at time zone v_zone)::date;
  v_start := coalesce(p_start,v_today);
  if v_start < v_today or v_start > v_today + 3650 then
    raise exception 'Date outside the booking calendar.' using errcode = '22023';
  end if;

  return query
  with days as (
    select v_start + n as d,
           (v_start + n)::timestamp at time zone v_zone as lo,
           (v_start + n + 1)::timestamp at time zone v_zone as hi
    from generate_series(0,least(6,v_today + 3650 - v_start)) n
  ), windows as (
    -- Merge adjacent picker slots of the same kind. Keep adjacent bookings
    -- separate and preserve exact times, including outside current lab hours.
    select d.d, s.state, unnest(range_agg(tstzrange(s.starts_at,s.ends_at,'[)'))) as span
    from (select * from days where v_available) d
    cross join lateral public.resource_day_slots(p_resource_id,d.d) s
    where s.state not in ('Past','Reserved')
    group by d.d, s.state
    union all
    select d.d, 'Confirmed', tstzrange(greatest(b.starts_at,d.lo),least(b.ends_at,d.hi),'[)')
    from days d join public.bookings b on b.resource_id = p_resource_id
      and b.status in ('approved','in_use') and b.starts_at < d.hi and b.ends_at > d.lo
  )
  select d.d, v_today, v_zone, coalesce(
    jsonb_agg(jsonb_build_object('step',v_step,'state',w.state,'start',lower(w.span),'end',upper(w.span))
              order by lower(w.span),upper(w.span),w.state) filter (where w.span is not null),
    '[]'::jsonb)
  from days d left join windows w on w.d = d.d group by d.d order by d.d;
end;
$$;
-- Weekly receipts are grouped by the first booking. Group membership is
-- immutable, so retries cannot accidentally regroup a previously issued ID.
create table resourcehub_private.weekly_receipts (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  series_id uuid not null,
  ordinal integer not null check (ordinal between 1 and 3),
  unique(series_id,ordinal)
);
revoke all on resourcehub_private.weekly_receipts from public,anon,authenticated,service_role;
create or replace function public.request_weekly_sessions(
  p_resource_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_purpose text, p_keys uuid[]
) returns uuid language plpgsql security definer set search_path='' as $$
<<series>>
declare
  zone_name text; first_booking uuid; booking_id uuid; idx integer;
  local_start timestamp; local_end timestamp; a timestamptz; b timestamptz;
begin
  if auth.uid() is null or p_keys is null or cardinality(p_keys) not between 2 and 3
    or array_ndims(p_keys)<>1 or array_lower(p_keys,1)<>1
    or cardinality(p_keys)<>(select count(distinct key) from unnest(p_keys) as key) then
    raise exception 'Invalid series.' using errcode='22023';
  end if;
  select coalesce(cfg.timezone,'UTC') into zone_name
  from public.resources r left join resourcehub_private.institution_accountability_settings cfg on cfg.institution_id=r.institution_id
  where r.id=p_resource_id and r.listed and r.archived_at is null
    and resourcehub_private.has_active_resource_role(r.institution_id,'student');
  if zone_name is null then raise exception 'Equipment unavailable.' using errcode='42501'; end if;
  for idx in 1..cardinality(p_keys) loop
    local_start:=(p_starts_at at time zone zone_name)+make_interval(weeks=>idx-1);
    local_end:=(p_ends_at at time zone zone_name)+make_interval(weeks=>idx-1);
    a:=local_start at time zone zone_name;
    b:=local_end at time zone zone_name;
    if (a at time zone zone_name)<>local_start or (b at time zone zone_name)<>local_end or
       b-a<>p_ends_at-p_starts_at or (idx=1 and (a<>p_starts_at or b<>p_ends_at)) then
      raise exception 'Clock change in series.' using errcode='22023';
    end if;
    booking_id:=public.request_resource_booking(p_resource_id,a,b,p_purpose,p_keys[idx]);
    if idx=1 then first_booking:=booking_id; end if;
    insert into resourcehub_private.weekly_receipts values (booking_id,first_booking,idx) on conflict do nothing;
    if not exists(select from resourcehub_private.weekly_receipts x where x.booking_id=series.booking_id and x.series_id=first_booking and x.ordinal=idx) then
      raise exception 'Weekly session reference already in use.' using errcode='22023';
    end if;
  end loop;
  return first_booking;
end $$;
revoke all on function public.request_weekly_sessions(uuid,timestamptz,timestamptz,text,uuid[]) from public,anon,service_role;
grant execute on function public.request_weekly_sessions(uuid,timestamptz,timestamptz,text,uuid[]) to authenticated;

create function public.cancel_weekly_remaining(p_series uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare item record; n integer:=0;
begin
  for item in select b.id from resourcehub_private.weekly_receipts s join public.bookings b on b.id=s.booking_id
    where s.series_id=p_series and b.requester_user_id=auth.uid() and b.starts_at>now()
    and b.status in ('approved','pending') order by s.ordinal
  loop
    perform public.cancel_resource_booking(item.id);
    n:=n+1;
  end loop;
  return n;
end $$;

-- A watch never moves the booking. It enters the existing one-off offer
-- queue and is removed when its source booking changes.
alter table public.waiting_list_entries add column watch_booking_id uuid references public.bookings(id) on delete cascade;
create index on public.waiting_list_entries(watch_booking_id) where watch_booking_id is not null;
create function public.watch_repair_slot(p_booking_id uuid,p_choice int) returns uuid
language plpgsql security definer set search_path='' as $$
declare src public.bookings; a timestamptz; z timestamptz; entry uuid;
begin
  select * into src from public.bookings b where b.id=p_booking_id and b.requester_user_id=auth.uid()
    and b.status='approved' and b.disrupted_at is not null and b.repair_attempts[p_choice]='conflict'
    and p_choice between 1 and 3 for update;
  if not found or exists (select from public.bookings b where b.replaces_booking_id=p_booking_id and b.status='pending') then
    raise exception 'Watch unavailable.' using errcode='42501';
  end if;
  if p_choice=1 then a:=src.preferred_start; z:=src.preferred_end;
  else
    a:=(src.repair_backups->(p_choice-2)->>'start')::timestamptz;
    z:=(src.repair_backups->(p_choice-2)->>'end')::timestamptz;
  end if;
  if a is null or a<=now() then raise exception 'Slot expired.' using errcode='22023'; end if;
  entry:=public.join_resource_waiting_list(src.resource_id,a,z);
  update public.waiting_list_entries set watch_booking_id=src.id where id=entry;
  return entry;
end $$;
create function resourcehub_private.stop_repair_watch() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.waiting_list_entries set status='cancelled'
    where watch_booking_id=new.id and status in ('waiting','offered');
  if found then perform resourcehub_private.advance_queue(new.resource_id); end if;
  return new;
end $$;
revoke all on function resourcehub_private.stop_repair_watch() from public,anon,authenticated,service_role;
create trigger stop_repair_watch after update of status,starts_at,ends_at on public.bookings
  for each row when (new.status<>'approved' or new.starts_at<>old.starts_at or new.ends_at<>old.ends_at)
  execute function resourcehub_private.stop_repair_watch();

-- Advisory preview intentionally ignores the current repair flag when rating
-- a future preference. Final decisions always rerun the transaction guards.
create function public.booking_choice_preview(p_resource_id uuid,p_starts timestamptz[],p_ends timestamptz[])
returns table (slot integer, state text, cleared boolean, expiry timestamptz, repair boolean)
language sql stable security definer set search_path='' as $$
  select i,case
    when p_starts[i]<=statement_timestamp() then 'Expired'
    when not resourcehub_private.in_booking_hours(r.institution_id,p_starts[i],p_ends[i]) then 'Outside hours'
    when exists(select from resourcehub_private.maintenance_windows w where w.resource_id=r.id
        and w.cancelled_at is null and w.starts_at<p_ends[i] and w.ends_at>p_starts[i]) then 'Servicing'
    when exists(select from public.bookings x where x.resource_id=r.id and x.status in ('approved','in_use')
        and x.starts_at<p_ends[i] and x.ends_at>p_starts[i])
        or resourcehub_private.held_slot(r.id,p_starts[i],p_ends[i],auth.uid()) then 'Occupied'
    else 'Likely open' end,
    resourcehub_private.has_clearance(r,m.id,m.user_id,p_ends[i]), c.valid_until, r.under_repair
  from public.resources r join public.institution_memberships m on m.institution_id=r.institution_id
    and m.status='active' and m.user_id=auth.uid()
  left join resourcehub_private.asset_clearance c on c.member_id=m.id and c.resource_id=r.id and c.decision='verified'
  cross join generate_series(1,3) i
  where r.id=p_resource_id and r.listed and r.archived_at is null
    and resourcehub_private.has_active_resource_role(r.institution_id,'student')
    and p_starts[i] is not null and p_ends[i]>p_starts[i] and p_ends[i]-p_starts[i]<=make_interval(hours=>r.max_duration_hours)
    and isfinite(p_starts[i]) and isfinite(p_ends[i]) order by i
$$;
revoke all on function public.booking_choice_preview(uuid,timestamptz[],timestamptz[]), public.watch_repair_slot(uuid,integer),public.cancel_weekly_remaining(uuid) from public,anon,service_role;
grant execute on function public.booking_choice_preview(uuid,timestamptz[],timestamptz[]), public.watch_repair_slot(uuid,integer),public.cancel_weekly_remaining(uuid) to authenticated;

-- Read only one actionable page. Cursor includes its clock so a session crossing
-- a deadline between pages doesn't silently change groups midway through a read.
create index if not exists booking_student_cursor on public.bookings(requester_user_id, starts_at, id);
create index if not exists booking_request_cursor on public.bookings(resource_id, starts_at, id);

create or replace function public.booking_workspace(
  p_manager boolean, p_status text, p_period text, p_search text, p_after jsonb default null
) returns jsonb language sql stable security definer set search_path = '' as $$
with opts as (
  select auth.uid() actor,
    coalesce((p_after->>'clock')::timestamptz, statement_timestamp()) at_clock,
    lower(left(trim(coalesce(p_search,'')),100)) query
), scoped as materialized (
  select b.id,b.status,b.starts_at,b.created_at,
    case
      when p_manager and b.status='pending' and b.starts_at>o.at_clock then 0
      when b.status='completed' and exists(select from public.handover_records h where h.booking_id=b.id
        and h.checked_in_at is not null and h.return_confirmed_at is null) then 1
      when b.status='in_use' then 1
      when b.status='approved' and b.starts_at<=o.at_clock and b.ends_at>o.at_clock then 2
      when b.status in ('pending','approved') and b.disrupted_at is not null then 3
      when b.status in ('pending','approved') and b.ends_at>o.at_clock then 4
      else 5
    end tier
  from opts o join public.bookings b on (p_manager or b.requester_user_id=o.actor)
  join public.resources r on r.id=b.resource_id and b.institution_id=r.institution_id
  left join public.profiles u on u.id=b.requester_user_id
  left join auth.users a on p_manager and a.id=u.id
  where o.actor is not null and case when p_manager
    then r.owner_user_id=o.actor and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner')
    else b.requester_user_id=o.actor and resourcehub_private.has_active_resource_role(r.institution_id,'student')
  end
  and (o.query='' or strpos(lower(concat_ws(' ',b.id,r.name,b.purpose,u.display_name,a.email)),o.query)>0)
), dated as materialized (
  select s.*, case when tier=5 then -extract(epoch from starts_at)
    when tier=0 then extract(epoch from created_at) else extract(epoch from starts_at) end sort_key
  from scoped s,opts o where case p_period
    when 'active' then tier<5 when 'history' then tier=5
    when 'future' then starts_at>o.at_clock when 'past' then starts_at<=o.at_clock
    when 'this-month' then date_trunc('month',starts_at at time zone 'Asia/Kolkata')=date_trunc('month',o.at_clock at time zone 'Asia/Kolkata')
    else true end
), matching as (
  select * from dated where p_status='all' or status::text=replace(p_status,'-','_')
), candidates as (
  select * from matching where p_after is null or (tier,sort_key,id)>
    ((p_after->>'tier')::int,(p_after->>'key')::numeric,(p_after->>'id')::uuid)
  order by tier,sort_key,id limit 13
), page as (
  select * from candidates order by tier,sort_key,id limit 12
), details as (
  select p.*,jsonb_build_object(
    'id',b.id,'resourceId',r.id,'resourceName',r.name,'resourceRate',r.hourly_rate,'underRepair',r.under_repair,
    'requesterId',b.requester_user_id,'requesterName',coalesce(nullif(trim(u.display_name),''),'Student'),
    'requesterEmail',a.email,'requesterAffiliation','Institutional member',
    'autoMove',b.auto_move_rate is not null,'backups',b.repair_backups,'attempts',b.repair_attempts,
    'moveResult',b.repair_move_result,'preferredStart',b.preferred_start,'preferredEnd',b.preferred_end,
    'disruptedAt',b.disrupted_at,'replaces',b.replaces_booking_id,'purpose',b.purpose,'status',replace(b.status::text,'_','-'),
    'createdAt',b.created_at,'updatedAt',b.updated_at,'reviewedAt',b.reviewed_at,'decisionNote',b.decision_note,
    'startsAt',b.starts_at,'endsAt',b.ends_at,'history',p.tier=5,
    'inspectionPending',p.tier=1 and b.status='completed',
    'expired',p.tier=5 and b.status in ('approved','pending'),
    'appealed', case when not p_manager and b.status='rejected' then exists(select from public.incidents incident
      where incident.booking_id=b.id and incident.reporter_user_id=auth.uid() and incident.title='Booking appeal') end,
    'seriesId', (select s.series_id from resourcehub_private.weekly_receipts s where s.booking_id=b.id),
    'replacement',case when not p_manager then (
      select rr.name from public.bookings change join public.resources rr on rr.id=change.resource_id
      where change.replaces_booking_id=b.id and change.status='pending' and change.requester_user_id=auth.uid() limit 1
    ) end,
    'cleared',case when p_manager and b.status='pending' then
      resourcehub_private.has_clearance(r,b.requester_membership_id,b.requester_user_id,b.ends_at) end,
    'overlaps',case when p_manager and b.status='pending' then (
      select jsonb_agg(jsonb_build_object('id',x.id,'status',x.status,'start',x.starts_at,'end',x.ends_at,
        'earlier',(x.created_at,x.id)<(b.created_at,b.id),'createdAt',x.created_at)
        order by x.status='pending',x.created_at,x.id)
      from (select x.* from public.bookings x where x.resource_id=b.resource_id and x.id<>b.id
        and x.id is distinct from b.replaces_booking_id and x.status in ('pending','approved','in_use')
        and x.starts_at<b.ends_at and x.ends_at>b.starts_at
        order by x.status='pending',x.created_at,x.id limit 10) x
    ) end
  ) item
  from page p join public.bookings b on p.id=b.id join public.resources r on r.id=b.resource_id
  left join public.profiles u on u.id=b.requester_user_id left join auth.users a on p_manager and a.id=u.id
)
select jsonb_build_object(
 'clock',o.at_clock,
 'rows',coalesce((select jsonb_agg(item order by tier,sort_key,id) from details),'[]'),
 'count',(select count(*) from matching),
 'awaitingDecision',(select count(*) from matching where status='pending' and tier<5),
 'counts',(select jsonb_object_agg(status,n) from (select replace(status::text,'_','-') status,count(*) n from dated group by 1) c),
 'next',case when (select count(*) from candidates)>12 then
    (select jsonb_build_object('tier',tier,'key',sort_key::text,'id',id,'clock',o.at_clock) from page order by tier desc,sort_key desc,id desc limit 1) end,
 'waiting',case when not p_manager then (select jsonb_agg(to_jsonb(q) || jsonb_build_object('name',r.name,'under_repair',r.under_repair,'watch',w.watch_booking_id)
    order by q.offer_expires_at nulls last,q.starts_at,q.entry_id)
    from public.list_my_resource_waiting_list() q join public.resources r on r.id=q.resource_id join public.waiting_list_entries w on w.id=q.entry_id) end
) from opts o;
$$;
revoke all on function public.booking_workspace(boolean,text,text,text,jsonb) from public,anon,service_role;
grant execute on function public.booking_workspace(boolean,text,text,text,jsonb) to authenticated;

-- The feed is a revocable capability. Keep only a digest, never return
-- the token a second time and re-check membership on every request.
create table resourcehub_private.calendar_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  digest bytea not null unique,
  issued_at timestamptz not null default now()
);
revoke all on resourcehub_private.calendar_tokens from public,anon,authenticated,service_role;
create function public.set_booking_calendar(p_enable boolean) returns text
language plpgsql security definer set search_path='' as $$
declare token text;
begin
  if auth.uid() is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_enable then
    token:=replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
    insert into resourcehub_private.calendar_tokens(user_id,digest) values(auth.uid(),sha256(convert_to(token,'UTF8')))
      on conflict(user_id) do update set digest=excluded.digest,issued_at=now();
  else
    delete from resourcehub_private.calendar_tokens where user_id=auth.uid();
  end if;
  return token;
end $$;
revoke all on function public.set_booking_calendar(boolean) from public,anon,service_role;
grant execute on function public.set_booking_calendar(boolean) to authenticated;

create function public.booking_calendar_feed(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',r.name,'start',b.starts_at,
    'end',b.ends_at,'updatedAt',b.updated_at,'cancelled',b.status='cancelled') order by b.starts_at,b.id)
    from public.bookings b join public.resources r on r.id=b.resource_id
    join public.institutions i on i.id=b.institution_id and i.is_active
    join public.institution_memberships m on m.id=b.requester_membership_id and m.institution_id=i.id and m.user_id=t.user_id and m.status='active'
    join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='student'
    where b.requester_user_id=t.user_id and b.status in ('approved','in_use','completed','cancelled')
      and b.ends_at>=now()-interval '90 days'),'[]'::jsonb)
  from resourcehub_private.calendar_tokens t
  where t.digest=sha256(convert_to(p_token,'UTF8')) and length(p_token)=64
$$;
revoke all on function public.booking_calendar_feed(text) from public,anon,authenticated;
grant execute on function public.booking_calendar_feed(text) to service_role;
-- Aggregate-only operations data. No names of hidden assets, addresses, receipt IDs or message bodies.
create function resourcehub_private.institution_observations(p_institution uuid, p_from timestamptz, p_until timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if resourcehub_private.is_institution_admin(p_institution) is not true then
    raise exception 'Active institution administrator required' using errcode='42501';
  end if;
  if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until)
      or p_until <= p_from or p_until > now() + interval '1 minute' or p_until - p_from > interval '91 days' then
    raise exception 'Invalid reporting period' using errcode='22023';
  end if;

  with settings as (
    select coalesce(s.opening_hour,8) as opens, coalesce(s.closing_hour,20) as closes
    from (select p_institution as institution_id) i left join resourcehub_private.institution_accountability_settings s using(institution_id)
  ), hours as (
    select range_agg(tstzrange((d + make_interval(hours => opens)) at time zone 'Asia/Kolkata',
      (d + make_interval(hours => closes)) at time zone 'Asia/Kolkata','[)') * tstzrange(p_from,p_until,'[)')) as shifts
    from settings cross join generate_series(date_trunc('day',p_from at time zone 'Asia/Kolkata'),
      date_trunc('day',p_until at time zone 'Asia/Kolkata'),interval '1 day') d
  ), assets as (
    select id, name, location, tstzrange(greatest(created_at,p_from),p_until,'[)') as lifespan from public.resources
    where institution_id=p_institution and listed and archived_at is null and created_at < p_until
  ), loans as (
    select h.*, tstzrange(checked_out_at, checked_in_at,'[)') * a.lifespan as used,
      case when repair_started_at is not null then tstzrange(repair_started_at,repair_finished_at,'[)') * a.lifespan end as repair
    from public.handover_records h join assets a on a.id=h.resource_id
    where h.institution_id=p_institution and checked_out_at < p_until
      and (checked_in_at is null or checked_in_at >= p_from or return_confirmed_at >= p_from
        or (repair_started_at is not null and coalesce(repair_finished_at,p_until)>p_from))
  ), downtime as (
    select resource_id, range_agg(blocked) as blocks from (
      select resource_id,repair as blocked from loans where repair is not null
      union all
      select m.resource_id,tstzrange(m.starts_at,least(m.ends_at,m.cancelled_at),'[)') * a.lifespan
      from resourcehub_private.maintenance_windows m join assets a on a.id=m.resource_id
      where m.starts_at < p_until and m.ends_at > p_from and (m.cancelled_at is null or m.cancelled_at > m.starts_at)
    ) t group by resource_id
  ), capacity as (
    select a.*, (hours.shifts * tstzmultirange(a.lifespan)) - coalesce(d.blocks,'{}'::tstzmultirange) as service
    from assets a cross join hours left join downtime d on d.resource_id=a.id
  ), activity as (
    select resource_id,range_agg(used) as usage,
      sum(extract(epoch from upper(used) - lower(used))/3600) as actual,
      sum(extract(epoch from upper(repair) - lower(repair))/3600) as repairs,
      avg(extract(epoch from return_confirmed_at - checked_in_at)/60) filter
        (where return_confirmed_at >= p_from and return_confirmed_at < p_until) as inspection
    from loans group by resource_id
  ), demand as (
    select resource_id, count(*) filter(where status='expired') as lost,
      count(*) filter(where status='accepted') as claims,
      count(*) filter(where status='accepted' or (status='expired' and offer_expires_at is not null)) as decisions,
      avg(extract(epoch from updated_at-created_at)/60) filter(where status in ('accepted','expired')) as elapsed
    from public.waiting_list_entries where institution_id=p_institution and created_at>=p_from and created_at<p_until
    group by resource_id having count(distinct requester_user_id)>=5
  ), reservations as (
    select b.resource_id,
      count(*) filter(where b.status='approved' and b.ends_at<=p_until and b.ends_at>p_from and h.id is null) as uncollected,
      case when count(distinct b.requester_user_id) filter(where b.disrupted_at>=p_from and b.disrupted_at<p_until)>=5
        then count(*) filter(where b.disrupted_at>=p_from and b.disrupted_at<p_until and b.repair_move_result='moved') end as recovered
    from public.bookings b left join public.handover_records h on h.booking_id=b.id
    where b.institution_id=p_institution and ((b.ends_at>p_from and b.starts_at<p_until) or b.disrupted_at>=p_from)
    group by b.resource_id
  ), observations as (
    select a.id, a.name, a.location, coalesce(v.actual,0) as actual, coalesce(v.repairs,0) as repairs,
      v.inspection, coalesce(b.uncollected,0) as uncollected, b.recovered, q.lost, q.claims, q.decisions, q.elapsed,
      coalesce((select sum(extract(epoch from upper(r)-lower(r))/3600) from unnest(a.service) r),0) as service,
      coalesce((select sum(extract(epoch from upper(r)-lower(r))/3600) from unnest(a.service * v.usage) r),0) as occupied
    from capacity a left join activity v on v.resource_id=a.id left join demand q on q.resource_id=a.id
      left join reservations b on b.resource_id=a.id
  ), delivery as (
    select j.channel, count(*) filter(where j.status='sent') as accepted,
      count(*) filter(where j.status='failed') as failed, count(*) filter(where j.status='skipped') as skipped,
      count(*) filter(where j.status in ('pending','processing')) as queued,
      count(*) filter(where j.status in ('pending','processing') and j.attempts>0) as attempted,
      count(*) filter(where j.status in ('pending','processing') and n.title='Waiting-list offer' and j.created_at < p_until-interval '2 minutes') as delayed,
      max(extract(epoch from p_until-j.created_at)/60) filter(where j.status in ('pending','processing')) as oldest
    from public.notifications n join public.notification_delivery_jobs j on j.notification_id=n.id
    where n.institution_id=p_institution and j.created_at<p_until and (j.created_at>=p_from or j.status in ('pending','processing'))
    group by j.channel
  )
  select jsonb_build_object('assets',coalesce((select jsonb_agg(o order by o.name,o.id) from observations o),'[]'::jsonb),
    'delivery',coalesce((select jsonb_agg(d order by d.channel) from delivery d),'[]'::jsonb)) into result;
  return result;
end;
$$;
create function public.institution_observations(p_institution uuid,p_from timestamptz,p_until timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$
  select resourcehub_private.institution_observations(p_institution,p_from,p_until)
$$;
revoke all on function public.institution_observations(uuid,timestamptz,timestamptz),
  resourcehub_private.institution_observations(uuid,timestamptz,timestamptz) from public, anon, service_role;
grant execute on function public.institution_observations(uuid,timestamptz,timestamptz),
  resourcehub_private.institution_observations(uuid,timestamptz,timestamptz) to authenticated;

-- A campus opts in only from a verified staff session. Public contacts are explicit opt-ins.
alter table public.institutions add column staff_mfa_required boolean not null default false,
  add column support_email text check (length(support_email)<=254 and support_email ~ '^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$'),
  add column review_days integer check (review_days between 1 and 90);

create function resourcehub_private.staff_assured(required boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare enrolled boolean;
begin
  if auth.uid() is null then return false; end if;
  if nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal' = 'aal2' then return true; end if;
  if required then return false; end if;
  -- Local PostgreSQL fixtures have no Auth MFA schema.
  if to_regclass('auth.mfa_factors') is null then return true; end if;
  select exists(select from auth.mfa_factors where user_id=(select auth.uid()) and factor_type='totp' and status='verified') into enrolled;
  return not enrolled;
end;
$$;
revoke all on function resourcehub_private.staff_assured(boolean) from public,anon,authenticated,service_role;

create or replace function resourcehub_private.has_active_resource_role(p_institution_id uuid,p_role text)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.institution_memberships m
      join public.institution_membership_roles g on g.membership_id=m.id
      join public.institutions i on i.id=m.institution_id
    where m.institution_id=p_institution_id and m.user_id=(select auth.uid())
      and m.status='active' and i.is_active and g.role=p_role
      and case when p_role in ('resource_owner','institution_admin')
        then resourcehub_private.staff_assured(i.staff_mfa_required) else true end
  )
$$;

create function resourcehub_private.set_campus_access(p_institution uuid,p_require_mfa boolean,p_email text,p_days integer)
returns void language plpgsql security definer set search_path='' as $$
declare previous boolean;
begin
  select staff_mfa_required into previous from public.institutions where id=p_institution for update;
  if resourcehub_private.is_institution_admin(p_institution) is not true or
    (previous is distinct from p_require_mfa and not resourcehub_private.staff_assured(true)) then
    raise exception 'Administrator verification required' using errcode='42501';
  end if;
  update public.institutions set support_email=nullif(btrim(p_email),''), review_days=p_days,
    staff_mfa_required=p_require_mfa, updated_at=now() where id=p_institution;
end;
$$;
create function public.set_campus_access(p_institution uuid,p_require_mfa boolean,p_email text,p_days integer)
returns void language sql security invoker set search_path='' as $$
  select resourcehub_private.set_campus_access(p_institution,p_require_mfa,p_email,p_days)
$$;
revoke all on function public.set_campus_access(uuid,boolean,text,integer),
  resourcehub_private.set_campus_access(uuid,boolean,text,integer) from public,anon,service_role;
grant execute on function public.set_campus_access(uuid,boolean,text,integer),
  resourcehub_private.set_campus_access(uuid,boolean,text,integer) to authenticated;

create function resourcehub_private.guard_campus_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare campus text;
begin
  if tg_table_name='institutions' then
    campus := new.name;
  else
    if not new.listed then return new; end if;
    if tg_op='UPDATE' and old.listed and old.institution_id=new.institution_id then return new; end if;
    select name into campus from public.institutions where id=new.institution_id;
  end if;
  if lower(btrim(regexp_replace(coalesce(campus,''),'[[:space:]]+',' ','g'))) in ('','your institution name','institution name pending') then
    raise exception 'Ask a campus administrator to confirm the official name before publication.' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function resourcehub_private.guard_campus_identity() from public,anon,authenticated,service_role;
create trigger official_campus_name before update of name on public.institutions
  for each row execute function resourcehub_private.guard_campus_identity();
create trigger require_campus_before_listing before insert or update of listed,institution_id on public.resources
  for each row execute function resourcehub_private.guard_campus_identity();

-- Request metadata only. This never purges data or bypasses retention and legal holds.
create table public.account_requests (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  kind text not null check(kind in ('correction','removal')),
  status text not null default 'submitted' check(status in ('submitted','reviewing','on_hold','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index account_request_member_idx on public.account_requests(membership_id,created_at desc);
create unique index account_request_open_idx on public.account_requests(membership_id,kind) where status <> 'closed';
alter table public.account_requests enable row level security;
revoke all on public.account_requests from public,anon,authenticated,service_role;
grant select on public.account_requests to authenticated;
grant insert (membership_id,kind), update(status) on public.account_requests to authenticated;
create policy read_account_requests on public.account_requests for select to authenticated using (
  exists (select from public.institution_memberships m where m.id=membership_id and
    (m.user_id=(select auth.uid()) or resourcehub_private.is_institution_admin(m.institution_id)))
);
create policy submit_account_requests on public.account_requests for insert to authenticated with check (
  exists (select from public.institution_memberships m where m.id=membership_id and m.user_id=(select auth.uid()))
);
create policy review_account_requests on public.account_requests for update to authenticated using (
  status <> 'closed' and exists (select from public.institution_memberships m where m.id=membership_id
    and m.user_id is distinct from (select auth.uid()) and resourcehub_private.is_institution_admin(m.institution_id))
) with check (status in ('reviewing','on_hold','closed'));
create function resourcehub_private.account_request_timestamp() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function resourcehub_private.account_request_timestamp() from public,anon,authenticated,service_role;
create trigger account_request_timestamp before update on public.account_requests
  for each row execute function resourcehub_private.account_request_timestamp();

-- Resolve auth.uid once per statement. Preserve membership checks and owner access to drafts.
alter policy "Users can read their own profile" on public.profiles using (id=(select auth.uid()));
alter policy "Users can update their own editable profile fields" on public.profiles
  using (id=(select auth.uid())) with check (id=(select auth.uid()));
alter policy "Users and institution admins can read memberships" on public.institution_memberships
  using (user_id=(select auth.uid()) or resourcehub_private.is_institution_admin(institution_id));
alter policy "Users and institution admins can read membership roles" on public.institution_membership_roles
  using (exists(select from public.institution_memberships m where m.id=institution_membership_roles.membership_id
    and (m.user_id=(select auth.uid()) or resourcehub_private.is_institution_admin(m.institution_id))));
alter policy "Users and institution admins can read membership events" on public.institution_membership_events
  using (resourcehub_private.is_institution_admin(institution_id) or exists(select from public.institution_memberships m
    where m.id=institution_membership_events.membership_id and m.user_id=(select auth.uid())));
alter policy "Users can request their own institution membership" on public.institution_memberships
  with check (user_id=(select auth.uid()) and status='pending' and requested_role in ('student','resource_owner')
    and reviewed_at is null and reviewed_by is null and verified_at is null and verified_by is null
    and exists(select from public.institutions i where i.id=institution_memberships.institution_id and i.is_active));

-- Keep the anonymous path separate to avoid granting access to the privileged role predicate.
alter policy "Anyone can read listed resources at active institutions" on public.resources to anon;
alter policy "Resource owners can read their own resources" on public.resources
  using ((listed and exists(select from public.institutions i where i.id=resources.institution_id and i.is_active))
    or (owner_user_id=(select auth.uid()) and resourcehub_private.has_active_resource_role(institution_id,'resource_owner')));
alter policy "Resource owners can read their own resources" on public.resources rename to "Members can read active listings and their own inventory";

-- Match the busiest history, evidence, queue and moderation lookups. Retain existing indexes.
create index resources_by_campus on public.resources(institution_id,created_at desc,id);
create index resources_by_manager on public.resources(owner_membership_id,institution_id);
create index resources_by_owner on public.resources(owner_user_id,created_at desc,id);
create index booking_reporting_range on public.bookings(institution_id,ends_at,starts_at);
create index booking_membership_history on public.bookings(requester_membership_id,institution_id,starts_at desc);
create index notification_history on public.notifications(recipient_id,created_at desc,id);
create index notification_activity on public.notifications(activity_event_id);
create index notification_campus on public.notifications(institution_id,created_at desc);
create index incident_reporting_range on public.incidents(institution_id,created_at desc,id);
create index incident_booking_evidence on public.incidents(booking_id,resource_id,institution_id);
create index activity_booking_history on public.activity_events(booking_id,institution_id,created_at desc);
create index activity_asset_history on public.activity_events(resource_id,institution_id,created_at desc);
create index activity_incident_history on public.activity_events(incident_id,institution_id,created_at desc);
create index waiting_student_history on public.waiting_list_entries(requester_user_id,created_at desc,id);
create index waiting_campus_outcomes on public.waiting_list_entries(institution_id,created_at,resource_id);
create index waiting_asset_history on public.waiting_list_entries(resource_id,institution_id,starts_at);
create index handover_checkout_evidence on public.handover_records(check_out_report_id);
create index handover_checkin_evidence on public.handover_records(check_in_report_id);

-- Deferred checks allow role replacement or safe reassignment within one transaction.
create function resourcehub_private.protect_unresolved_custody() returns trigger
language plpgsql security definer set search_path='' as $$
declare member uuid;
begin
  if tg_table_name='institution_membership_roles' then
    if old.role<>'resource_owner' then return null; end if;
    member:=old.membership_id;
  else
    member:=old.id;
  end if;
  if exists(select from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
            where m.id=member and m.status='active' and g.role='resource_owner') then return null; end if;
  perform r.id from public.resources r where r.owner_membership_id=member order by r.id for update;
  if exists (select from public.resources r where r.owner_membership_id=member and (
      exists(select from public.bookings b where b.resource_id=r.id and b.status='in_use') or
      exists(select from public.handover_records h where h.resource_id=r.id
        and (h.return_confirmed_at is null or (h.repair_started_at is not null and h.repair_finished_at is null)))
    )) then
    raise exception 'Resolve outstanding loans, inspections and repairs or transfer custody before removing the manager.' using errcode='23514';
  end if;
  return null;
end;
$$;
revoke all on function resourcehub_private.protect_unresolved_custody() from public,anon,authenticated,service_role;
create constraint trigger protect_open_loans_on_role_removal
  after delete or update on public.institution_membership_roles deferrable initially deferred
  for each row execute function resourcehub_private.protect_unresolved_custody();
create constraint trigger protect_open_loans_on_deactivation
  after delete or update on public.institution_memberships deferrable initially deferred
  for each row execute function resourcehub_private.protect_unresolved_custody();

-- These service-only ledgers additionally deny direct access if a future grant drifts.
alter table resourcehub_private.weekly_receipts enable row level security;
alter table resourcehub_private.calendar_tokens enable row level security;
-- The student requests a five minute reference. A different, active manager
-- checks the physical unit before collection. Self-service remains the default.
create table resourcehub_private.collection_pass (
  booking_id uuid primary key references public.bookings on delete cascade,
  reference text not null,
  asset_tag text,
  expires_at timestamptz not null,
  released_by uuid references public.profiles on delete set null,
  released_at timestamptz
);
alter table resourcehub_private.collection_pass enable row level security;
revoke all on resourcehub_private.collection_pass from public,anon,authenticated,service_role;
create index collection_queue on resourcehub_private.collection_pass(expires_at) where released_at is null;
create index collection_reviewer on resourcehub_private.collection_pass(released_by);
create table resourcehub_private.release_delegates (
  resource_id uuid primary key references public.resources on delete cascade,
  appointed_by uuid not null references public.profiles on delete cascade,
  staff uuid not null references public.profiles on delete cascade,
  until_at timestamptz not null
);
create index delegated_collections on resourcehub_private.release_delegates(staff,until_at);
create index appointments_by on resourcehub_private.release_delegates(appointed_by);
alter table resourcehub_private.release_delegates enable row level security;
revoke all on resourcehub_private.release_delegates from public,anon,authenticated,service_role;

create function public.assign_collection_shift(p_resource uuid,p_membership uuid,p_until timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare r public.resources; person uuid;
begin
  select * into r from public.resources where id=p_resource and owner_user_id=auth.uid()
    and resourcehub_private.has_active_resource_role(institution_id,'resource_owner') for no key update;
  if not found then raise exception 'Manager required.' using errcode='42501'; end if;
  if p_membership is null then
    delete from resourcehub_private.release_delegates where resource_id=p_resource returning staff into person;
  else
    select m.user_id into person from public.institution_memberships m join public.institution_membership_roles mr
      on mr.membership_id=m.id where m.id=p_membership and m.user_id<>auth.uid() and m.institution_id=r.institution_id
      and m.status='active' and mr.role='resource_owner';
    if not found or p_until is null or p_until<=now() or p_until>now()+interval '7 days' then
      raise exception 'Choose another active manager and a shift of up to seven days.' using errcode='22023'; end if;
    insert into resourcehub_private.release_delegates values(r.id,auth.uid(),person,p_until)
      on conflict(resource_id) do update set staff=excluded.staff,until_at=excluded.until_at,appointed_by=excluded.appointed_by;
  end if;
  insert into resourcehub_private.asset_log(resource_id,actor,action,subject)
    values(r.id,auth.uid(),case when p_membership is null then 'release_revoked' else 'release_delegated' end,person);
  if person is not null then
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(person,r.institution_id,'Collection shift',case when p_membership is null then 'Collection access ended for '||r.name
        else format('Verify collections for %s until %s IST.',r.name,to_char(p_until at time zone 'Asia/Kolkata','DD Mon HH24:MI')) end,
        jsonb_build_object('type','collection_shift'));
  end if;
end $$;

create function resourcehub_private.can_release(r public.resources, student uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid()<>student and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner')
    and (auth.uid()=r.owner_user_id or exists(select from resourcehub_private.release_delegates d
      join public.institution_memberships m on m.id=r.owner_membership_id and m.status='active'
      join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='resource_owner'
      where d.resource_id=r.id and d.appointed_by=r.owner_user_id and d.staff=auth.uid() and d.until_at>now()))
$$;
revoke all on function resourcehub_private.can_release(public.resources,uuid) from public,anon,authenticated,service_role;

create function public.collection_desk(p_action text,p_booking uuid default null,p_reference text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.resources; b public.bookings; pass resourcehub_private.collection_pass; tag text; kit jsonb; supervised boolean;
begin
  if auth.uid() is null then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action='queue' then
    return (select coalesce(jsonb_agg(row_data),'[]') from (
      select jsonb_build_object('id',b1.id,'resource',r1.name,'student',p.display_name,'tag',c.asset_tag,'expires',c.expires_at) row_data
        from resourcehub_private.collection_pass c join public.bookings b1 on b1.id=c.booking_id
        join public.resources r1 on r1.id=b1.resource_id join public.profiles p on p.id=b1.requester_user_id
        where b1.status='approved' and c.expires_at>now() and c.released_at is null
          and resourcehub_private.can_release(r1,b1.requester_user_id) order by c.expires_at limit 50
    ) q);
  end if;
  select * into b from public.bookings where id=p_booking and status in ('approved','in_use');
  if not found then raise exception 'Booking unavailable.' using errcode='42501'; end if;
  select * into r from public.resources where id=b.resource_id;
  select asset_tag into tag from resourcehub_private.asset_rules where resource_id=r.id;
  if p_action='release' and resourcehub_private.can_release(r,b.requester_user_id) then
    update resourcehub_private.collection_pass set released_by=auth.uid(),released_at=clock_timestamp()
      where booking_id=b.id and reference=upper(btrim(p_reference)) and expires_at>clock_timestamp()
        and released_at is null and asset_tag is not distinct from tag and b.status='approved'
        and not resourcehub_private.in_maintenance(r.id,now(),b.ends_at);
    if not found then raise exception 'Check the reference and current status.' using errcode='55000'; end if;
    insert into resourcehub_private.asset_log(resource_id,actor,action,subject) values(r.id,auth.uid(),'release',b.id);
    return 'true'::jsonb;
  end if;
  if p_action is distinct from 'request' or b.requester_user_id<>auth.uid()
    or not resourcehub_private.has_active_resource_role(b.institution_id,'student') then
    raise exception 'Booking unavailable.' using errcode='42501'; end if;
  select coalesce(jsonb_agg(component),'[]') into kit from (
    select distinct left(btrim(v->>'value'),80) component from jsonb_array_elements(r.specifications) v
      where lower(btrim(v->>'label'))='kit' and length(btrim(v->>'value'))>0 order by 1 limit 20
  ) parts;
  supervised:=b.status='approved' and resourcehub_private.asset_review_required(r);
  if supervised then
    if now()<b.starts_at or now()>=b.ends_at or resourcehub_private.in_maintenance(r.id,now(),b.ends_at)
      or not resourcehub_private.has_clearance(r,b.requester_membership_id,b.requester_user_id,b.ends_at)
      then raise exception 'Collection unavailable.' using errcode='55000'; end if;
    insert into resourcehub_private.collection_pass as old(booking_id,reference,asset_tag,expires_at)
      values(b.id,upper(left(gen_random_uuid()::text,8)),tag,least(now()+interval '5 minutes',b.ends_at))
      on conflict(booking_id) do update set reference=excluded.reference,asset_tag=excluded.asset_tag,
        expires_at=excluded.expires_at,released_by=null,released_at=null
        where old.expires_at<=now() or old.asset_tag is distinct from excluded.asset_tag;
    select * into pass from resourcehub_private.collection_pass where booking_id=b.id;
  end if;
  return jsonb_build_object('kit',kit,'required',supervised,'tag',case when supervised then tag end,
    'reference',pass.reference,'expires',pass.expires_at,'released',pass.released_at is not null);
end $$;

create function resourcehub_private.require_collection_release()
returns trigger language plpgsql security definer set search_path='' as $$
declare r public.resources;
begin
  select * into strict r from public.resources where id=new.resource_id;
  if resourcehub_private.asset_review_required(r) and not exists(
    select from resourcehub_private.collection_pass c
      join public.institution_memberships m on m.user_id=c.released_by and m.institution_id=r.institution_id and m.status='active'
      join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='resource_owner'
      left join resourcehub_private.asset_rules a on a.resource_id=r.id
      where c.booking_id=new.id and c.expires_at>clock_timestamp() and c.released_at is not null
        and c.released_by<>new.requester_user_id and c.asset_tag is not distinct from a.asset_tag
        and (c.released_by=r.owner_user_id or exists(select from resourcehub_private.release_delegates d
          where d.resource_id=r.id and d.appointed_by=r.owner_user_id and d.staff=c.released_by and d.until_at>clock_timestamp()))
  ) then raise exception 'Manager release required.' using errcode='55000'; end if;
  return new;
end $$;
create trigger collection_release before update of status on public.bookings for each row
  when(new.status='in_use' and old.status<>'in_use') execute function resourcehub_private.require_collection_release();
revoke all on function resourcehub_private.require_collection_release() from public,anon,authenticated,service_role;
revoke all on function public.collection_desk(text,uuid,text),public.assign_collection_shift(uuid,uuid,timestamptz) from public,anon,service_role;
grant execute on function public.collection_desk(text,uuid,text),public.assign_collection_shift(uuid,uuid,timestamptz) to authenticated;

create or replace function resourcehub_private.notify_waiting_list_offer()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='offered' and old.status is distinct from new.status then
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select new.requester_user_id,new.institution_id,'Waiting-list offer',
        format('%s · %s–%s IST. Claim by %s IST in My bookings.',r.name,
          to_char(new.starts_at at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),
          to_char(new.ends_at at time zone 'Asia/Kolkata','DD Mon HH24:MI'),
          to_char(coalesce(new.offer_expires_at,new.starts_at) at time zone 'Asia/Kolkata','DD Mon HH24:MI')),
        jsonb_build_object('type','slot_offer','entryId',new.id,'expires',new.offer_expires_at)
        from public.resources r where r.id=new.resource_id;
  end if;
  return new;
end $$;

-- Append-only service notes. Only the deliberately public summary goes to affected students.
create table public.service_notes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings on delete cascade,
  resource_id uuid not null references public.resources on delete cascade,
  actor uuid not null references public.profiles,
  asset_name text not null, needs_review boolean not null,
  stage text not null check(stage in ('Diagnosing','Parts ordered','Testing','Safety verified')),
  summary text not null, staff_note text not null, next_update timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index service_booking on public.service_notes(booking_id,created_at desc);
create index service_asset on public.service_notes(resource_id,created_at desc);
create index service_author on public.service_notes(actor);
alter table public.service_notes enable row level security;
revoke all on public.service_notes from public,anon,authenticated,service_role;
grant select on public.service_notes to authenticated;
create policy service_staff_only on public.service_notes for select to authenticated using (
  exists(select from public.resources r where r.id=resource_id and (
    (r.owner_user_id=(select auth.uid()) and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner'))
    or resourcehub_private.has_active_resource_role(r.institution_id,'institution_admin')))
);

create function public.repair_update(p_booking uuid,p_state text,p_update text,p_due timestamptz,p_private text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.resources; h public.handover_records; confirmation boolean:=p_state='Safety verified';
begin
  select res.* into r from public.resources res join public.handover_records hr on hr.resource_id=res.id
    where hr.booking_id=p_booking and hr.student_user_id<>auth.uid() and (
      (not confirmation and res.owner_user_id=auth.uid() and resourcehub_private.has_active_resource_role(res.institution_id,'resource_owner'))
      or (confirmation and res.owner_user_id<>auth.uid() and resourcehub_private.has_active_resource_role(res.institution_id,'institution_admin')))
    for no key update of res;
  if not found then raise exception 'Review unavailable.' using errcode='42501'; end if;
  select * into h from public.handover_records where booking_id=p_booking for update;
  if h.repair_started_at is null or h.repair_finished_at is not null or h.repair_started_by=auth.uid() and confirmation
    then raise exception 'No open service request.' using errcode='55000'; end if;
  if p_state is null or p_state not in ('Diagnosing','Parts ordered','Testing','Safety verified') or
     p_update is null or length(btrim(p_update)) not between 10 and 400 or p_private is null or length(p_private)>1000
     or (not confirmation and (p_due is null or p_due<=now() or p_due>now()+interval '90 days'))
     then raise exception 'Review the service details.' using errcode='22023'; end if;
  if confirmation and (select stage from public.service_notes where booking_id=p_booking order by created_at desc limit 1)
    is distinct from 'Testing' then raise exception 'Testing report required.' using errcode='55000'; end if;
  insert into public.service_notes(booking_id,resource_id,actor,stage,summary,staff_note,next_update,asset_name,needs_review)
    values(p_booking,r.id,auth.uid(),p_state,btrim(p_update),btrim(p_private),p_due,r.name,resourcehub_private.asset_review_required(r));
  if confirmation then
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(r.owner_user_id,r.institution_id,'Safety verified',r.name||' has an independent safety check. Review and complete the repair.',
        jsonb_build_object('type','collection_shift'));
  else
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select distinct b.requester_user_id,r.institution_id,'Maintenance update',
        format('%s · %s. %s Next update by %s IST.',r.name,p_state,btrim(p_update),
          to_char(p_due at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI')),jsonb_build_object('type','repair_update')
        from public.bookings b where b.resource_id=r.id and (b.id=p_booking or
          (b.status in ('approved','pending') and b.disrupted_at is not null and b.ends_at>=h.repair_started_at));
    if p_state='Testing' and resourcehub_private.asset_review_required(r) then
      insert into public.notifications(recipient_id,institution_id,title,body,details)
        select m.user_id,r.institution_id,'Independent safety review',format('Inspect %s and review testing before release.',r.name),
          jsonb_build_object('type','booking_appeal') from public.institution_memberships m
          join public.institution_membership_roles mr on m.id=mr.membership_id
          where m.institution_id=r.institution_id and m.status='active' and mr.role='institution_admin'
            and m.user_id not in(r.owner_user_id,h.student_user_id,h.repair_started_by);
    end if;
  end if;
end $$;
revoke all on function public.repair_update(uuid,text,text,timestamptz,text) from public,anon,service_role;
grant execute on function public.repair_update(uuid,text,text,timestamptz,text) to authenticated;

create function resourcehub_private.require_second_review() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.resources r where r.id=new.resource_id and resourcehub_private.asset_review_required(r))
    and not coalesce((select s.stage='Safety verified' and s.actor<>auth.uid()
      and exists(select from public.institution_memberships m join public.institution_membership_roles mr on m.id=mr.membership_id
        where m.institution_id=new.institution_id and m.user_id=s.actor and m.status='active' and mr.role='institution_admin')
      from public.service_notes s where s.booking_id=new.booking_id order by s.created_at desc limit 1),false)
    then raise exception 'Independent safety review required.' using errcode='55000'; end if;
  return new;
end $$;
revoke all on function resourcehub_private.require_second_review() from public,anon,authenticated,service_role;
create trigger service_second_review before update of repair_finished_at on public.handover_records
  for each row when(old.repair_finished_at is null and new.repair_finished_at is not null)
  execute function resourcehub_private.require_second_review();

-- Append an incident for discrepant condition reports or missing parts. The
-- case is a request for review and does not assign blame or change eligibility.
create function resourcehub_private.handover_case() returns trigger
language plpgsql security definer set search_path='' as $$
declare ticket uuid; b public.bookings; heading text; details text;
begin
  if tg_table_name='condition_reports' then
    if not exists(select from unnest(new.checklist) item where item like 'Kit · Missing · %') then return new; end if;
    heading:='Missing kit item';
    details:='A kit item was reported missing. Compare inspection records and contact the student.';
  else
    if not exists(select from public.condition_reports cr where cr.id=new.check_in_report_id and cr.rating<>new.return_rating)
      then return new; end if;
    heading:='Return condition review';
    details:='The inspection differs from the reported return. Compare both records and invite a response before resolving.';
  end if;
  select * into strict b from public.bookings where id=new.booking_id;
  insert into public.incidents(institution_id,resource_id,booking_id,reporter_membership_id,reporter_user_id,severity,title,description)
    values(b.institution_id,b.resource_id,b.id,b.requester_membership_id,b.requester_user_id,'medium',heading,details)
    returning id into ticket;
  insert into public.incident_events(incident_id,institution_id,actor_id,to_status,note)
    values(ticket,b.institution_id,auth.uid(),'open','Automatic review opened from the handover record. No penalty applied.');
  insert into public.notifications(recipient_id,institution_id,title,body,details)
    select person,b.institution_id,heading,details,jsonb_build_object('type','handover_review','student',person=b.requester_user_id)
      from (select b.requester_user_id person union select owner_user_id from public.resources where id=b.resource_id) people;
  return new;
end $$;
revoke all on function resourcehub_private.handover_case() from public,anon,authenticated,service_role;
create trigger kit_case after insert on public.condition_reports for each row execute function resourcehub_private.handover_case();
create trigger inspection_case after update of return_confirmed_at on public.handover_records
  for each row when(new.return_confirmed_at is not null and old.return_confirmed_at is null)
  execute function resourcehub_private.handover_case();

-- Check each configured kit component on the server as well as in the form.
create function resourcehub_private.require_kit_report() returns trigger language plpgsql security definer set search_path='' as $$
declare item text;
begin
  for item in select distinct left(btrim(v->>'value'),80) from public.bookings b join public.resources r on r.id=b.resource_id,
      lateral jsonb_array_elements(r.specifications) v where b.id=new.booking_id
      and lower(btrim(v->>'label'))='kit' and length(btrim(v->>'value'))>0 order by 1 limit 20
  loop
    if (select count(*) from unnest(new.checklist) entry where entry in
       ('Kit · Present · '||item,'Kit · Missing · '||item,'Kit · Not applicable · '||item))<>1 then
      raise exception 'Check every kit item.' using errcode='22023';
    end if;
  end loop;
  if exists(select from unnest(new.checklist) entry where entry like 'Kit · Missing · %')
      and length(btrim(new.notes))<10 then raise exception 'Describe missing parts.' using errcode='22023'; end if;
  return new;
end $$;
revoke all on function resourcehub_private.require_kit_report() from public,anon,authenticated,service_role;
create trigger validate_kit before insert on public.condition_reports for each row execute function resourcehub_private.require_kit_report();

-- New custody milestones share a stable correlation ID without recording evidence,
-- names, private notes or collection references in the activity feed.
create function resourcehub_private.trace_handover() returns trigger language plpgsql security definer set search_path='' as $$
declare prior text; current_stage text;
begin
  prior:=case when old.repair_started_at is not null then 'maintenance'
    when old.return_confirmed_at is not null then 'accepted'
    when old.checked_in_at is not null then 'inspection'
    when old.checkout_verified_at is not null then 'verified' else 'collected' end;
  current_stage:=case when new.repair_finished_at is not null then 'repaired'
    when new.repair_started_at is not null then 'maintenance'
    when new.return_confirmed_at is not null then 'accepted'
    when new.checked_in_at is not null then 'inspection'
    when new.checkout_verified_at is not null then 'verified' else 'collected' end;
  if prior is distinct from current_stage then
    insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary,metadata)
      values(new.institution_id,auth.uid(),new.resource_id,new.booking_id,'handover_'||current_stage,
        case current_stage when 'repaired' then 'Repair and safety check completed.'
          when 'maintenance' then 'Maintenance started.' when 'accepted' then 'Manager inspected the return.'
          when 'inspection' then 'Return submitted for inspection.' else 'Manager verified collection.' end,
        jsonb_build_object('correlation_id',new.id,'previous',prior,'current',current_stage));
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.trace_handover() from public,anon,authenticated,service_role;
create trigger trace_handover after update of checkout_verified_at,checked_in_at,return_confirmed_at,repair_started_at,repair_finished_at
  on public.handover_records for each row execute function resourcehub_private.trace_handover();

-- Signup invokes this through the Auth trigger, never through an API role.
revoke all on function public.handle_new_auth_user_profile() from public,anon,authenticated,service_role;
