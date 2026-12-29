-- A null slot is the signed-in person's catalogue view. For a real slot,
-- run exactly the same selection and return only the first covering rule.
-- Host enrollment takes precedence, followed by the earliest matching grant.
create or replace function resourcehub_private.access_quote(r public.resources, person uuid, slot_start timestamptz, slot_end timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  rule resourcehub_private.equipment_access;
  a resourcehub_private.access_applications;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  first_day date := (slot_start at time zone 'Asia/Kolkata')::date;
  last_day date := greatest(today, ((slot_end-interval '1 microsecond') at time zone 'Asia/Kolkata')::date);
  windows jsonb := '[]';
  rate numeric;
  chosen uuid;
  entry jsonb;
begin
  select * into rule from resourcehub_private.equipment_access where resource_id=r.id;
  rule.mode:=coalesce(rule.mode,'internal');
  if person is not null and exists(select from public.institutions i where i.id=r.institution_id and i.is_active) then
    if rule.mode<>'restricted' and resourcehub_private.enrolled(person,r.institution_id,last_day) then
      select * into a from resourcehub_private.access_applications x where x.user_id=person
        and x.institution_id=r.institution_id and x.kind='student' and x.status='approved'
        order by x.created_at desc,x.id desc limit 1;
      if (first_day is null or a.valid_from is null or a.valid_from<=first_day)
        and (rule.mode<>'department' or lower(a.details->>'department')=lower(rule.department)) then
        chosen:=a.id;
        windows:=jsonb_build_array(jsonb_build_object('kind','student','hourly_rate',r.hourly_rate,
          'valid_from',a.valid_from,'valid_until',a.valid_until,'project',null));
      end if;
    end if;
    if (slot_start is null or windows='[]') and rule.mode in ('restricted','external','partners') and exists(
      select from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
      where m.user_id=person and m.institution_id=r.institution_id and m.status='active' and mr.role='visitor'
    ) then
      for a in select * from resourcehub_private.access_applications x
        where x.user_id=person and x.institution_id=r.institution_id and x.resource_id=r.id and x.status='approved'
          and x.valid_until>=last_day and (first_day is null or x.valid_from<=first_day)
          and (x.kind='researcher' and rule.mode<>'partners' or
            x.kind='visit' and rule.mode<>'restricted' and resourcehub_private.enrolled(person,x.home_id,last_day)
            and (rule.mode<>'partners' or resourcehub_private.partnered(x.home_id,r.institution_id)))
        order by x.valid_from,x.created_at desc,x.id desc loop
        if a.kind='visit' and slot_start is null then
          a.valid_until:=least(a.valid_until,(select x.valid_until from resourcehub_private.access_applications x
            where x.user_id=person and x.institution_id=a.home_id and x.kind='student' and x.status='approved'
            order by x.created_at desc,x.id desc limit 1));
          continue when a.valid_until<a.valid_from;
        end if;
        rate:=coalesce(case when resourcehub_private.partnered(a.home_id,r.institution_id) then rule.partner_rate end,
          rule.visitor_rate,r.hourly_rate);
        if windows='[]' then chosen:=a.id; end if;
        windows:=windows||jsonb_build_object('kind',a.kind,'hourly_rate',rate,'valid_from',a.valid_from,
          'valid_until',a.valid_until,'project',a.details->>'project');
        exit when slot_start is not null;
      end loop;
    end if;
  end if;
  entry:=windows->0;
  return jsonb_build_object('allowed',entry is not null,'kind',entry->>'kind',
    'hourly_rate',coalesce((entry->>'hourly_rate')::numeric,r.hourly_rate),'mode',rule.mode,
    'department',rule.department,'visitor_rate',rule.visitor_rate,'partner_rate',rule.partner_rate,
    'valid_from',entry->>'valid_from','valid_until',entry->>'valid_until','application_id',chosen)
    || case when slot_start is null then jsonb_build_object('windows',windows) else '{}'::jsonb end;
end $$;

-- Compare the actual terms stamped by the access trigger in the same transaction.
-- A mismatch rolls back every change, including a released original reservation.
create function resourcehub_private.booking_pilot(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  target uuid:=(p_data->>'resource')::uuid;
  original uuid:=(p_data->>'replaces')::uuid;
  starts timestamptz:=(p_data->>'starts')::timestamptz;
  ends timestamptz:=(p_data->>'ends')::timestamptz;
  purpose text:=p_data->>'purpose';
  keys uuid[]:=array(select jsonb_array_elements_text(p_data->'keys')::uuid);
  receipt uuid;
  session_id uuid;
  actual jsonb;
begin
  if actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_action is distinct from 'book' or cardinality(keys) not between 1 and 3
    or (original is not null and cardinality(keys)<>1) or array_position(keys,null) is not null
    or jsonb_array_length(p_data->'expected') is distinct from cardinality(keys)
    then raise exception 'Booking details are invalid.' using errcode='22023'; end if;
  if original is not null then
    receipt:=public.reschedule_resource_booking_once(keys[1],original,target,starts,ends,purpose);
  elsif cardinality(keys)>1 then
    receipt:=public.request_weekly_sessions(target,starts,ends,purpose,keys);
  else
    receipt:=public.request_resource_booking(target,starts,ends,purpose,keys[1]);
  end if;
  select jsonb_agg(jsonb_build_object('kind',b.access_kind,'hourly_rate',b.booked_rate,
    'project',case when b.access_kind<>'student' then a.details->>'project' end) order by s.ordinal)
    into actual from public.bookings b
    left join resourcehub_private.weekly_receipts s on s.booking_id=b.id
    left join resourcehub_private.access_applications a on a.id=b.access_application_id
    where b.requester_user_id=actor and b.resource_id=target and
      (case when cardinality(keys)>1 then s.series_id=receipt else b.id=receipt end);
  if actual is distinct from p_data->'expected' then
    raise exception 'Booking quote changed.' using errcode='P0001',detail=actual::text;
  end if;
  -- Keep project accounting and booking atomic, including every weekly session.
  if nullif(p_data->>'project_id','') is not null then
    for session_id in select b.id from public.bookings b left join resourcehub_private.weekly_receipts s on s.booking_id=b.id
      where b.requester_user_id=actor and b.resource_id=target and
        (case when cardinality(keys)>1 then s.series_id=receipt else b.id=receipt end) order by b.starts_at
    loop
      perform resourcehub_private.research_hub('link',jsonb_build_object('id',p_data->>'project_id','booking',session_id,
        'confirm',p_data->>'over_budget'));
    end loop;
  end if;
  return to_jsonb(receipt);
end $$;
create function public.booking_pilot(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
  select resourcehub_private.booking_pilot(p_action,p_data);
end;
revoke all on function public.booking_pilot(text,jsonb),resourcehub_private.booking_pilot(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.booking_pilot(text,jsonb),resourcehub_private.booking_pilot(text,jsonb) to authenticated;

-- Limit review to active reservations. In-use loans must always be returnable.
create function resourcehub_private.uncovered(b public.bookings)
returns boolean language sql stable set search_path='' as $$
  select case when b.status in ('pending','approved') and b.ends_at>now() then
    exists(select from public.resources r where r.id=b.resource_id
      and not (resourcehub_private.access_quote(r,b.requester_user_id,b.starts_at,b.ends_at)->>'allowed')::boolean)
    else false end
$$;
create function resourcehub_private.notify_access_review()
returns integer language plpgsql set search_path='' as $$
declare n integer;
begin
  insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
    select who.id,b.institution_id,'Booking access needs review',
      format('%s · %s IST. %s',r.name,to_char(b.starts_at at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),
        case when who.manager then 'Check access with the student before the session. Checkout is paused.'
        else 'Renew access, switch equipment or cancel before the session. Contact '||coalesce(nullif(r.owner_name,''),'the resource manager')||' for help.' end),
      jsonb_build_object('type','access_review','bookingId',b.id,'url',case when who.manager then '/owner/requests' else '/student/bookings' end),
      concat('access-review:',b.id,':',extract(epoch from b.starts_at),':',who.id)
    from public.bookings b join public.resources r on r.id=b.resource_id
    cross join lateral (values (b.requester_user_id,false),(r.owner_user_id,true)) who(id,manager)
    where b.status in ('pending','approved') and b.ends_at>now() and who.id is not null
      and resourcehub_private.uncovered(b)
    on conflict do nothing;
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function resourcehub_private.uncovered(public.bookings),resourcehub_private.notify_access_review()
  from public,anon,authenticated,service_role;

-- Extend the existing scoped workspace and locked move path, preserving campus
-- isolation, ordinary same-resource restrictions, and pending replacement rules.
do $$
declare row record; body text;
begin
  for row in select oid,proname,pg_get_functiondef(oid) original from pg_proc where oid in (
    'public.booking_workspace(boolean,text,text,text,jsonb)'::regprocedure,
    'public.queue_scheduled_booking_notifications()'::regprocedure,
    'public.repair_alternatives(uuid)'::regprocedure,
    'public.reschedule_resource_booking(uuid,uuid,timestamptz,timestamptz,text)'::regprocedure,
    'resourcehub_private.finish_booking_move()'::regprocedure)
  loop
    body:=row.original;
    case row.proname
    when 'booking_workspace' then
      body:=replace(body,'''accessKind'',coalesce(b.access_kind,''student'')',$fragment$'accessKind',coalesce(b.access_kind,'student'),
        'accessReview',case when resourcehub_private.uncovered(b) then jsonb_build_object(
          'owner',coalesce(nullif(r.owner_name,''),'Resource manager'),'deadline',b.starts_at,'institution',b.institution_id) end$fragment$);
    when 'queue_scheduled_booking_notifications' then
      body:=replace(body,'RETURN v_created;','RETURN v_created + resourcehub_private.notify_access_review();');
      body:=replace(body,'AND NOT resource.under_repair','AND NOT resource.under_repair AND NOT resourcehub_private.uncovered(booking)');
    when 'repair_alternatives' then
      body:=replace(body,'and b.disrupted_at is not null','and (b.disrupted_at is not null or resourcehub_private.uncovered(b))');
    when 'reschedule_resource_booking' then
      body:=replace(body,'original.disrupted_at is null and (src<>p_resource_id or original.starts_at<=clock_timestamp())',
        'original.disrupted_at is null and ((src<>p_resource_id and not resourcehub_private.uncovered(original)) or original.starts_at<=clock_timestamp())');
    when 'finish_booking_move' then
      body:=replace(body,'(disrupted_at is not null or (resource_id=new.resource_id and starts_at>clock_timestamp()))',
        '(disrupted_at is not null or ((resource_id=new.resource_id or resourcehub_private.uncovered(bookings)) and starts_at>clock_timestamp()))');
    end case;
    if row.original=body then raise exception 'Review migration for %',row.proname; end if;
    execute body;
  end loop;
end $$;
