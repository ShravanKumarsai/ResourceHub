-- One optional two-minute form hold per person. The hold does not reserve
-- custody, waive approval or change any terms checked at booking time.
create table resourcehub_private.form_holds (
  person uuid primary key references auth.users on delete cascade,
  resource_id uuid not null references public.resources on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  check(starts_at < ends_at and expires_at <= starts_at and expires_at <= issued_at + interval '2 minutes')
);
create index form_holds_cleanup on resourcehub_private.form_holds(issued_at);
create index form_holds_expiration on resourcehub_private.form_holds(resource_id,expires_at);
alter table resourcehub_private.form_holds enable row level security;
revoke all on resourcehub_private.form_holds from public,anon,authenticated,service_role;

-- Shared guard used by booking inserts, assignment, calendars, queue and planner.
-- Preserve existing waiting-list offer semantics, including exact-time claims.
create or replace function resourcehub_private.held_slot(p_resource uuid,p_start timestamptz,p_end timestamptz,p_claimant uuid)
returns boolean language sql stable security definer set search_path='' as $$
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
  ) or exists (
    select from resourcehub_private.form_holds h
    where h.resource_id=p_resource and h.expires_at>statement_timestamp() and h.person is distinct from p_claimant
      and h.starts_at<p_end and h.ends_at>p_start
  );
$$;

-- Keep issued_at after consumption or release so rapid retries cannot hoard slots.
create function resourcehub_private.consume_form_hold() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='resources' then
    update resourcehub_private.form_holds set expires_at=clock_timestamp()
      where resource_id=new.id and expires_at>clock_timestamp();
  else
    update resourcehub_private.form_holds set expires_at=clock_timestamp()
      where person=new.requester_user_id and resource_id=new.resource_id
        and starts_at<new.ends_at and ends_at>new.starts_at and expires_at>clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.consume_form_hold() from public,anon,authenticated,service_role;
create trigger consume_form_hold after insert on public.bookings
  for each row when (new.status in ('pending','approved')) execute function resourcehub_private.consume_form_hold();
create trigger release_form_hold after update of listed,under_repair,availability,archived_at on public.resources
  for each row when (not new.listed or new.under_repair or new.availability='unavailable' or new.archived_at is not null)
  execute function resourcehub_private.consume_form_hold();

-- Guest sign-up never creates a reservation or a permission. The invitation
-- secret belongs to the requester. Guests cannot list or identify other guests.
create table resourcehub_private.booking_groups (
  booking_id uuid primary key references public.bookings on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  seats int not null check (seats between 2 and 10),
  session_start timestamptz not null,
  session_end timestamptz not null
);
create table resourcehub_private.booking_guests (
  booking_id uuid references resourcehub_private.booking_groups on delete cascade,
  person uuid references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key(booking_id,person)
);
alter table resourcehub_private.booking_groups enable row level security;
alter table resourcehub_private.booking_guests enable row level security;
revoke all on resourcehub_private.booking_groups,resourcehub_private.booking_guests from public,anon,authenticated,service_role;

create function resourcehub_private.guest_eligible(r public.resources, person_id uuid, a timestamptz, z timestamptz)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select from public.institution_memberships m
    join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role in ('student','visitor')
    join public.institutions i on i.id=m.institution_id and i.is_active
    where m.user_id=person_id and m.status='active' and m.institution_id=r.institution_id
      and (resourcehub_private.access_quote(r,person_id,a,z)->>'allowed')::boolean
      and resourcehub_private.has_clearance(r,m.id,person_id,z)
  );
$$;
revoke all on function resourcehub_private.guest_eligible(public.resources,uuid,timestamptz,timestamptz) from public,anon,authenticated,service_role;

-- Changing the time requires new consent. Completed rosters are not retained.
create function resourcehub_private.end_group_session() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from resourcehub_private.booking_groups where booking_id=new.id;
  return new;
end $$;
revoke all on function resourcehub_private.end_group_session() from public,anon,authenticated,service_role;
create trigger end_group_session after update of status,starts_at,ends_at,resource_id on public.bookings
  for each row when(new.status in ('cancelled','rejected','completed') or new.starts_at<>old.starts_at
    or new.ends_at<>old.ends_at or new.resource_id<>old.resource_id)
  execute function resourcehub_private.end_group_session();

create function resourcehub_private.booking_intent(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  item public.resources;
  ticket public.bookings;
  roster resourcehub_private.booking_groups;
  seats int;
  unit uuid;
  a timestamptz;
  z timestamptz;
  facts record;
  moment timestamptz;
  mine resourcehub_private.form_holds;
  other_until timestamptz;
  can_hold boolean;
  limits resourcehub_private.institution_reservation_limits;
  sample_count int;
  typical int;
begin
  if actor is null or resourcehub_private.staff_assured(false) is not true
     or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>2000 then
    raise exception 'Booking controls unavailable.' using errcode='42501';
  end if;

  if p_action in ('group','invite','rotate','inspect','join','leave') then
    if p_action in ('group','invite','rotate') then
      select * into ticket from public.bookings where id=(p_data->>'booking')::uuid and status in ('pending','approved','in_use')
        and (requester_user_id=actor or exists(select from public.resources r where r.id=resource_id and r.owner_user_id=actor
          and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner'))) for update;
    else
      select b.* into ticket from public.bookings b join resourcehub_private.booking_groups g on g.booking_id=b.id
        where g.token=(p_data->>'token')::uuid and b.status in ('pending','approved','in_use')
          and g.session_start=b.starts_at and g.session_end=b.ends_at for update of b;
    end if;
    if ticket.id is null then raise exception 'Group unavailable.' using errcode='42501'; end if;
    select * into item from public.resources where id=ticket.resource_id;
    seats:=substring(ticket.purpose from '^\[Group request for (10|[2-9]) people\] ')::int;
    if seats is null then raise exception 'Group unavailable.' using errcode='42501'; end if;
    if p_action in ('invite','rotate') then
      if actor<>ticket.requester_user_id or ticket.starts_at<=clock_timestamp() or ticket.disrupted_at is not null
          or item.under_repair or not item.listed or item.archived_at is not null then
        raise exception 'Group unavailable.' using errcode='42501';
      end if;
      if p_action='rotate' then delete from resourcehub_private.booking_groups where booking_id=ticket.id; end if;
      insert into resourcehub_private.booking_groups(booking_id,seats,session_start,session_end)
        values(ticket.id,seats,ticket.starts_at,ticket.ends_at) on conflict do nothing;
    end if;
    select * into roster from resourcehub_private.booking_groups where booking_id=ticket.id;
    if p_action in ('group','invite','rotate') then
      return jsonb_build_object('seats',seats,'token',case when actor=ticket.requester_user_id then roster.token end,
        'attendees',coalesce((select jsonb_agg(jsonb_build_object('name',coalesce(nullif(p.display_name,''),'Unnamed participant'),
          'eligible',resourcehub_private.guest_eligible(item,g.person,ticket.starts_at,ticket.ends_at)) order by g.joined_at)
          from resourcehub_private.booking_guests g left join public.profiles p on p.id=g.person
          where g.booking_id=ticket.id),'[]'::jsonb));
    end if;
    if roster.token is distinct from (p_data->>'token')::uuid or actor=ticket.requester_user_id then
      raise exception 'Group unavailable.' using errcode='42501';
    end if;
    if p_action='leave' then
      delete from resourcehub_private.booking_guests where booking_id=ticket.id and person=actor;
      return '{"left":true}'::jsonb;
    end if;
    if ticket.starts_at<=clock_timestamp() or ticket.disrupted_at is not null or item.under_repair
      or not item.listed or item.archived_at is not null or item.availability='unavailable'
      or resourcehub_private.in_maintenance(item.id,ticket.starts_at,ticket.ends_at)
      or not resourcehub_private.guest_eligible(item,actor,ticket.starts_at,ticket.ends_at) then
      if p_action='inspect' and exists(select from resourcehub_private.booking_guests where booking_id=ticket.id and person=actor) then
        -- Preserve withdrawal of consent after eligibility changes without exposing session details.
        return '{"joined":true,"restricted":true}'::jsonb;
      end if;
      raise exception 'Group unavailable.' using errcode='42501';
    end if;
    if p_action='join' then
      if (select count(*) from resourcehub_private.booking_guests where booking_id=ticket.id)>=seats-1
        and not exists(select from resourcehub_private.booking_guests where booking_id=ticket.id and person=actor)
        then raise exception 'Group full.' using errcode='23514'; end if;
      insert into resourcehub_private.booking_guests(booking_id,person) values(ticket.id,actor) on conflict do nothing;
    end if;
    return jsonb_build_object('name',item.name,'starts',ticket.starts_at,'ends',ticket.ends_at,'status',ticket.status,
      'joined',exists(select from resourcehub_private.booking_guests where booking_id=ticket.id and person=actor));
  end if;

  unit:=(p_data->>'resource')::uuid;
  a:=(p_data->>'starts')::timestamptz;
  z:=(p_data->>'ends')::timestamptz;
  if p_action is null or p_action not in ('check','hold','release') or unit is null or a is null or z is null
      or not isfinite(a) or not isfinite(z) or a>=z or z-a>interval '24 hours' then
    raise exception 'Invalid booking selection.' using errcode='22023';
  end if;

  if p_action='release' then
    update resourcehub_private.form_holds set expires_at=least(expires_at,clock_timestamp())
      where person=actor and resource_id=unit and starts_at=a and ends_at=z
        and issued_at=(p_data->>'issued')::timestamptz;
    return '{"released":true}'::jsonb;
  end if;
  if p_action='hold' then
    perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
    perform 1 from public.resources where id=unit for share;
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||unit::text,0));
  end if;
  select * into facts from public.get_resource_booking_availability(unit,a,z);
  if not facts.resource_available then
    if p_action='hold' then raise exception 'Resource is unavailable.' using errcode='P0002'; end if;
    return to_jsonb(facts);
  end if;
  select * into item from public.resources where id=unit and archived_at is null;
  if item.id is null then raise exception 'Resource is unavailable.' using errcode='P0002'; end if;
  moment:=clock_timestamp();
  select * into mine from resourcehub_private.form_holds where person=actor;
  select min(expires_at) into other_until from resourcehub_private.form_holds
    where resource_id=unit and person<>actor and starts_at<z and ends_at>a and expires_at>moment;
  select * into limits from resourcehub_private.institution_reservation_limits where institution_id=item.institution_id;
  can_hold:=not item.under_repair and a>moment and a<=moment+interval '3650 days' and not facts.has_confirmed_conflict and not facts.has_pending_conflict
    and other_until is null and (mine.issued_at is null or mine.issued_at<=moment-interval '10 minutes')
    and not exists(select from public.waiting_list_entries where resource_id=unit and status in ('waiting','offered')
      and starts_at<z and ends_at>a)
    and resourcehub_private.guest_eligible(item,actor,a,z)
    and (select count(*) from public.bookings b where b.institution_id=item.institution_id and b.requester_user_id=actor
      and b.status in ('approved','pending','in_use') and (b.status='in_use' or b.ends_at>moment or b.disrupted_at is not null))
      <coalesce(limits.max_active_reservations_per_user,3)
    and (select count(distinct b.resource_id) from public.bookings b where b.institution_id=item.institution_id
      and b.requester_user_id=actor and b.status in ('approved','pending','in_use') and b.starts_at<z and b.ends_at>a)
      <coalesce(limits.max_concurrent_resources_per_user,2);
  if p_action='hold' then
    if can_hold then
      -- Expired rows only protect the cooldown. Bound cleanup work per successful hold.
      delete from resourcehub_private.form_holds where person in (
        select person from resourcehub_private.form_holds where issued_at<moment-interval '10 minutes'
          order by issued_at limit 32 for update skip locked
      );
      insert into resourcehub_private.form_holds values(actor,unit,a,z,moment,least(moment+interval '2 minutes',a))
        on conflict(person) do update set resource_id=excluded.resource_id, starts_at=a, ends_at=z, issued_at=moment,
          expires_at=excluded.expires_at returning * into mine;
    elsif (mine.resource_id=unit and mine.starts_at=a and mine.ends_at=z and mine.expires_at>moment) is not true then
      raise exception 'Hold unavailable.' using errcode='23P01';
    end if;
  end if;
  if facts.has_confirmed_conflict and other_until is null then
    -- Only completed offers contribute to this estimate. Avoid tiny cohorts.
    select count(*), round(percentile_cont(0.5) within group(order by seconds)/60)::int
      into sample_count,typical from (
        select extract(epoch from w.updated_at-w.created_at) seconds from public.waiting_list_entries w
        where w.resource_id=unit and w.status='accepted' and w.offer_expires_at is not null
          and w.created_at>=moment-interval '90 days' and w.updated_at>=w.created_at
        order by w.created_at desc limit 100
      ) recent;
  end if;
  return to_jsonb(facts)||jsonb_build_object(
    'now',moment,'can_hold',can_hold and p_action='check','blocked_until',other_until,
    'can_join_waiting_list',facts.can_join_waiting_list and other_until is null,
    'median_wait',case when sample_count>=10 then typical end,
    'mine',case when mine.expires_at>moment then jsonb_build_object('resource',mine.resource_id,
      'starts',mine.starts_at,'ends',mine.ends_at,'issued',mine.issued_at,'expires',mine.expires_at) end);
end $$;
create function public.booking_intent(p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path=''
begin atomic select resourcehub_private.booking_intent(p_action,p_data); end;
revoke all on function public.booking_intent(text,jsonb),resourcehub_private.booking_intent(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.booking_intent(text,jsonb),resourcehub_private.booking_intent(text,jsonb) to authenticated;

-- A temporary hold has no booking cancellation event to wake a queue. Prevent
-- legacy clients from creating orphaned waiting-list entries for such holds.
create function resourcehub_private.prevent_form_queue() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from resourcehub_private.form_holds h
    where h.resource_id=new.resource_id and h.expires_at>clock_timestamp()
      and h.starts_at<new.ends_at and h.ends_at>new.starts_at) then
    raise exception 'A temporary hold is active.' using errcode='23P01';
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.prevent_form_queue() from public,anon,authenticated,service_role;
create trigger prevent_form_queue before insert on public.waiting_list_entries
  for each row execute function resourcehub_private.prevent_form_queue();
