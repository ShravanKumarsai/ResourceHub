-- A repair may run past the original session. Keep eligibility to move it
-- even once the equipment is back in service. No time is held by a preference.
alter table public.bookings
  add column disrupted_at timestamptz,
  add column preferred_start timestamptz,
  add column preferred_end timestamptz,
  add column replaces_booking_id uuid references public.bookings(id),
  add constraint booking_preference_pair check (
    (preferred_start is null and preferred_end is null) or
    (preferred_start is not null and preferred_end is not null and preferred_end > preferred_start and disrupted_at is not null)
  );
create unique index one_pending_move on public.bookings(replaces_booking_id)
  where status='pending' and replaces_booking_id is not null;
create index booking_move_history on public.bookings(replaces_booking_id) where replaces_booking_id is not null;

create function resourcehub_private.track_booking_disruption()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.under_repair then
    update public.bookings set disrupted_at=clock_timestamp()
      where resource_id=new.id and status in ('approved','pending') and ends_at>clock_timestamp();
  else
    -- The normal completion notice covers unexpired bookings. Include anyone
    -- whose session ended during this repair as well.
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select distinct b.requester_user_id,new.institution_id,'Rescheduling available',
        format('%s is repaired. Choose a new session under My bookings. Saved times still need confirmation.',new.name),
        jsonb_build_object('type','repair_update','url','/student/bookings')
      from public.bookings b where b.resource_id=new.id and b.status in ('approved','pending')
        and b.ends_at<=clock_timestamp() and b.ends_at>b.disrupted_at;
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.track_booking_disruption() from public,anon,authenticated,service_role;
create trigger track_booking_disruption after update of under_repair on public.resources
  for each row when (old.under_repair is distinct from new.under_repair)
  execute function resourcehub_private.track_booking_disruption();
update public.bookings b set disrupted_at=now() from public.resources r
  where r.id=b.resource_id and r.under_repair and b.status in ('approved','pending') and b.ends_at>now();

create function public.save_repair_preference(p_booking_id uuid, p_start timestamptz, p_end timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare
  b public.bookings;
  r public.resources;
begin
  select res.* into r from public.resources res join public.bookings src on src.resource_id=res.id
    where src.id=p_booking_id and src.requester_user_id=auth.uid()
      and resourcehub_private.has_active_resource_role(res.institution_id,'student') for share of res;
  if not found then raise exception 'Booking unavailable.' using errcode='42501'; end if;
  select * into b from public.bookings where id=p_booking_id and requester_user_id=auth.uid() for update;
  if not found or b.disrupted_at is null or b.status not in ('approved','pending')
    or (b.status='pending' and b.replaces_booking_id is not null)
    or exists(select from public.bookings where replaces_booking_id=b.id and status='pending') then
    raise exception 'This booking cannot be rescheduled.' using errcode='42501';
  end if;
  if p_start is not null or p_end is not null then
    if not r.under_repair then raise exception 'Repair completed.' using errcode='55000'; end if;
    if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
      or p_start<=clock_timestamp() or p_end<=p_start or p_start>now()+interval '3650 days'
      or p_end-p_start>make_interval(hours=>r.max_duration_hours)
      or not resourcehub_private.in_booking_hours(r.institution_id,p_start,p_end)
      or (p_start=b.starts_at and p_end=b.ends_at)
      or not exists(select from public.resource_day_slots(r.id,(p_start at time zone 'Asia/Kolkata')::date) s where s.starts_at=p_start)
      or not exists(select from public.resource_day_slots(r.id,(p_start at time zone 'Asia/Kolkata')::date) s where s.ends_at=p_end)
      then raise exception 'Invalid preferred time.' using errcode='22023'; end if;
    if exists(select from public.bookings x where x.resource_id=r.id and x.status in ('approved','in_use')
        and x.starts_at<p_end and x.ends_at>p_start)
      or exists(select from resourcehub_private.maintenance_windows w where w.resource_id=r.id
        and w.cancelled_at is null and w.starts_at<p_end and w.ends_at>p_start)
      or resourcehub_private.held_slot(r.id,p_start,p_end,auth.uid())
      then raise exception 'Time unavailable.' using errcode='23P01'; end if;
  end if;
  update public.bookings set preferred_start=p_start,preferred_end=p_end where id=b.id;
end $$;
revoke all on function public.save_repair_preference(uuid,timestamptz,timestamptz) from public,anon,service_role;
grant execute on function public.save_repair_preference(uuid,timestamptz,timestamptz) to authenticated;

-- Show the original slot first where feasible. The booking form and the
-- final transaction still recheck the selected resource and time.
create function public.repair_alternatives(p_booking_id uuid)
returns table(resource_id uuid, name text, category text, location text, hourly_rate numeric,
  approval_mode text, same_time boolean, same_category boolean, max_hours integer, training_required boolean)
language sql stable security definer set search_path='' as $$
  select r.id, r.name::text, r.category::text, r.location::text, r.hourly_rate::numeric, r.approval_mode::text,
    b.starts_at>statement_timestamp() and b.ends_at-b.starts_at<=make_interval(hours=>r.max_duration_hours)
      and resourcehub_private.in_booking_hours(r.institution_id,b.starts_at,b.ends_at)
      and not resourcehub_private.in_maintenance(r.id,b.starts_at,b.ends_at)
      and not resourcehub_private.held_slot(r.id,b.starts_at,b.ends_at,auth.uid())
      and not exists(select from public.bookings x where x.resource_id=r.id and x.starts_at<b.ends_at
        and x.ends_at>b.starts_at and (x.status in ('approved','in_use') or (x.status='pending' and x.requester_user_id=auth.uid())))
      and (r.approval_mode='owner' or resourcehub_private.has_clearance(r,b.requester_membership_id,auth.uid(),b.ends_at)),
    lower(r.category)=lower(src.category), r.max_duration_hours, resourcehub_private.asset_review_required(r)
  from public.bookings b join public.resources src on src.id=b.resource_id
    join public.resources r on r.institution_id=b.institution_id and r.id<>src.id
  where b.id=p_booking_id and b.requester_user_id=auth.uid() and b.status in ('pending','approved')
    and b.disrupted_at is not null and resourcehub_private.has_active_resource_role(b.institution_id,'student')
    and r.listed and r.archived_at is null and not r.under_repair and r.availability<>'unavailable'
    and not exists(select from public.incidents i where i.resource_id=r.id and i.status='investigating' and i.severity='critical')
  order by 8 desc,7 desc,5,2,r.id limit 50
$$;
revoke all on function public.repair_alternatives(uuid) from public,anon,service_role;
grant execute on function public.repair_alternatives(uuid) to authenticated;

-- Allow unused disrupted reservations and pending moves to be released after their start.
create or replace function public.cancel_resource_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_event_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_booking.requester_user_id <> v_actor
    or v_booking.status not in ('pending', 'approved') or (v_booking.starts_at <= now() and v_booking.disrupted_at is null and not (v_booking.status='pending' and v_booking.replaces_booking_id is not null))
  then raise exception 'This booking cannot be cancelled by the caller.' using errcode = '42501'; end if;
  update public.bookings set status = 'cancelled', cancelled_at = now() where id = v_booking.id;
  insert into public.activity_events (institution_id, actor_id, resource_id, booking_id, event_type, summary)
  values (v_booking.institution_id, v_actor, v_booking.resource_id, v_booking.id, 'booking_cancelled', 'A booking was cancelled.')
  returning id into v_event_id;
  insert into public.notifications (recipient_id, institution_id, activity_event_id, title, body)
  select resource.owner_user_id, v_booking.institution_id, v_event_id, 'Booking cancelled', 'A booking for your resource was cancelled.'
  from public.resources as resource where resource.id = v_booking.resource_id;
end;
$$;

-- Single booking implementation for ordinary requests and protected replacement requests.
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
    AND booking.status IN ('pending', 'approved', 'in_use');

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

REVOKE ALL ON FUNCTION resourcehub_private.create_resource_booking(
  uuid, timestamptz, timestamptz, text, uuid, uuid
) FROM PUBLIC, anon, authenticated, service_role;

create or replace function resourcehub_private.create_resource_booking(
  p_resource_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,p_purpose text,p_idempotency_key uuid
) returns uuid language sql security definer set search_path='' as $$
  select resourcehub_private.create_resource_booking(p_resource_id,p_starts_at,p_ends_at,p_purpose,p_idempotency_key,null)
$$;

-- Both automatic confirmation and manager approval pass through this trigger.
-- Any failure rolls back the entire change, including the old slot's release.
create function resourcehub_private.finish_booking_move()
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
        and institution_id=new.institution_id and status='approved' and disrupted_at is not null
      returning * into original;
    if not found then raise exception 'This booking cannot be rescheduled.' using errcode='55000'; end if;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select owner_user_id,new.institution_id,'Booking moved',format('A student released their original session on %s after maintenance.',name),
        jsonb_build_object('type','booking_moved','url','/owner/requests')
      from public.resources where id=original.resource_id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select new.requester_user_id,new.institution_id,'Replacement confirmed',
        format('Your new booking for %s is confirmed. The original slot has been released.',name),
        jsonb_build_object('type','repair_update','url','/student/bookings')
      from public.resources where id=new.resource_id;
    insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary,metadata)
      values(new.institution_id,auth.uid(),new.resource_id,new.id,'booking_rescheduled','A maintenance replacement was confirmed.',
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
revoke all on function resourcehub_private.finish_booking_move() from public,anon,authenticated,service_role;
create trigger finish_booking_move after insert or update of status on public.bookings
  for each row execute function resourcehub_private.finish_booking_move();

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
  if original.status='approved' and original.disrupted_at is not null then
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

-- A stale Withdraw button must never cancel a replacement already approved
-- by the manager, even if review and withdrawal happen at the same time.
create function public.withdraw_booking_move(p_booking_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform id from public.bookings where id=p_booking_id and requester_user_id=auth.uid()
    and status='pending' and replaces_booking_id is not null for update;
  if not found then raise exception 'This booking cannot be rescheduled.' using errcode='55000'; end if;
  perform public.cancel_resource_booking(p_booking_id);
end $$;
revoke all on function public.withdraw_booking_move(uuid) from public,anon,service_role;
grant execute on function public.withdraw_booking_move(uuid) to authenticated;
