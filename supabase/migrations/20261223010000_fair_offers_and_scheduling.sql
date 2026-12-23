-- Until administrators save explicit rules, existing RPC clients retain their
-- original allowed hours. The visual picker defaults to 08:00–20:00 local.
alter table resourcehub_private.institution_accountability_settings
  add column opening_hour integer check(opening_hour between 0 and 22),
  add column closing_hour integer check(closing_hour between 1 and 23),
  add column step_minutes integer not null default 30 check(step_minutes in (15,30,60)),
  add column hold_minutes integer not null default 30 check(hold_minutes between 5 and 1440);

create function public.booking_hours(p_institution_id uuid)
returns table(opening_hour integer, closing_hour integer, step_minutes integer, hold_minutes integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not resourcehub_private.has_active_resource_role(p_institution_id,'institution_admin') then
    raise exception 'Institution administrator required.' using errcode = '42501';
  end if;
  return query select coalesce(s.opening_hour,8),coalesce(s.closing_hour,20),
    coalesce(s.step_minutes,30),coalesce(s.hold_minutes,30)
  from public.institutions i left join resourcehub_private.institution_accountability_settings s
    on s.institution_id = i.id where i.id = p_institution_id;
end;
$$;
revoke all on function public.booking_hours(uuid) from public, anon, service_role;
grant execute on function public.booking_hours(uuid) to authenticated;

create function public.set_booking_hours(p_institution_id uuid, p_open integer, p_close integer,
  p_step integer, p_hold integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not resourcehub_private.has_active_resource_role(p_institution_id,'institution_admin') then
    raise exception 'Institution administrator required.' using errcode = '42501';
  end if;
  if p_open is null or p_close is null or p_close <= p_open then
    raise exception 'Opening hours are invalid.' using errcode = '22023';
  end if;
  insert into resourcehub_private.institution_accountability_settings
    (institution_id,opening_hour,closing_hour,step_minutes,hold_minutes,updated_at)
  values(p_institution_id,p_open,p_close,p_step,p_hold,pg_catalog.clock_timestamp())
  on conflict(institution_id) do update set opening_hour=excluded.opening_hour,
    closing_hour=excluded.closing_hour,step_minutes=excluded.step_minutes,
    hold_minutes=excluded.hold_minutes,updated_at=excluded.updated_at;
end;
$$;
revoke all on function public.set_booking_hours(uuid,integer,integer,integer,integer) from public, anon, service_role;
grant execute on function public.set_booking_hours(uuid,integer,integer,integer,integer) to authenticated;

create function resourcehub_private.in_booking_hours(p_institution_id uuid, p_start timestamptz,p_end timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from resourcehub_private.institution_accountability_settings s
    cross join lateral (select p_start at time zone s.timezone as a,p_end at time zone s.timezone as b) t
    where s.institution_id=p_institution_id and s.opening_hour is not null and (
      t.a::date <> t.b::date or t.a::time < pg_catalog.make_time(s.opening_hour,0,0)
      or t.b::time > pg_catalog.make_time(s.closing_hour,0,0)
      or extract(minute from t.a)::integer % s.step_minutes <> 0
      or extract(minute from t.b)::integer % s.step_minutes <> 0
      or extract(second from t.a) <> 0 or extract(second from t.b) <> 0
    )
  );
$$;
revoke all on function resourcehub_private.in_booking_hours(uuid,timestamptz,timestamptz)
  from public, anon, authenticated, service_role;

-- A waiting-list offer protects the exact requested interval for one student.
-- All queue transitions take the booking lock before touching queue rows.
alter table public.waiting_list_entries add column offer_expires_at timestamptz;
create index waiting_list_expiry_idx on public.waiting_list_entries (offer_expires_at, resource_id)
  where status = 'offered';
create index waiting_list_open_idx on public.waiting_list_entries (resource_id, created_at, id)
  where status in ('waiting','offered','accepted');

create function resourcehub_private.held_slot(
  p_resource uuid, p_start timestamptz, p_end timestamptz, p_claimant uuid
) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.waiting_list_entries w
    where w.resource_id = p_resource and w.starts_at < p_end and w.ends_at > p_start
      and (w.status = 'offered' or (w.status = 'accepted' and exists (
        select 1 from public.bookings b where b.resource_id = w.resource_id
          and b.requester_user_id = w.requester_user_id and b.starts_at = w.starts_at
          and b.ends_at = w.ends_at and b.status = 'pending'
      )))
      and (w.requester_user_id is distinct from p_claimant or w.starts_at <> p_start
           or w.ends_at <> p_end or (w.status = 'offered' and w.offer_expires_at <= pg_catalog.clock_timestamp()))
  );
$$;
revoke all on function resourcehub_private.held_slot(uuid,timestamptz,timestamptz,uuid)
  from public, anon, authenticated, service_role;

create function resourcehub_private.advance_queue(p_resource uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  candidate record;
  moment timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || p_resource::text,0));
  moment := pg_catalog.clock_timestamp();
  update public.waiting_list_entries set status = 'expired'
  where resource_id = p_resource and status in ('waiting','offered')
    and (starts_at <= moment or (status = 'offered' and offer_expires_at <= moment));

  for candidate in
    select w.id, w.starts_at, w.ends_at, coalesce(cfg.hold_minutes,30) as minutes
    from public.waiting_list_entries w
    join public.institution_memberships m on m.id = w.requester_membership_id
    join public.institution_membership_roles roles on roles.membership_id = m.id and roles.role = 'student'
    join public.resources r on r.id = w.resource_id
    join public.institutions i on i.id = r.institution_id
    left join resourcehub_private.institution_accountability_settings cfg on cfg.institution_id = w.institution_id
    where w.resource_id = p_resource and w.status = 'waiting' and w.starts_at > moment
      and m.status = 'active' and i.is_active and r.listed and r.archived_at is null
      and r.availability <> 'unavailable'
      and w.ends_at - w.starts_at <= pg_catalog.make_interval(hours => r.max_duration_hours)
      and resourcehub_private.in_booking_hours(w.institution_id,w.starts_at,w.ends_at)
      and (r.approval_mode<>'automatic' or resourcehub_private.has_clearance(r,m.id,w.requester_user_id,w.ends_at))
      and not resourcehub_private.in_maintenance(p_resource,w.starts_at,w.ends_at)
      and not exists (
        select 1 from public.bookings b where b.resource_id = p_resource
          and b.status in ('approved','in_use')
          and b.starts_at < w.ends_at and b.ends_at > w.starts_at
      )
    order by w.created_at, w.id
  loop
    -- Recheck after each update to allow simultaneous, disjoint offers.
    if not resourcehub_private.held_slot(p_resource, candidate.starts_at, candidate.ends_at, null) then
      update public.waiting_list_entries set status = 'offered',
        offer_expires_at = least(candidate.starts_at, moment + pg_catalog.make_interval(mins => candidate.minutes))
      where id = candidate.id;
    end if;
  end loop;
end;
$$;
revoke all on function resourcehub_private.advance_queue(uuid) from public, anon, authenticated, service_role;

-- Re-queue legacy broadcast offers, retaining their original order and timestamps.
do $$
declare item record;
begin
  for item in select distinct resource_id from public.waiting_list_entries where status = 'offered' loop
    update public.waiting_list_entries set status = 'waiting' where resource_id = item.resource_id and status = 'offered';
    perform resourcehub_private.advance_queue(item.resource_id);
  end loop;
end;
$$;

create function resourcehub_private.enforce_waiting_hold()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('pending','approved') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || new.resource_id::text,0));
    if (tg_op = 'INSERT' or old.status='pending') and not resourcehub_private.in_booking_hours(new.institution_id,new.starts_at,new.ends_at) then
      raise exception 'Outside booking hours.' using errcode = '22023';
    end if;
    if resourcehub_private.held_slot(new.resource_id,new.starts_at,new.ends_at,new.requester_user_id) then
      raise exception 'This time is held for a waiting-list offer.' using errcode = '23P01';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function resourcehub_private.enforce_waiting_hold() from public, anon, authenticated, service_role;
create trigger bookings_enforce_waiting_hold before insert or update of status on public.bookings
  for each row execute function resourcehub_private.enforce_waiting_hold();

create or replace function resourcehub_private.sync_booking_waiting_list()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || new.resource_id::text,0));
  if new.status in ('pending','approved') then
    update public.waiting_list_entries set status = 'accepted'
    where resource_id = new.resource_id and requester_user_id = new.requester_user_id
      and starts_at = new.starts_at and ends_at = new.ends_at and status in ('waiting','offered');
  elsif tg_op = 'UPDATE' and new.status in ('cancelled','rejected','completed') then
    if new.status <> 'completed' then
      update public.waiting_list_entries set status = 'cancelled'
      where resource_id = new.resource_id and requester_user_id = new.requester_user_id
        and starts_at = new.starts_at and ends_at = new.ends_at and status = 'accepted';
    end if;
    perform resourcehub_private.advance_queue(new.resource_id);
  end if;
  return new;
end;
$$;

create function public.process_waiting_list_expiry()
returns integer language plpgsql security definer set search_path = '' as $$
declare item record; processed integer := 0;
begin
  for item in
    select distinct resource_id from public.waiting_list_entries
    where status = 'offered' and offer_expires_at <= pg_catalog.statement_timestamp()
    order by resource_id limit 100
  loop
    perform resourcehub_private.advance_queue(item.resource_id);
    processed := processed + 1;
  end loop;
  return processed;
end;
$$;
revoke all on function public.process_waiting_list_expiry() from public, anon, authenticated;
grant execute on function public.process_waiting_list_expiry() to service_role;

-- The existing booking functions provide authorization, active membership, rate,
-- maintenance, clearance and concurrency checks. Failed replacements roll back
-- the cancellation, its notifications and any offer changes in this transaction.
create function public.reschedule_resource_booking(
  p_booking_id uuid,p_resource_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,p_purpose text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); original public.bookings%rowtype; replacement uuid;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-retirement:' || p_resource_id::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text,0));
  select * into original from public.bookings where id = p_booking_id and requester_user_id = v_actor
    and resource_id = p_resource_id for update;
  if not found or original.status not in ('pending','approved') or original.starts_at <= pg_catalog.clock_timestamp() then
    raise exception 'This booking cannot be rescheduled.' using errcode = '42501';
  end if;
  if original.starts_at = p_starts_at and original.ends_at = p_ends_at then
    raise exception 'Choose a different time.' using errcode = '22023';
  end if;
  perform public.cancel_resource_booking(p_booking_id);
  replacement := public.request_resource_booking(original.resource_id,p_starts_at,p_ends_at,p_purpose);
  insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary,metadata)
  values(original.institution_id,v_actor,original.resource_id,replacement,'booking_rescheduled','A booking was rescheduled.',
    pg_catalog.jsonb_build_object('previous_booking_id',original.id));
  return replacement;
end;
$$;
revoke all on function public.reschedule_resource_booking(uuid,uuid,timestamptz,timestamptz,text)
  from public, anon, service_role;
grant execute on function public.reschedule_resource_booking(uuid,uuid,timestamptz,timestamptz,text) to authenticated;

drop function public.list_my_resource_waiting_list();
create function public.list_my_resource_waiting_list()
returns table (
  entry_id uuid, resource_id uuid, starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz, queue_position bigint, status text, offer_expires_at timestamptz,
  local_date date, local_start text, local_end text
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  return query
  select queued.id, queued.resource_id, queued.starts_at, queued.ends_at,
         queued.created_at, queued.position, queued.status, queued.offer_expires_at,
         (queued.starts_at at time zone queued.zone)::date,
         pg_catalog.to_char(queued.starts_at at time zone queued.zone,'HH24:MI'),
         pg_catalog.to_char(queued.ends_at at time zone queued.zone,'HH24:MI')
  from (
    select entry.*, coalesce(cfg.timezone,'UTC') as zone,
      case when entry.status = 'waiting' then pg_catalog.row_number() over (
        partition by entry.resource_id, entry.starts_at, entry.ends_at, entry.status
        order by entry.created_at, entry.id
      ) end as position
    from public.waiting_list_entries as entry
    join public.resources as resource on resource.id = entry.resource_id
    join public.institutions as institution on institution.id = entry.institution_id
    join public.institution_memberships as membership on membership.id = entry.requester_membership_id
    join public.institution_membership_roles as role on role.membership_id = membership.id
    left join resourcehub_private.institution_accountability_settings cfg on cfg.institution_id = entry.institution_id
    where entry.status in ('waiting', 'offered') and entry.starts_at > pg_catalog.statement_timestamp()
      and institution.is_active and membership.status = 'active' and role.role = 'student'
      and resource.listed and resource.availability <> 'unavailable'
  ) as queued
  where queued.requester_user_id = auth.uid()
  order by queued.starts_at, queued.created_at, queued.id;
end;
$$;

create or replace function public.cancel_resource_waiting_list(p_entry_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_entry public.waiting_list_entries%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || resource_id::text,0))
  from public.waiting_list_entries where id = p_entry_id and requester_user_id = auth.uid();
  select * into v_entry from public.waiting_list_entries
  where id = p_entry_id and requester_user_id = auth.uid() for update;
  if not found then
    raise exception 'Waiting-list entry not found.' using errcode = 'P0002';
  end if;
  if v_entry.status not in ('waiting', 'offered') then
    raise exception 'Only active waiting-list entries can be cancelled.' using errcode = '55000';
  end if;
  update public.waiting_list_entries set status = 'cancelled' where id = v_entry.id;
  perform resourcehub_private.advance_queue(v_entry.resource_id);
  insert into public.activity_events (institution_id, actor_id, resource_id, event_type, summary)
  values (v_entry.institution_id, auth.uid(), v_entry.resource_id,
          'waiting_list_cancelled', 'A user left a resource waiting list.');
end;
$$;

revoke all on function public.list_my_resource_waiting_list() from public, anon, service_role;
grant execute on function public.list_my_resource_waiting_list() to authenticated;

CREATE OR REPLACE FUNCTION public.get_resource_booking_availability(
  p_resource_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
RETURNS TABLE (
  resource_available boolean,
  has_confirmed_conflict boolean,
  has_pending_conflict boolean,
  already_on_waiting_list boolean,
  can_join_waiting_list boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_resource public.resources%rowtype;
  v_confirmed_conflict boolean := false;
  v_pending_conflict boolean := false;
  v_already_waiting boolean := false;
  v_active_student boolean := false;
BEGIN
  IF p_resource_id IS NULL
    OR p_starts_at IS NULL
    OR p_ends_at IS NULL
    OR p_ends_at <= p_starts_at
    OR p_starts_at <= pg_catalog.clock_timestamp()
  THEN
    RAISE EXCEPTION 'The requested time range is invalid.'
      USING errcode = '22023';
  END IF;

  SELECT resource.*
  INTO v_resource
  FROM public.resources AS resource
  JOIN public.institutions AS institution
    ON institution.id = resource.institution_id
  WHERE resource.id = p_resource_id
    AND resource.listed
    AND institution.is_active;

  IF NOT FOUND OR v_resource.availability = 'unavailable' THEN
    RETURN QUERY SELECT false, false, false, false, false;
    RETURN;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.'
      USING errcode = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.institution_memberships AS membership
    JOIN public.institution_membership_roles AS membership_role
      ON membership_role.membership_id = membership.id
    WHERE membership.institution_id = v_resource.institution_id
      AND membership.user_id = v_actor
      AND membership.status = 'active'
      AND membership_role.role = 'student'
  )
  INTO v_active_student;

  IF NOT v_active_student THEN
    RAISE EXCEPTION 'Active student membership required.'
      USING errcode = '42501';
  END IF;

  IF EXTRACT(epoch FROM (p_ends_at - p_starts_at)) / 3600
    > v_resource.max_duration_hours
  THEN
    RAISE EXCEPTION 'Requested duration exceeds this resource limit.'
      USING errcode = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.bookings AS booking
    WHERE booking.resource_id = v_resource.id
      AND booking.status IN ('approved', 'in_use')
      AND pg_catalog.tstzrange(booking.starts_at, booking.ends_at, '[)')
        && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)')
  )
  INTO v_confirmed_conflict;

  SELECT EXISTS (
    SELECT 1
    FROM public.bookings AS booking
    WHERE booking.resource_id = v_resource.id
      AND booking.status = 'pending'
      AND pg_catalog.tstzrange(booking.starts_at, booking.ends_at, '[)')
        && pg_catalog.tstzrange(p_starts_at, p_ends_at, '[)')
  )
  INTO v_pending_conflict;

  SELECT EXISTS (
    SELECT 1
    FROM public.waiting_list_entries AS entry
    WHERE entry.resource_id = v_resource.id
      AND entry.requester_user_id = v_actor
      AND entry.starts_at = p_starts_at
      AND entry.ends_at = p_ends_at
      AND entry.status IN ('waiting', 'offered', 'accepted')
  )
  INTO v_already_waiting;

  IF NOT resourcehub_private.in_booking_hours(v_resource.institution_id,p_starts_at,p_ends_at) THEN
    RAISE EXCEPTION 'Outside booking hours.' USING errcode = '22023';
  END IF;
  IF resourcehub_private.in_maintenance(p_resource_id,p_starts_at,p_ends_at) THEN
    RAISE EXCEPTION 'Maintenance is scheduled for this time.' USING errcode = '22023';
  END IF;
  v_confirmed_conflict := v_confirmed_conflict OR
    resourcehub_private.held_slot(p_resource_id,p_starts_at,p_ends_at,v_actor);
  RETURN QUERY
  SELECT
    true,
    v_confirmed_conflict,
    v_pending_conflict,
    v_already_waiting,
    v_confirmed_conflict AND v_active_student AND NOT v_already_waiting;
END;
$$;

-- Materialize a single institution-local calendar day. Return boundaries and
-- states only. No identities, reasons or maintenance notes are exposed.
create function public.resource_day_slots(p_resource_id uuid, p_day date default null)
returns table(zone text, day date, today date, label text, end_label text, starts_at timestamptz,
  ends_at timestamptz, state text)
language plpgsql stable security definer set search_path = '' as $$
declare
  cfg record; v_day date; v_today date; v_actor uuid := auth.uid();
begin
  select r.institution_id,coalesce(s.timezone,'UTC') as zone,
         coalesce(s.opening_hour,8) as opening,coalesce(s.closing_hour,20) as closing,
         coalesce(s.step_minutes,30) as step
  into cfg from public.resources r
  left join resourcehub_private.institution_accountability_settings s on s.institution_id = r.institution_id
  where r.id = p_resource_id and r.listed and r.archived_at is null and r.availability <> 'unavailable';
  if not found or not resourcehub_private.has_active_resource_role(cfg.institution_id,'student') then
    raise exception 'Active student membership required.' using errcode = '42501';
  end if;
  v_today := (pg_catalog.statement_timestamp() at time zone cfg.zone)::date;
  v_day := coalesce(p_day,v_today);
  if v_day < v_today or v_day > v_today + 3650 then
    raise exception 'Choose a date in the next ten years.' using errcode = '22023';
  end if;
  return query
  with slots as (
    select tick as a, tick + pg_catalog.make_interval(mins => cfg.step) as b
    from pg_catalog.generate_series(
      (v_day + pg_catalog.make_time(cfg.opening,0,0)) at time zone cfg.zone,
      ((v_day + pg_catalog.make_time(cfg.closing,0,0)) at time zone cfg.zone) - pg_catalog.make_interval(mins => cfg.step),
      pg_catalog.make_interval(mins => cfg.step)) as tick
  )
  select cfg.zone,v_day,v_today,pg_catalog.to_char(a at time zone cfg.zone,'HH24:MI'),
      pg_catalog.to_char(b at time zone cfg.zone,'HH24:MI'),a,b,
    case
      when a <= pg_catalog.statement_timestamp() then 'Past'
      when resourcehub_private.in_maintenance(p_resource_id,a,b) then 'Maintenance'
      when exists(select 1 from public.bookings bkg where bkg.resource_id = p_resource_id
          and bkg.status in ('approved','in_use') and bkg.starts_at < b and bkg.ends_at > a) then 'Reserved'
      when exists(select 1 from public.waiting_list_entries w where w.resource_id = p_resource_id
          and w.starts_at < b and w.ends_at > a and w.requester_user_id = v_actor and w.status = 'offered'
          and w.offer_expires_at > pg_catalog.statement_timestamp()) then 'Your offer'
      when resourcehub_private.held_slot(p_resource_id,a,b,null) then 'Held'
      when exists(select 1 from public.bookings bkg where bkg.resource_id = p_resource_id
          and bkg.status = 'pending' and bkg.starts_at < b and bkg.ends_at > a) then 'Pending'
      else 'Open'
    end
  from slots order by a;
end;
$$;
revoke all on function public.resource_day_slots(uuid,date) from public, anon, service_role;
grant execute on function public.resource_day_slots(uuid,date) to authenticated;

-- Reuse the single-booking authorization, idempotency, limits and rate controls
-- for each occurrence. All rows roll back if any individual week fails.
create function public.request_weekly_sessions(
  p_resource_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_purpose text, p_keys uuid[]
) returns uuid language plpgsql security definer set search_path='' as $$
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
  end loop;
  return first_booking;
end $$;
revoke all on function public.request_weekly_sessions(uuid,timestamptz,timestamptz,text,uuid[]) from public,anon,service_role;
grant execute on function public.request_weekly_sessions(uuid,timestamptz,timestamptz,text,uuid[]) to authenticated;
