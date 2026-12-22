-- A release alerts eligible students. Offers are not reservations: every
-- request still passes the normal booking limits, conflicts and owner review.
-- Use the same resource lock for joins, confirmations and releases.
create or replace function public.join_resource_waiting_list(
  p_resource_id uuid, p_starts_at timestamptz, p_ends_at timestamptz
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_slot record;
  v_entry public.waiting_list_entries%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('resource-booking:' || p_resource_id::text, 0)
  );

  -- Recheck the actual interval and caller after waiting for the lock.
  select * into strict v_slot
  from public.get_resource_booking_availability(p_resource_id, p_starts_at, p_ends_at);
  if not v_slot.resource_available then
    raise exception 'Resource is unavailable.' using errcode = 'P0002';
  end if;
  if not v_slot.has_confirmed_conflict then
    raise exception 'The requested time is not blocked by a confirmed booking.' using errcode = '22023';
  end if;
  if v_slot.already_on_waiting_list then
    raise exception 'Already joined this waiting list.' using errcode = '23505';
  end if;

  insert into public.waiting_list_entries (
    institution_id, resource_id, requester_membership_id, requester_user_id,
    starts_at, ends_at, created_at
  )
  select resource.institution_id, resource.id, membership.id, v_actor,
         p_starts_at, p_ends_at, pg_catalog.clock_timestamp()
  from public.resources as resource
  join public.institution_memberships as membership
    on membership.institution_id = resource.institution_id
   and membership.user_id = v_actor and membership.status = 'active'
  where resource.id = p_resource_id
    and resourcehub_private.has_active_resource_role(resource.institution_id, 'student')
  returning * into v_entry;
  if not found then
    raise exception 'Active student membership required.' using errcode = '42501';
  end if;

  insert into public.activity_events (institution_id, actor_id, resource_id, event_type, summary)
  values (v_entry.institution_id, v_actor, p_resource_id,
          'waiting_list_joined', 'A user joined a resource waiting list.');
  return v_entry.id;
end;
$$;

create function resourcehub_private.sync_booking_waiting_list()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('resource-booking:' || new.resource_id::text, 0)
  );

  -- Only the matching student's exact request consumes the offer. An
  -- accepted entry stops being active when that request is withdrawn.
  if new.status in ('pending', 'approved') then
    update public.waiting_list_entries as entry set status = 'accepted'
    where entry.resource_id = new.resource_id
      and entry.requester_user_id = new.requester_user_id
      and entry.starts_at = new.starts_at and entry.ends_at = new.ends_at
      and entry.status in ('waiting', 'offered');
  elsif new.status in ('cancelled', 'rejected') then
    update public.waiting_list_entries as entry set status = 'cancelled'
    where entry.resource_id = new.resource_id
      and entry.requester_user_id = new.requester_user_id
      and entry.starts_at = new.starts_at and entry.ends_at = new.ends_at
      and entry.status = 'accepted';
  end if;

  if new.status = 'approved' then
    update public.waiting_list_entries as entry set status = 'waiting'
    where entry.resource_id = new.resource_id and entry.status = 'offered'
      and entry.starts_at < new.ends_at and entry.ends_at > new.starts_at;
  elsif tg_op = 'UPDATE' and old.status in ('approved', 'in_use')
    and new.status in ('cancelled', 'completed') then
    -- The existing offer trigger sends one notification per transition.
    update public.waiting_list_entries as entry set status = 'offered'
    from public.resources as resource
    join public.institutions as institution on institution.id = resource.institution_id
    where entry.resource_id = new.resource_id and resource.id = entry.resource_id
      and entry.status = 'waiting' and entry.starts_at > pg_catalog.clock_timestamp()
      and entry.starts_at < old.ends_at and entry.ends_at > old.starts_at
      and resource.listed and resource.archived_at is null
      and resource.availability <> 'unavailable' and institution.is_active
      and entry.ends_at - entry.starts_at <= pg_catalog.make_interval(hours => resource.max_duration_hours)
      and exists (
        select 1 from public.institution_memberships as membership
        join public.institution_membership_roles as role on role.membership_id = membership.id
        where membership.id = entry.requester_membership_id
          and membership.status = 'active' and role.role = 'student'
      )
      and not exists (
        select 1 from public.bookings as other
        where other.resource_id = entry.resource_id and other.status in ('approved', 'in_use')
          and pg_catalog.tstzrange(other.starts_at, other.ends_at, '[)')
           && pg_catalog.tstzrange(entry.starts_at, entry.ends_at, '[)')
      );
  end if;
  return new;
end;
$$;

revoke all on function resourcehub_private.sync_booking_waiting_list()
  from public, anon, authenticated, service_role;
create trigger bookings_sync_waiting_list
after insert or update of status on public.bookings
for each row execute function resourcehub_private.sync_booking_waiting_list();

-- PostgreSQL requires recreating this function when adding a result column.
drop function public.list_my_resource_waiting_list();
create function public.list_my_resource_waiting_list()
returns table (
  entry_id uuid, resource_id uuid, starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz, queue_position bigint, status text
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
         queued.created_at, queued.position, queued.status
  from (
    select entry.*,
      case when entry.status = 'waiting' then pg_catalog.row_number() over (
        partition by entry.resource_id, entry.starts_at, entry.ends_at, entry.status
        order by entry.created_at, entry.id
      ) end as position
    from public.waiting_list_entries as entry
    join public.resources as resource on resource.id = entry.resource_id
    join public.institutions as institution on institution.id = entry.institution_id
    join public.institution_memberships as membership on membership.id = entry.requester_membership_id
    join public.institution_membership_roles as role on role.membership_id = membership.id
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
  select * into v_entry from public.waiting_list_entries
  where id = p_entry_id and requester_user_id = auth.uid() for update;
  if not found then
    raise exception 'Waiting-list entry not found.' using errcode = 'P0002';
  end if;
  if v_entry.status not in ('waiting', 'offered') then
    raise exception 'Only active waiting-list entries can be cancelled.' using errcode = '55000';
  end if;
  update public.waiting_list_entries set status = 'cancelled' where id = v_entry.id;
  insert into public.activity_events (institution_id, actor_id, resource_id, event_type, summary)
  values (v_entry.institution_id, auth.uid(), v_entry.resource_id,
          'waiting_list_cancelled', 'A user left a resource waiting list.');
end;
$$;

revoke all on function public.list_my_resource_waiting_list() from public, anon, service_role;
grant execute on function public.list_my_resource_waiting_list() to authenticated;
