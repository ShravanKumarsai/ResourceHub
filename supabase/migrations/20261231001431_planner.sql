-- Saved searches and experiment kits are personal. No schema access is
-- granted to clients. The authenticated RPC below derives the caller.
create table resourcehub_private.planner_saved (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references auth.users on delete cascade,
  label text not null check (length(label) between 1 and 70),
  equipment uuid[] not null check (cardinality(equipment) between 1 and 4),
  filters jsonb,
  until_day date,
  checked_at timestamptz,
  unique(person,label)
);
create index planner_due on resourcehub_private.planner_saved(checked_at nulls first,id) where until_day is not null;
create table resourcehub_private.planner_receipts (
  person uuid references auth.users on delete cascade,
  token uuid,
  fingerprint bytea not null,
  tickets jsonb not null,
  primary key(person,token)
);
alter table resourcehub_private.planner_saved enable row level security;
alter table resourcehub_private.planner_receipts enable row level security;
revoke all on resourcehub_private.planner_saved,resourcehub_private.planner_receipts from public,anon,authenticated,service_role;

create function resourcehub_private.drop_planner_kit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from resourcehub_private.planner_saved where old.id=any(equipment);
  return old;
end $$;
revoke all on function resourcehub_private.drop_planner_kit() from public,anon,authenticated,service_role;
create trigger remove_retired_kit after delete on public.resources
  for each row execute function resourcehub_private.drop_planner_kit();

-- Private so the scheduled worker can evaluate a saved request as its
-- original borrower without impersonating a user or changing JWT claims.
create function resourcehub_private.planner_days(person_id uuid,ids uuid[],filters jsonb)
returns table(day date,terms jsonb,times jsonb) language plpgsql stable set search_path='' as $$
declare
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  first_day date:=greatest(today,(filters->>'from')::date);
  last_day date:=(filters->>'until')::date;
  earliest time:=(filters->>'after')::time;
  latest time:=(filters->>'before')::time;
  duration int:=(filters->>'minutes')::int;
  travel int:=(filters->>'travel')::int;
  campus uuid;
  member_id uuid;
  cfg resourcehub_private.institution_accountability_settings;
  limits resourcehub_private.institution_reservation_limits;
  midnight timestamptz;
  step interval;
begin
  if (filters->>'from') is null or (filters->>'from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or (filters->>'until') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or last_day is null or last_day-first_day not between 0 and 30
     or last_day>today+3650 or duration is null or duration not between 15 and 1440 or duration%15<>0
     or travel is null or travel not between 0 and 480 or earliest is null or latest is null
     or latest-earliest<make_interval(mins=>duration)
    then raise exception 'Check dates, hours and duration.' using errcode='22023'; end if;
  select r.institution_id,m.id into campus,member_id
  from public.resources r join public.institutions i on i.id=r.institution_id and i.is_active
    join public.institution_memberships m on m.institution_id=i.id and m.user_id=person_id and m.status='active'
  where r.id=ids[1] and exists(select from public.institution_membership_roles g
    where g.membership_id=m.id and g.role in ('student','visitor'));
  if campus is null then return; end if;
  select * into cfg from resourcehub_private.institution_accountability_settings where institution_id=campus;
  select * into limits from resourcehub_private.institution_reservation_limits where institution_id=campus;
  step:=make_interval(mins=>coalesce(cfg.step_minutes,30));
  if duration%coalesce(cfg.step_minutes,30)<>0 or cardinality(ids)+(select count(distinct case when b.status='pending'
      then coalesce(b.replaces_booking_id,b.id) else b.id end) from public.bookings b
    where b.requester_user_id=person_id and b.institution_id=campus and b.status in ('pending','approved','in_use')
      and (b.status='in_use' or b.ends_at>now() or b.disrupted_at is not null))>coalesce(limits.max_active_reservations_per_user,3)
    then return; end if;
  for day in select first_day+n from generate_series(0,last_day-first_day) n loop
    midnight:=day::timestamp at time zone 'Asia/Kolkata';
    -- Access and rate windows are calendar dates. Evaluate once per day.
    with quoted as materialized (
      select r.id,r.name,r.approval_mode,resourcehub_private.access_quote(r,person_id,midnight,midnight+interval '1 hour') q
      from public.resources r where r.id=any(ids) and r.institution_id=campus and r.listed and r.archived_at is null
        and r.availability<>'unavailable' and not r.under_repair and duration<=r.max_duration_hours*60
    )
    select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'approval',x.approval_mode,
      'expected',jsonb_build_object('kind',x.q->'kind','hourly_rate',x.q->'hourly_rate',
        'project',case when x.q->>'kind'<>'student' then (select a.details->>'project' from resourcehub_private.access_applications a where a.id=(x.q->>'application_id')::uuid and a.user_id=person_id) end)) order by x.id)
      into terms from quoted x where (x.q->>'allowed')::boolean;
    continue when coalesce(jsonb_array_length(terms),0)<>cardinality(ids);
    with candidates as (
      select tick a,tick+make_interval(mins=>duration) z
      from generate_series(midnight+make_interval(hours=>coalesce(cfg.opening_hour,8)),
        midnight+make_interval(hours=>coalesce(cfg.closing_hour,20),mins=>-duration),step) tick
    )
    select jsonb_agg(to_char(a at time zone 'Asia/Kolkata','HH24:MI') order by a) into times
    from candidates where a>now() and resourcehub_private.in_booking_hours(campus,a,z) and a>=midnight+(earliest-time '00:00') and z<=midnight+(latest-time '00:00')
      and not exists(select from public.bookings b where b.requester_user_id=person_id and b.institution_id<>campus
        and b.status in ('pending','approved','in_use') and b.starts_at<z+make_interval(mins=>travel)
        and b.ends_at>a-make_interval(mins=>travel))
      and cardinality(ids)+(select count(distinct b.resource_id) from public.bookings b
        where b.requester_user_id=person_id and b.institution_id=campus and b.status in ('pending','approved','in_use')
          and b.starts_at<z and b.ends_at>a)<=coalesce(limits.max_concurrent_resources_per_user,2)
      and not exists(select from public.bookings b where b.resource_id=any(ids)
        and b.status in ('pending','approved','in_use') and b.starts_at<z and b.ends_at>a)
      and not exists(select from public.resources r where r.id=any(ids)
        and (resourcehub_private.in_maintenance(r.id,a,z) or resourcehub_private.held_slot(r.id,a,z,person_id)
          or not resourcehub_private.has_clearance(r,member_id,person_id,z)));
    if times is not null then return next; end if;
  end loop;
end $$;
revoke all on function resourcehub_private.planner_days(uuid,uuid[],jsonb) from public,anon,authenticated,service_role;

create function resourcehub_private.session_planner(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  ids uuid[];
  filters jsonb:=p_data->'filters';
  label_text text:=btrim(p_data->>'label');
  item jsonb;
  ticket uuid;
  current_terms jsonb;
  token_id uuid;
  receipt resourcehub_private.planner_receipts;
  start_time timestamptz;
  selected_date date;
  result jsonb:='[]';
begin
  if actor is null or resourcehub_private.staff_assured(false) is not true
     or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000 then
    raise exception 'Planner unavailable.' using errcode='42501'; end if;
  if p_action='options' then
    return jsonb_build_object('today',today,'resources',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'name',r.name,'location',r.location,'campus',i.id,'university',i.name,'step',coalesce(cfg.step_minutes,30),
      'limit',least(4,coalesce(l.max_concurrent_resources_per_user,2),coalesce(l.max_active_reservations_per_user,3)))
      order by i.name,r.name,r.id)
      from public.resources r join public.institutions i on i.id=r.institution_id and i.is_active
        left join resourcehub_private.institution_accountability_settings cfg on cfg.institution_id=i.id
        left join resourcehub_private.institution_reservation_limits l on l.institution_id=i.id
      where r.listed and r.archived_at is null and resourcehub_private.has_active_resource_role(i.id,'student')
        and (resourcehub_private.access_quote(r,actor,null,null)->>'allowed')::boolean),'[]'),
      'saved',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'ids',s.equipment,'filters',s.filters)
        order by s.label) from resourcehub_private.planner_saved s where s.person=actor
        and (s.until_day is null or s.until_day>=today)),'[]'));
  elsif p_action='remove' then
    delete from resourcehub_private.planner_saved where person=actor and id=(p_data->>'id')::uuid;
    if not found then raise exception 'Saved plan unavailable.' using errcode='42501'; end if;
    return 'true';
  end if;
  ids:=array(select id::uuid from jsonb_array_elements_text(p_data->'ids') id order by id::uuid);
  if cardinality(ids) not between 1 and 4 or cardinality(ids)<>(select count(distinct x) from unnest(ids) x)
    then raise exception 'Choose distinct resources.' using errcode='22023'; end if;
  -- Take retirement locks in the same order as ordinary booking requests.
  if p_action='reserve' then
    foreach ticket in array ids loop
      perform pg_advisory_xact_lock(hashtextextended('resource-retirement:'||ticket::text,0));
    end loop;
  end if;
  if p_action in ('reserve','save','watch') then perform pg_advisory_xact_lock(hashtextextended(actor::text,0)); end if;
  if p_action='reserve' then
    token_id:=(p_data->>'token')::uuid;
    if token_id is null then raise exception 'Missing request key.'; end if;
    select * into receipt from resourcehub_private.planner_receipts where person=actor and token=token_id;
    if found then
      if receipt.fingerprint<>sha256(convert_to(p_data::text,'UTF8')) then raise exception 'Request changed.'; end if;
      return receipt.tickets;
    end if;
  end if;
  if cardinality(ids)<>(select count(*) from public.resources r join public.institutions i on i.id=r.institution_id and i.is_active
      where r.id=any(ids) and r.listed and r.archived_at is null
      and r.institution_id=(select institution_id from public.resources where id=ids[1])
      and resourcehub_private.has_active_resource_role(i.id,'student')
      and (resourcehub_private.access_quote(r,actor,null,null)->>'allowed')::boolean)
    then raise exception 'Choose accessible resources on one campus.' using errcode='42501'; end if;
  if p_action='search' then
    return coalesce((select jsonb_agg(to_jsonb(x) order by x.day) from resourcehub_private.planner_days(actor,ids,filters) x),'[]');
  elsif p_action in ('save','watch') then
    if label_text is null or length(label_text) not between 1 and 70 then raise exception 'Enter a plan name.'; end if;
    delete from resourcehub_private.planner_saved where person=actor and until_day<today;
    if (select count(*) from resourcehub_private.planner_saved where person=actor)>=20 then raise exception 'Remove a saved plan first.'; end if;
    if p_action='watch' then
      if (filters->>'from')::date is null or (filters->>'from')::date<today then raise exception 'Choose a future date.'; end if;
      if exists(select from resourcehub_private.planner_days(actor,ids,filters)) then
        raise exception 'A time is available. Search again.'; end if;
    end if;
    insert into resourcehub_private.planner_saved(person,label,equipment,filters,until_day)
      values(actor,label_text,ids,case when p_action='watch' then filters end,case when p_action='watch' then (filters->>'until')::date end)
      returning id into ticket;
    return to_jsonb(ticket);
  elsif p_action='reserve' then
    selected_date:=(p_data->>'day')::date;
    if (selected_date between (filters->>'from')::date and (filters->>'until')::date) is not true
      then raise exception 'Plan changed. Search again.'; end if;
    -- Same actor and resource lock order as standard reservations. Recheck
    -- the complete intersection and displayed terms before writing anything.
    for ticket in select r.id from public.resources r where r.id=any(ids) order by r.id for share loop
      perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||ticket::text,0));
    end loop;
    select x.terms into current_terms from resourcehub_private.planner_days(actor,ids,filters||
      jsonb_build_object('from',selected_date,'until',selected_date)) x
      where x.day=selected_date and x.times ? (p_data->>'time');
    if current_terms is null or current_terms is distinct from p_data->'terms' then
      raise exception 'Plan changed. Search again.'; end if;
    start_time:=(selected_date+(p_data->>'time')::time) at time zone 'Asia/Kolkata';
    for item in select * from jsonb_array_elements(current_terms) loop
      ticket:=(resourcehub_private.booking_pilot('book',jsonb_build_object(
        'resource',item->>'id','starts',start_time,'ends',start_time+make_interval(mins=>(filters->>'minutes')::int),
        'purpose',p_data->>'purpose','keys',jsonb_build_array(gen_random_uuid()),'expected',jsonb_build_array(item->'expected')
      ))#>>'{}')::uuid;
      result:=result||jsonb_build_array(jsonb_build_object('id',ticket,'status',(select status from public.bookings where id=ticket)));
    end loop;
    insert into resourcehub_private.planner_receipts values(actor,token_id,sha256(convert_to(p_data::text,'UTF8')),result);
    return result;
  end if;
  raise exception 'Unknown planner action.' using errcode='22023';
end $$;
create function public.session_planner(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.session_planner(p_action,p_data); end;
revoke all on function public.session_planner(text,jsonb),resourcehub_private.session_planner(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.session_planner(text,jsonb),resourcehub_private.session_planner(text,jsonb) to authenticated;

-- Round-robin bounded work. No reservation is held when sending an alert.
create function resourcehub_private.notify_planner_matches()
returns integer language plpgsql set search_path='' as $$
declare
  plan resourcehub_private.planner_saved;
  match_day date;
  match_time text;
  sent int:=0;
  today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  delete from resourcehub_private.planner_saved where until_day<today;
  for plan in select * from resourcehub_private.planner_saved where until_day>=today
    order by checked_at nulls first,id limit 12 for update skip locked loop
    select x.day,x.times->>0 into match_day,match_time
      from resourcehub_private.planner_days(plan.person,plan.equipment,plan.filters) x limit 1;
    if found then
      insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
        select plan.person,r.institution_id,'A session opened',
          format('%s · %s at %s IST. Check the planner before booking.',plan.label,match_day,match_time),
          jsonb_build_object('type','planner_match','url','/student/planner'),'planner:'||plan.id::text
        from public.resources r where r.id=plan.equipment[1] on conflict do nothing;
      update resourcehub_private.planner_saved set until_day=null,filters=null where id=plan.id;
      sent:=sent+1;
    else
      update resourcehub_private.planner_saved set checked_at=now() where id=plan.id;
    end if;
  end loop;
  return sent;
end $$;
revoke all on function resourcehub_private.notify_planner_matches() from public,anon,authenticated,service_role;
do $$
declare src text:=pg_get_functiondef('public.queue_scheduled_booking_notifications()'::regprocedure);
begin
  if strpos(src,'resourcehub_private.notify_access_review()')=0 then raise exception 'Review scheduler definition.'; end if;
  execute replace(src,'resourcehub_private.notify_access_review()',
    'resourcehub_private.notify_access_review() + resourcehub_private.notify_planner_matches()');
end $$;
