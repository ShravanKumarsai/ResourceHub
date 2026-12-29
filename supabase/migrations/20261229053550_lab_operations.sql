-- A pool is a set of physical listings. Each unit keeps its own safety,
-- approval, return, queue and repair history. Never reserve a mutable counter.
create table resourcehub_private.lab_units (
  resource_id uuid primary key references public.resources on delete cascade,
  pool text check (length(pool) between 2 and 60),
  turnaround integer not null default 0 check(turnaround between 0 and 180),
  grace integer not null default 15 check(grace between 5 and 120),
  due date
);
create index lab_pool_lookup on resourcehub_private.lab_units(pool) where pool is not null;
create table resourcehub_private.lab_inspections (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources on delete cascade,
  submitter uuid not null,
  evidence text not null check(length(evidence) between 10 and 500),
  next_due date not null,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  reviewer uuid check(reviewer<>submitter),
  reviewed_at timestamptz
);
create unique index lab_pending on resourcehub_private.lab_inspections(resource_id) where status='pending';
create index lab_history on resourcehub_private.lab_inspections(resource_id,created_at desc);
create table resourcehub_private.lab_absences (
  booking_id uuid primary key references public.bookings on delete cascade,
  actor uuid not null,
  created_at timestamptz not null default now(),
  appeal uuid references public.incidents on delete set null
);
create index lab_appeal on resourcehub_private.lab_absences(appeal);
alter table resourcehub_private.lab_units enable row level security;
alter table resourcehub_private.lab_inspections enable row level security;
alter table resourcehub_private.lab_absences enable row level security;
revoke all on resourcehub_private.lab_units,resourcehub_private.lab_inspections,resourcehub_private.lab_absences
 from public,anon,authenticated,service_role;

-- Existing booking, calendar, queue, repair and handover paths share this check.
-- Enforce setup on both sides of a slot, excluding an exact self-match.
create or replace function resourcehub_private.in_maintenance(p_resource_id uuid,p_start timestamptz,p_end timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.resources where id=p_resource_id and under_repair)
    or exists(select from public.incidents where resource_id=p_resource_id
      and status='investigating' and severity='critical')
    or exists(select from resourcehub_private.maintenance_windows m where m.resource_id=p_resource_id
      and m.cancelled_at is null and m.starts_at<p_end and m.ends_at>p_start)
    or exists(select from resourcehub_private.lab_units u where u.resource_id=p_resource_id and
      (p_end>((u.due+1)::timestamp at time zone 'Asia/Kolkata') or
       (u.turnaround>0 and exists(select from public.bookings b where b.resource_id=u.resource_id
          and b.status in ('approved','in_use') and
            ((b.ends_at<=p_start and b.ends_at>p_start-make_interval(mins=>u.turnaround))
            or (b.starts_at>=p_end and b.starts_at<p_end+make_interval(mins=>u.turnaround)))))))
$$;

-- Supervised handover does not by itself require training certification.
create function resourcehub_private.lab_supervision(r public.resources)
returns boolean language sql stable set search_path='' as $$
  select resourcehub_private.asset_review_required(r)
    or exists(select from resourcehub_private.lab_units where resource_id=r.id and pool is not null)
$$;
revoke all on function resourcehub_private.lab_supervision(public.resources) from public,anon,authenticated,service_role;

-- A QR code identifies a listing only. Never put a pass or borrower in it.
do $migration$
declare src text:=pg_get_functiondef('public.collection_desk(text,uuid,text)'::regprocedure);
begin
  if strpos(src,'''resource'',r1.name')=0 then raise exception 'Unexpected collection queue definition.'; end if;
  src:=replace(src,'''resource'',r1.name','''resourceId'',r1.id,''resource'',r1.name');
  execute replace(src,'resourcehub_private.asset_review_required(r)','resourcehub_private.lab_supervision(r)');
  src:=pg_get_functiondef('resourcehub_private.require_collection_release()'::regprocedure);
  execute replace(src,'resourcehub_private.asset_review_required(r)','resourcehub_private.lab_supervision(r)');
end $migration$;

create function resourcehub_private.lab_operations(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  r public.resources;
  b public.bookings;
  unit resourcehub_private.lab_units;
  inspection resourcehub_private.lab_inspections;
  absent resourcehub_private.lab_absences;
  tag text;
  pool_name text;
  limit_day date;
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  start_day date;
  t0 timestamptz;
  t1 timestamptz;
  step interval;
  available jsonb;
  item jsonb;
  ticket uuid;
  result jsonb:='[]';
  gap integer;
  wait_minutes integer;
  evidence text;
begin
  if actor_id is null then raise exception 'Sign in required.' using errcode='42501'; end if;

  if p_action='absences' then
    return coalesce((select jsonb_agg(jsonb_build_object('booking',bk.id,'name',res.name,'start',bk.starts_at,
      'until',a.created_at+interval '7 days','appeal',a.appeal) order by a.created_at desc)
      from resourcehub_private.lab_absences a join public.bookings bk on bk.id=a.booking_id
      join public.resources res on res.id=bk.resource_id where bk.requester_user_id=actor_id
      and a.created_at>now()-interval '7 days' and resourcehub_private.has_active_resource_role(bk.institution_id,'student')),'[]');
  elsif p_action='appeal' then
    select * into b from public.bookings where id=(p_data->>'booking')::uuid and requester_user_id=actor_id
      and resourcehub_private.has_active_resource_role(institution_id,'student');
    select * into absent from resourcehub_private.lab_absences where booking_id=b.id and appeal is null
      and created_at>now()-interval '7 days' for update;
    if not found then raise exception 'Appeal unavailable.' using errcode='42501'; end if;
    evidence:=btrim(regexp_replace(p_data->>'evidence','[[:space:]]+',' ','g'));
    if evidence is null or length(evidence) not between 10 and 500 then raise exception 'Describe the appeal.'; end if;
    insert into public.incidents(institution_id,resource_id,booking_id,reporter_membership_id,reporter_user_id,severity,title,description)
      values(b.institution_id,b.resource_id,b.id,b.requester_membership_id,actor_id,'low','No-show appeal',evidence)
      returning id into ticket;
    update resourcehub_private.lab_absences set appeal=ticket where booking_id=b.id;
    insert into public.incident_events(incident_id,institution_id,actor_id,to_status,note)
      values(ticket,b.institution_id,actor_id,'open','Student requested review of a missed collection.');
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select m.user_id,b.institution_id,'No-show appeal','Review a missed collection in Incidents.',
        jsonb_build_object('url','/institution/incidents')
        from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
        where m.institution_id=b.institution_id and m.status='active' and mr.role='institution_admin';
    return to_jsonb(ticket);
  elsif p_action='inspections' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',res.name,'campus',c.name,
      'tag',a.asset_tag,'evidence',i.evidence,'next',i.next_due,'date',i.created_at,'own',i.submitter=actor_id)
      order by i.created_at) from resourcehub_private.lab_inspections i join public.resources res on res.id=i.resource_id
      join public.institutions c on c.id=res.institution_id left join resourcehub_private.asset_rules a on a.resource_id=res.id
      where i.status='pending' and res.institution_id=(p_data->>'campus')::uuid and resourcehub_private.is_institution_admin(res.institution_id)),'[]');
  elsif p_action in ('approve','reject') then
    select * into inspection from resourcehub_private.lab_inspections where id=(p_data->>'id')::uuid
      and status='pending' and submitter<>actor_id for update;
    select * into r from public.resources where id=inspection.resource_id
      and resourcehub_private.is_institution_admin(institution_id) and resourcehub_private.staff_assured(true);
    if not found then raise exception 'Independent administrator verification required.' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||r.id::text,0));
    if p_action='approve' then
      update resourcehub_private.lab_units set due=inspection.next_due where resource_id=r.id
        and inspection.next_due>today and (due is null or inspection.next_due>due);
      if not found then raise exception 'Request an updated inspection date.'; end if;
      perform resourcehub_private.advance_queue(r.id);
    end if;
    update resourcehub_private.lab_inspections set reviewer=actor_id,reviewed_at=now(),
      status=case when p_action='approve' then 'approved' else 'rejected' end where id=inspection.id;
    insert into public.notifications(recipient_id,institution_id,title,body)
      values(inspection.submitter,r.institution_id,'Inspection reviewed',
        r.name||case when p_action='approve' then ' · Cleared through '||inspection.next_due else ' · Please resubmit service evidence.' end);
    return 'true';
  end if;

  select * into r from public.resources where id=(p_data->>'resource')::uuid and archived_at is null;
  if not found then raise exception 'Resource unavailable.' using errcode='42501'; end if;
  select * into unit from resourcehub_private.lab_units where resource_id=r.id;

  if p_action in ('month','options','quote','reserve') then
    if not r.listed or not resourcehub_private.has_active_resource_role(r.institution_id,'student') then
      raise exception 'Schedule unavailable.' using errcode='42501';
    end if;
    if p_action='options' then
      return jsonb_build_object('pool',unit.pool,'turnaround',coalesce(unit.turnaround,0),'grace',coalesce(unit.grace,15),'due',unit.due);
    elsif p_action='month' then
      start_day:=date_trunc('month',(p_data->>'month')::date)::date;
      if start_day is null or start_day>today+3650 or start_day+interval '1 month'<=today then raise exception 'Invalid month.'; end if;
      limit_day:=least((start_day+interval '1 month')::date-1,today+3650);
      start_day:=greatest(start_day,today);
      return (select jsonb_agg(jsonb_build_object('day',d.day,
        'open',jsonb_array_length(jsonb_path_query_array(d.periods,'$[*] ? (@.state == "Open")')),
        'taken',jsonb_array_length(jsonb_path_query_array(d.periods,'$[*] ? (@.state == "Confirmed")'))) order by d.day)
        from generate_series(0,(limit_day-start_day)/7) w
        cross join lateral resourcehub_private.resource_week_schedule(r.id,start_day+w*7) d where d.day<=limit_day);
    end if;
    t0:=(p_data->>'start')::timestamptz;
    t1:=(p_data->>'end')::timestamptz;
    if unit.pool is null or t0 is null or t1 is null or t0<=now() or t1<=t0
      or not resourcehub_private.in_booking_hours(r.institution_id,t0,t1) then raise exception 'Check the time and campus hours.'; end if;
    if p_action='reserve' then
      if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items') not between 1 and 10
        or (select count(distinct v->>'id') from jsonb_array_elements(p_data->'items') v)<>jsonb_array_length(p_data->'items')
        then raise exception 'Choose distinct units.'; end if;
      perform pg_advisory_xact_lock(hashtextextended(actor_id::text,0));
      -- Match create_resource_booking lock order. Two requests for the last unit serialize.
      for item in select v from jsonb_array_elements(p_data->'items') v order by v->>'id' loop
        perform 1 from public.resources s join resourcehub_private.lab_units u on u.resource_id=s.id
          where s.id=(item->>'id')::uuid and s.owner_user_id=r.owner_user_id and s.institution_id=r.institution_id
            and s.category=r.category and u.pool=unit.pool for share of s,u;
        if not found then raise exception 'Pool changed. Review availability again.'; end if;
        perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||(item->>'id')::uuid::text,0));
      end loop;
    end if;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.rate,x.name,x.id),'[]') into available from (
      select s.id,s.name,s.location,s.approval_mode as mode,
        (resourcehub_private.access_quote(s,actor_id,t0,t1)->>'hourly_rate')::numeric as rate
      from public.resources s join resourcehub_private.lab_units u on u.resource_id=s.id and u.pool=unit.pool
      join resourcehub_private.asset_rules a on a.resource_id=s.id and nullif(btrim(a.asset_tag),'') is not null
      join public.institution_memberships m on m.institution_id=s.institution_id and m.status='active' and m.user_id=actor_id
      where s.institution_id=r.institution_id and s.category=r.category and s.owner_user_id=r.owner_user_id
        and s.listed and s.archived_at is null and s.availability<>'unavailable'
        and t1-t0<=make_interval(hours=>s.max_duration_hours)
        and (resourcehub_private.access_quote(s,actor_id,t0,t1)->>'allowed')::boolean
        and resourcehub_private.has_clearance(s,m.id,actor_id,t1)
        and not resourcehub_private.in_maintenance(s.id,t0,t1)
        and not resourcehub_private.held_slot(s.id,t0,t1,actor_id)
        and not exists(select from public.bookings bk where bk.resource_id=s.id and bk.status in ('approved','pending','in_use')
          and bk.starts_at<t1 and bk.ends_at>t0)
      order by rate,s.name,s.id limit 10
    ) x;
    if p_action='quote' then return available; end if;
    for item in select v from jsonb_array_elements(p_data->'items') v order by v->>'id' loop
      if not exists(select from jsonb_array_elements(available) v where v=item-'key') then
        raise exception 'Pool changed. Review availability again.';
      end if;
      ticket:=resourcehub_private.create_resource_booking((item->>'id')::uuid,t0,t1,p_data->>'purpose',(item->>'key')::uuid);
      result:=result||jsonb_build_array(ticket);
    end loop;
    return result;
  end if;

  if r.owner_user_id<>actor_id or not resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner') then
    raise exception 'Manager access required.' using errcode='42501';
  end if;
  select asset_tag into tag from resourcehub_private.asset_rules where resource_id=r.id;
  if p_action='dashboard' then
    return jsonb_build_object('tag',tag,'pool',unit.pool,'grace',coalesce(unit.grace,15),'due',unit.due,
      'turnaround',coalesce(unit.turnaround,0),'supervised',resourcehub_private.lab_supervision(r),
      'checks',coalesce((select jsonb_agg(to_jsonb(x)) from (
        select i.evidence,i.next_due,i.status,i.created_at from resourcehub_private.lab_inspections i
          where i.resource_id=r.id order by i.created_at desc limit 10) x),'[]'),
      'late',coalesce((select jsonb_agg(jsonb_build_object('id',bk.id,'start',bk.starts_at,'end',bk.ends_at,'name',p.display_name))
        from public.bookings bk join public.profiles p on p.id=bk.requester_user_id
        where bk.resource_id=r.id and bk.requester_user_id<>actor_id and bk.status='approved' and bk.disrupted_at is null
          and bk.starts_at+make_interval(mins=>coalesce(unit.grace,15))<=now() and now()<bk.ends_at
          and not resourcehub_private.in_maintenance(r.id,bk.starts_at,bk.ends_at)
          and not exists(select from resourcehub_private.collection_pass c where c.booking_id=bk.id
            and (c.expires_at>now() or c.released_by is not null))),'[]'),
      'offers',coalesce((select jsonb_agg(to_jsonb(x)) from (
        select w.starts_at,n.created_at as posted,(n.details->>'expires')::timestamptz as deadline,n.read_at,
          (select min(j.delivered_at) from public.notification_delivery_jobs j where j.notification_id=n.id) as sent
        from public.waiting_list_entries w join public.notifications n on n.details->>'entryId'=w.id::text
          and n.recipient_id=w.requester_user_id and n.details->>'type'='slot_offer'
        where w.resource_id=r.id and n.institution_id=r.institution_id order by n.created_at desc limit 12) x),'[]'));
  end if;

  perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||r.id::text,0));
  select * into unit from resourcehub_private.lab_units where resource_id=r.id for update;
  if p_action='settings' then
    pool_name:=nullif(btrim(p_data->>'pool'),'');
    gap:=(p_data->>'turnaround')::integer;
    wait_minutes:=(p_data->>'grace')::integer;
    limit_day:=coalesce(nullif(p_data->>'due','')::date,unit.due);
    if pool_name is not null and nullif(btrim(tag),'') is null then raise exception 'Add an asset tag before pooling.'; end if;
    if (unit.due is not null and limit_day is distinct from unit.due)
      or (unit.due is null and limit_day<today) then raise exception 'Submit inspection evidence to renew.'; end if;
    if exists(select from public.bookings bk where bk.resource_id=r.id and bk.status in ('approved','pending','in_use')
      and bk.ends_at>now() and (bk.ends_at>((limit_day+1)::timestamp at time zone 'Asia/Kolkata')
        or wait_minutes<coalesce(unit.grace,15)
        or unit.pool is not null and unit.pool is distinct from pool_name
        or exists(select from public.bookings other where other.resource_id=r.id and other.status in ('approved','in_use')
          and other.ends_at<=bk.starts_at and other.ends_at>bk.starts_at-make_interval(mins=>gap))))
      then raise exception 'Settings conflict with current bookings.'; end if;
    insert into resourcehub_private.lab_units(resource_id,pool,turnaround,grace,due)
      values(r.id,pool_name,gap,wait_minutes,limit_day)
      on conflict(resource_id) do update set pool=excluded.pool,turnaround=excluded.turnaround,grace=excluded.grace,due=excluded.due;
    perform resourcehub_private.advance_queue(r.id);
  elsif p_action='inspect' then
    limit_day:=(p_data->>'next')::date;
    evidence:=btrim(regexp_replace(p_data->>'evidence','[[:space:]]+',' ','g'));
    if unit.due is null or limit_day is null or limit_day<=greatest(today,unit.due) or evidence is null or length(evidence) not between 10 and 500
      then raise exception 'Include service evidence and a later due date.'; end if;
    insert into resourcehub_private.lab_inspections(resource_id,submitter,evidence,next_due)
      values(r.id,actor_id,evidence,limit_day);
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select m.user_id,r.institution_id,'Inspection review',r.name||' · Review service evidence before renewing clearance.',
        jsonb_build_object('url','/institution/lab')
        from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
        where m.institution_id=r.institution_id and m.status='active' and mr.role='institution_admin' and m.user_id<>actor_id;
  elsif p_action='no_show' then
    select * into b from public.bookings where id=(p_data->>'booking')::uuid and resource_id=r.id
      and requester_user_id<>actor_id and status='approved' and disrupted_at is null
      and starts_at+make_interval(mins=>coalesce(unit.grace,15))<=now() and now()<ends_at for update;
    if not found or resourcehub_private.in_maintenance(r.id,b.starts_at,b.ends_at)
      or exists(select from resourcehub_private.collection_pass c where c.booking_id=b.id
        and (c.expires_at>now() or c.released_by is not null)) then raise exception 'Recheck the collection status and grace period.'; end if;
    insert into resourcehub_private.lab_absences(booking_id,actor) values(b.id,actor_id);
    -- Offer the remaining complete steps, giving the next borrower at least
    -- five minutes to respond. Do not touch declined offers or repair watches.
    select make_interval(mins=>coalesce(s.step_minutes,30)) into step
      from public.institutions i left join resourcehub_private.institution_accountability_settings s on s.institution_id=i.id
      where i.id=r.institution_id;
    select min(t) into t0 from generate_series(b.starts_at,b.ends_at-step,step) t where t>=now()+interval '5 minutes';
    if t0 is not null then
      update public.waiting_list_entries w set starts_at=t0,status='waiting'
      where w.resource_id=r.id and w.starts_at=b.starts_at and w.ends_at=b.ends_at
        and w.watch_booking_id is null and w.status in ('waiting','expired') and w.offer_expires_at is null
        and not exists(select from public.waiting_list_entries existing where existing.resource_id=r.id
          and existing.requester_user_id=w.requester_user_id and existing.starts_at=t0 and existing.ends_at=b.ends_at
          and existing.status in ('waiting','offered','accepted'));
    end if;
    -- sync_booking_waiting_list advances in original FIFO order on cancellation.
    update public.bookings set status='cancelled',cancelled_at=now() where id=b.id;
    insert into public.activity_events(institution_id,actor_id,resource_id,booking_id,event_type,summary)
      values(b.institution_id,actor_id,r.id,b.id,'booking_cancelled','Manager recorded a missed collection after the grace period.');
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(b.requester_user_id,b.institution_id,'Missed collection',r.name||' · Booking released. Appeal within seven days in Collect & return.',
        jsonb_build_object('url','/student/handover'));
  else
    raise exception 'Unsupported operation.';
  end if;
  return 'true';
end $$;

revoke all on function resourcehub_private.lab_operations(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.lab_operations(text,jsonb) to authenticated;
create function public.lab_operations(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
  select resourcehub_private.lab_operations(p_action,p_data);
end;
revoke all on function public.lab_operations(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.lab_operations(text,jsonb) to authenticated;
notify pgrst,'reload schema';
