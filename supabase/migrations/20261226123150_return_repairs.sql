-- Unscheduled damage holds are independent of listing settings, incidents and
-- timed service windows. One immutable repair cycle per confirmed return.
alter table public.resources add column under_repair boolean not null default false;
grant select (under_repair) on public.resources to anon, authenticated;

alter table public.handover_records
  add column repair_started_at timestamptz,
  add column repair_started_by uuid references public.profiles(id),
  add column repair_finished_at timestamptz,
  add column repair_finished_by uuid references public.profiles(id),
  add column repair_summary text,
  add constraint repair_lifecycle check (
    (repair_started_at is null) = (repair_started_by is null)
    and (repair_started_at is null or (return_confirmed_at is not null and repair_started_at >= return_confirmed_at))
    and (num_nonnulls(repair_finished_at,repair_finished_by,repair_summary) = 0 or (
      num_nonnulls(repair_finished_at,repair_finished_by,repair_summary) = 3 and repair_started_at is not null
      and repair_finished_at >= repair_started_at and length(repair_summary) between 10 and 1000))
  );
create index open_return_repairs on public.handover_records(resource_id,checked_out_at desc)
  where repair_started_at is not null and repair_finished_at is null;
create index repair_started_by_idx on public.handover_records(repair_started_by);
create index repair_finished_by_idx on public.handover_records(repair_finished_by);

-- The existing booking trigger, day slots, availability checks and offer
-- queue all call this predicate. No expiry, even for dates years ahead.
CREATE OR REPLACE FUNCTION resourcehub_private.in_maintenance(p_resource_id uuid, p_start timestamp with time zone, p_end timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select from public.resources where id=p_resource_id and under_repair)
    or exists(select 1 from public.incidents where resource_id=p_resource_id
    and status='investigating' and severity='critical')
    or exists(select 1 from resourcehub_private.maintenance_windows m where m.resource_id=p_resource_id
    and m.cancelled_at is null and m.starts_at < p_end and m.ends_at > p_start)
$function$;

-- Lock in booking order (resource row, scheduling lock, handover).
-- "confirm" commits the inspection and the hold in a single transaction.
-- "start" covers previously confirmed reports, including disputed damage.
create function public.manage_return_repair(p_booking_id uuid, p_action text, p_notes text, p_safety_checked boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  r public.resources;
  h public.handover_records;
  paused boolean;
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
    perform public.review_resource_handover(p_booking_id,'return','damaged',p_notes);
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

  -- A second delayed inspection can flag a different fault on the same asset.
  select exists(select from public.handover_records where resource_id=r.id
    and repair_started_at is not null and repair_finished_at is null) into paused;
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
        case when paused then 'Resource under maintenance' else 'Repair completed' end,
        case when paused then format('%s is under maintenance. Bookings and checkout are paused. Check My bookings before travelling.',r.name)
          else format('Repairs to %s are complete. Check My bookings for your current session or waiting-list status.',r.name) end,
        jsonb_build_object('type','repair_update','url','/student/bookings'),
        'repair:' || h.id || ':' || paused || ':' || affected.person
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
revoke all on function public.manage_return_repair(uuid,text,text,boolean) from public,anon,service_role;
grant execute on function public.manage_return_repair(uuid,text,text,boolean) to authenticated;

-- Search, facet counts and pagination must agree with the booking controls.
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
begin
  if jsonb_typeof(filters) is distinct from 'object' or octet_length(filters::text) > 32768 then
    raise exception 'Invalid catalogue request' using errcode = '22023';
  end if;
  words := lower(btrim(left(filters->>'q',160)));
  words := coalesce(regexp_replace(normalize(words, NFKD), U&'[\0300-\036F]', '', 'g'), '');
  terms := case when words <> '' then plainto_tsquery('english', words) end;
  requested := case when filters->>'page' ~ '^[1-9][0-9]{0,7}$' then (filters->>'page')::int else 1 end;

  with inventory as (
    select r.id, r.name, case when r.under_repair then 'unavailable' else r.availability end as availability, r.created_at, r.hourly_rate, i.name as campus,
      btrim(regexp_replace(r.category, '\s+', ' ', 'g')) as category,
      lower(regexp_replace(normalize(r.name, NFKD), U&'[\0300-\036F]', '', 'g')) as title,
      lower(regexp_replace(normalize(concat_ws(' ', r.name, r.category, i.name, r.location, r.description,
        array_to_string(r.highlights,' '), r.specifications::text, array_to_string(r.use_cases,' ')), NFKD),
        U&'[\0300-\036F]', '', 'g')) as body
    from public.resources r join public.institutions i on i.id = r.institution_id
    where r.listed and r.archived_at is null and i.is_active
      and case filters->>'cost' when 'free' then r.hourly_rate = 0 when 'paid' then r.hourly_rate > 0 else true end
  ), matches as materialized (
    select id, name, category, campus, availability, created_at, hourly_rate,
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
  ), chosen as (
    select * from matches where cat_ok and campus_ok and status_ok
  ), summary as (
    select count(*) as total, least(requested,greatest(1,(count(*)+11)/12)) as page from chosen
  ), ranked as (
    select id, row_number() over (order by
      case when filters->>'sort' = 'price' then hourly_rate end,
      case when filters->>'sort' = 'name' then lower(name) end,
      case when filters->>'sort' = 'availability' then availability end,
      case when coalesce(filters->>'sort','relevance') = 'relevance' then score end desc,
      created_at desc, id) as pos
    from chosen order by pos
    limit 12 offset (select (page - 1) * 12 from summary)
  ), entries as (
    select ranked.pos, r.id, r.institution_id, r.name, r.category, r.location,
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
    'categories', coalesce((select jsonb_agg(jsonb_build_array(category,n) order by category)
       from (select category,count(*) filter(where campus_ok and status_ok) n from matches group by category) c),'[]'),
    'institutions', coalesce((select jsonb_agg(jsonb_build_array(campus,n) order by campus)
       from (select campus,count(*) filter(where cat_ok and status_ok) n from matches group by campus) i),'[]'),
    'availability', coalesce((select jsonb_agg(jsonb_build_array(availability,n))
       from (select availability,count(*) filter(where cat_ok and campus_ok) n from matches group by availability) a),'[]')
  ) into result from summary;
  return result;
end;
$function$;

-- Do not prompt a student to travel to a session they cannot collect.
-- Keep due and overdue reminders for loans already out.
CREATE OR REPLACE FUNCTION public.queue_scheduled_booking_notifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_created integer;
BEGIN
  WITH due AS (
    SELECT
      booking.id AS booking_id,
      'booking_start_reminder'::text AS event_type,
      booking.requester_user_id AS recipient_id,
      booking.institution_id,
      'Booking starts soon'::text AS title,
      'Your approved resource booking starts within 24 hours.'::text AS body
    FROM public.bookings AS booking
    JOIN public.institutions AS institution
      ON institution.id = booking.institution_id
      AND institution.is_active
    JOIN public.resources AS resource
      ON resource.id = booking.resource_id
      AND resource.archived_at IS NULL
    WHERE booking.status = 'approved'
      AND NOT resource.under_repair
      AND booking.starts_at > pg_catalog.clock_timestamp()
      AND booking.starts_at <= pg_catalog.clock_timestamp() + interval '24 hours'

    UNION ALL

    SELECT
      booking.id,
      'booking_return_reminder'::text,
      booking.requester_user_id,
      booking.institution_id,
      'Booking ends soon'::text,
      'Your in-use resource booking is due to end within one hour.'::text
    FROM public.bookings AS booking
    JOIN public.institutions AS institution
      ON institution.id = booking.institution_id
      AND institution.is_active
    JOIN public.resources AS resource
      ON resource.id = booking.resource_id
      AND resource.archived_at IS NULL
    WHERE booking.status = 'in_use'
      AND booking.ends_at > pg_catalog.clock_timestamp()
      AND booking.ends_at <= pg_catalog.clock_timestamp() + interval '1 hour'

    UNION ALL

    SELECT
      booking.id,
      'booking_overdue'::text,
      booking.requester_user_id,
      booking.institution_id,
      'Resource return overdue'::text,
      'Your in-use resource booking has passed its scheduled end time.'::text
    FROM public.bookings AS booking
    JOIN public.institutions AS institution
      ON institution.id = booking.institution_id
      AND institution.is_active
    JOIN public.resources AS resource
      ON resource.id = booking.resource_id
      AND resource.archived_at IS NULL
    WHERE booking.status = 'in_use'
      AND booking.ends_at <= pg_catalog.clock_timestamp()
  ),
  queued AS (
    INSERT INTO resourcehub_private.notification_scheduled_events (
      booking_id, event_type, recipient_id, institution_id
    )
    SELECT DISTINCT
      due.booking_id,
      due.event_type,
      due.recipient_id,
      due.institution_id
    FROM due
    ON CONFLICT (booking_id, event_type, recipient_id) DO NOTHING
    RETURNING booking_id, event_type, recipient_id, institution_id
  )
  INSERT INTO public.notifications (
    recipient_id, institution_id, title, body
  )
  SELECT
    queued.recipient_id,
    queued.institution_id,
    due.title,
    due.body
  FROM queued
  JOIN due
    ON due.booking_id = queued.booking_id
    AND due.event_type = queued.event_type
    AND due.recipient_id = queued.recipient_id
    AND due.institution_id = queued.institution_id;

  GET DIAGNOSTICS v_created = ROW_COUNT;
  RETURN v_created;
END;
$function$;
