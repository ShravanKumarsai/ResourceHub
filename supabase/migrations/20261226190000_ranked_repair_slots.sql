-- Rank one stays in the original fields for compatibility. Additional times
-- are written together with the primary time, under the same booking lock.
alter table public.bookings
  add column repair_backups jsonb not null default '[]',
  add column repair_attempts text[] not null default '{}',
  add constraint ranked_repair_choices check (
    jsonb_typeof(repair_backups)='array' and jsonb_array_length(repair_backups)<=2
    and (preferred_start is not null or repair_backups='[]')
    and cardinality(repair_attempts)<=3
  );

create function public.set_ranked_repair_preferences(
  p_booking_id uuid, p_starts timestamptz[], p_ends timestamptz[], p_automatic boolean, p_rate numeric
)
returns void language plpgsql security definer set search_path='' as $$
declare
  p_start timestamptz;
  p_end timestamptz;
  backups jsonb := '[]';
  open_count integer := 0;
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
  if p_starts is null or p_ends is null or p_automatic is null
    or cardinality(p_starts)<>cardinality(p_ends) or cardinality(p_starts)>3
    or array_ndims(p_starts)<>1 or array_ndims(p_ends)<>1
    or array_lower(p_starts,1)<>1 or array_lower(p_ends,1)<>1 then
    raise exception 'Supply up to three pairs of times.' using errcode='22023';
  end if;
  for i in 1..cardinality(p_starts) loop
    p_start:=p_starts[i];
    p_end:=p_ends[i];
    if exists(select from generate_series(1,i-1) j where p_starts[j]=p_start and p_ends[j]=p_end) then
      raise exception 'Duplicate choice %.',i using errcode='22023';
    end if;
    if not r.under_repair then raise exception 'Repair completed.' using errcode='55000'; end if;
    if p_automatic and (b.status<>'approved' or p_end-p_start>b.ends_at-b.starts_at) then
      raise exception 'Outside original approval.' using errcode='22023';
    end if;
    if p_automatic and p_rate is distinct from r.hourly_rate then
      raise exception 'Hourly rate changed.' using errcode='P0001';
    end if;
    if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
      or p_start<=clock_timestamp() or p_end<=p_start or p_start>now()+interval '3650 days'
      or p_end-p_start>make_interval(hours=>r.max_duration_hours)
      or not resourcehub_private.in_booking_hours(r.institution_id,p_start,p_end)
      or (p_start=b.starts_at and p_end=b.ends_at)
      or not exists(select from public.resource_day_slots(r.id,(p_start at time zone 'Asia/Kolkata')::date) s where s.starts_at=p_start)
      or not exists(select from public.resource_day_slots(r.id,(p_start at time zone 'Asia/Kolkata')::date) s where s.ends_at=p_end)
      then raise exception 'Invalid choice %.',i using errcode='22023'; end if;
    if not exists(select from public.bookings x where x.resource_id=r.id and x.status in ('approved','in_use')
        and x.starts_at<p_end and x.ends_at>p_start)
      and not exists(select from resourcehub_private.maintenance_windows w where w.resource_id=r.id
        and w.cancelled_at is null and w.starts_at<p_end and w.ends_at>p_start)
      and not resourcehub_private.held_slot(r.id,p_start,p_end,auth.uid())
    then
      open_count:=open_count+1;
    end if;
    if i>1 then
      backups:=backups||jsonb_build_array(jsonb_build_object('start',p_start,'end',p_end));
    end if;
  end loop;
  -- A currently occupied choice may open during repair. Require at least one possible time.
  if cardinality(p_starts)>0 and open_count=0 then
    raise exception 'All choices are occupied.' using errcode='23P01';
  end if;
  update public.bookings set preferred_start=p_starts[1],preferred_end=p_ends[1],
    repair_backups=backups,repair_attempts='{}',
    auto_move_rate=case when p_automatic and p_starts[1] is not null then r.hourly_rate end,
    repair_move_result=null
  where id=b.id;
end $$;
revoke all on function public.set_ranked_repair_preferences(uuid,timestamptz[],timestamptz[],boolean,numeric)
  from public,anon,service_role;
grant execute on function public.set_ranked_repair_preferences(uuid,timestamptz[],timestamptz[],boolean,numeric)
  to authenticated;

-- Single-slot clients replace the whole list, including when revoking consent.
create or replace function public.set_repair_preference(p_booking_id uuid, p_start timestamptz, p_end timestamptz, p_automatic boolean, p_rate numeric)
returns void language sql security definer set search_path='' as $$
  select public.set_ranked_repair_preferences(p_booking_id,
    case when p_start is null and p_end is null then '{}' else array[p_start] end,
    case when p_start is null and p_end is null then '{}' else array[p_end] end,
    p_automatic,p_rate)
$$;

-- Called synchronously by the final repair release, under the resource lock.
-- Keep the approved booking ID, approval, equipment and purpose unchanged.
-- This does not impersonate students or grant access to the booking writer.
create or replace function resourcehub_private.apply_repair_preferences(r public.resources)
returns void language plpgsql security definer set search_path='' as $$
declare
  b public.bookings;
  outcome text;
  attempts text[];
  choice record;
  choices jsonb;
  slot_label text;
  moved integer := 0;
  skipped integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||r.id::text,0));
  for b in
    select * from public.bookings
      where resource_id=r.id and institution_id=r.institution_id and status='approved'
        and auto_move_rate is not null and disrupted_at is not null
      order by coalesce(reviewed_at,created_at),created_at,id
      for update
  loop
    -- Booking requests take the user lock before the resource lock. Do not
    -- wait for that lock in the opposite order during a repair.
    attempts:='{}';
    choices:=jsonb_build_array(jsonb_build_object('start',b.preferred_start,'end',b.preferred_end))||b.repair_backups;
    outcome:=case
      when not pg_try_advisory_xact_lock(hashtextextended(b.requester_user_id::text,0)) then 'busy'
      when exists(select from public.bookings where replaces_booking_id=b.id and status='pending') then 'replacement'
      when r.hourly_rate>b.auto_move_rate then 'price'
    end;
    if outcome is null then
      -- Complete one student's list before advancing to the next confirmation.
      for choice in
        select (item->>'start')::timestamptz as a,(item->>'end')::timestamptz as z
        from jsonb_array_elements(choices) with ordinality as t(item,position) order by position
      loop
        outcome:=case
          when choice.a<=clock_timestamp() then 'expired'
          when not r.listed or r.archived_at is not null or r.availability='unavailable'
            or choice.z-choice.a>b.ends_at-b.starts_at
            or choice.z-choice.a>make_interval(hours=>r.max_duration_hours)
            or not resourcehub_private.in_booking_hours(r.institution_id,choice.a,choice.z)
            or resourcehub_private.in_maintenance(r.id,choice.a,choice.z) then 'unavailable'
          when not exists(
            select from public.institution_memberships m
            join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='student'
            join public.institutions i on i.id=m.institution_id and i.is_active
            where m.id=b.requester_membership_id and m.status='active'
              and m.institution_id=b.institution_id and m.user_id=b.requester_user_id
          ) or not resourcehub_private.has_clearance(r,b.requester_membership_id,b.requester_user_id,choice.z)
            then 'eligibility'
          -- Avoid scheduling the student into a second session, even where
          -- institution limits allow them to request concurrent resources.
          when resourcehub_private.held_slot(r.id,choice.a,choice.z,b.requester_user_id)
            or exists(select from public.bookings x where x.id<>b.id
              and x.starts_at<choice.z and x.ends_at>choice.a
              and ((x.resource_id=r.id and x.status in ('approved','in_use'))
                or (x.requester_user_id=b.requester_user_id and x.status in ('pending','approved','in_use'))))
            then 'conflict'
          else 'moved' end;
        if outcome='moved' then
          begin
            -- The normal training and maintenance trigger and exclusion
            -- constraint are the final authority. Never release the old slot first.
            update public.bookings set starts_at=choice.a,ends_at=choice.z,
              preferred_start=null,preferred_end=null,repair_backups='[]',disrupted_at=null,
              auto_move_rate=null,repair_move_result='moved',repair_attempts=array_append(attempts,'moved')
              where id=b.id and status='approved';
            delete from resourcehub_private.notification_scheduled_events
              where booking_id=b.id and event_type='booking_start_reminder';
            update public.waiting_list_entries set status='accepted'
              where resource_id=r.id and requester_user_id=b.requester_user_id
                and starts_at=choice.a and ends_at=choice.z and status in ('waiting','offered');
          exception
            when exclusion_violation then outcome:='conflict';
            when check_violation then outcome:='unavailable';
            when insufficient_privilege then outcome:='eligibility';
          end;
        end if;
        attempts:=array_append(attempts,outcome);
        exit when outcome='moved';
      end loop;
    end if;
    if outcome<>'moved' then
      -- Keep the preference for manual review, but never silently retry
      -- the same consent at the end of a different repair.
      update public.bookings set auto_move_rate=null,repair_move_result=outcome,repair_attempts=attempts where id=b.id;
      skipped:=skipped+1;
    else
      slot_label:=to_char(choice.a at time zone 'Asia/Kolkata','DD Mon YYYY, HH24')
        ||'–'||to_char(choice.z at time zone 'Asia/Kolkata','HH24')||' IST';
      moved:=moved+1;
    end if;

    insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary,metadata)
    values(r.institution_id,auth.uid(),r.id,b.id,'repair_rebooking',
      case when outcome='moved' then 'Preferred session confirmed after repair.' else 'Booking unchanged after repair.' end,
      jsonb_build_object('outcome',outcome,'previousStart',b.starts_at,'previousEnd',b.ends_at,
        'preferredStart',b.preferred_start,'preferredEnd',b.preferred_end,
        'choices',choices,'attempts',attempts));
    insert into public.notifications(recipient_id,institution_id,title,body,details)
    values(b.requester_user_id,r.institution_id,
      case when outcome='moved' then 'Preferred time confirmed' else 'Booking unchanged after repair' end,
      case when outcome='moved' then format('%s is confirmed for %s (choice %s). Your old time was released. Update your calendar.',r.name,slot_label,cardinality(attempts))
        else format('Your booking for %s is unchanged. %s Check My bookings for options.',r.name,
          case when cardinality(attempts)>1 then 'None of your preferred times worked.' else
          case outcome when 'expired' then 'That time has passed.'
            when 'conflict' then 'There is a scheduling conflict.'
            when 'replacement' then 'Your replacement request is still pending.'
            when 'eligibility' then 'Check membership and training clearance.'
            when 'price' then 'The hourly rate increased.'
            when 'busy' then 'Another booking change was in progress.'
            else 'The requested time is unavailable.' end end) end,
      jsonb_build_object('type','repair_update','bookingId',b.id,'outcome',outcome,'attempts',attempts,'url','/student/bookings'));
  end loop;
  if moved+skipped>0 then
    insert into public.notifications(recipient_id,institution_id,title,body,details)
    values(r.owner_user_id,r.institution_id,'Priority rescheduling complete',
      format('%s · %s moved to preferred times, %s unchanged. Students have been notified.',r.name,moved,skipped),
      jsonb_build_object('type','booking_moved','url','/owner/requests'));
  end if;
end $$;
revoke all on function resourcehub_private.apply_repair_preferences(public.resources)
  from public,anon,authenticated,service_role;

create or replace function resourcehub_private.track_booking_disruption()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.under_repair then
    update public.bookings set disrupted_at=clock_timestamp(),auto_move_rate=null,repair_move_result=null,repair_attempts='{}'
      where resource_id=new.id and status in ('approved','pending') and ends_at>clock_timestamp();
  else
    -- The ordinary queue is advanced by manage_return_repair only AFTER
    -- this AFTER UPDATE trigger returns, while still holding the same lock.
    perform resourcehub_private.apply_repair_preferences(new);
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select distinct b.requester_user_id,new.institution_id,'Rescheduling available',
        format('%s is repaired. Choose a new session under My bookings.',new.name),
        jsonb_build_object('type','repair_update','url','/student/bookings')
      from public.bookings b where b.resource_id=new.id and b.status in ('approved','pending')
        and b.ends_at<=clock_timestamp() and b.ends_at>b.disrupted_at and b.repair_move_result is null;
  end if;
  return new;
end $$;
