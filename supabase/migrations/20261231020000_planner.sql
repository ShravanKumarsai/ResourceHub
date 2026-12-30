-- One authenticated transaction submits the entire selection. Resource approvals
-- still follow the ordinary, independent booking and handover workflows.
create table resourcehub_private.session_plans (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references auth.users on delete cascade,
  campus uuid not null references public.institutions on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  resources uuid[] not null check (cardinality(resources) between 1 and 4),
  watch jsonb,
  checked_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(person, label)
);
create index session_watch_queue on resourcehub_private.session_plans(checked_at nulls first, id)
  where watch is not null and sent_at is null;
create table resourcehub_private.plan_receipts (
  person uuid not null references auth.users on delete cascade,
  request_id uuid not null,
  details jsonb not null,
  receipts uuid[] not null,
  primary key(person, request_id)
);
alter table resourcehub_private.plan_receipts enable row level security;
alter table resourcehub_private.session_plans enable row level security;
revoke all on resourcehub_private.plan_receipts, resourcehub_private.session_plans from public, anon, authenticated, service_role;

create function resourcehub_private.plan_openings(person uuid, selected uuid[], prefs jsonb, maximum integer)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  d date := (prefs->>'day')::date;
  earliest time := (prefs->>'from')::time;
  latest time := (prefs->>'until')::time;
  minutes integer := (prefs->>'duration')::int;
  gap integer := (prefs->>'travel')::int;
  first_at timestamptz;
  last_at timestamptz;
  output jsonb;
begin
  if d is null or not isfinite(d) or d < (now() at time zone 'Asia/Kolkata')::date or
     d > (now() at time zone 'Asia/Kolkata')::date + 365 or
     earliest is null or latest is null or latest <= earliest or
     extract(second from earliest) <> 0 or extract(minute from earliest)::integer % 15 <> 0 or
     minutes is null or minutes not between 15 and 720 or minutes % 15 <> 0 or
     gap is null or gap not between 0 and 240 then
    raise exception 'Invalid session window.' using errcode='22023';
  end if;
  first_at := (d+earliest) at time zone 'Asia/Kolkata';
  last_at := ((d+latest) at time zone 'Asia/Kolkata') - make_interval(mins=>minutes);
  if first_at>last_at then raise exception 'Window too short.' using errcode='22023'; end if;
  with slots as (
    select t as a,t+make_interval(mins=>minutes) as b
    from generate_series(first_at,last_at,interval '15 min') t
    where t>statement_timestamp()
  ), available as (
    select slots.a,slots.b, jsonb_agg(jsonb_build_object(
      'resource',r.id,'rate',q.value->'hourly_rate','kind',q.value->>'kind',
      'project',case when q.value->>'kind'<>'student' then app.details->>'project' end,
      'approval',r.approval_mode) order by r.id) as prices
    from slots cross join public.resources r
    join public.institutions i on i.id=r.institution_id and i.is_active
    join public.institution_memberships m on m.institution_id=r.institution_id and m.user_id=person and m.status='active'
    join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='student'
    cross join lateral (select resourcehub_private.access_quote(r,person,slots.a,slots.b) as value) q
    left join resourcehub_private.access_applications app on app.id=(q.value->>'application_id')::uuid and app.user_id=person
    where r.id=any(selected) and r.listed and r.archived_at is null and not r.under_repair
      and r.availability<>'unavailable' and r.max_duration_hours*60>=minutes
      and (q.value->>'allowed')::boolean
      and resourcehub_private.in_booking_hours(r.institution_id,slots.a,slots.b)
      and resourcehub_private.has_clearance(r,m.id,person,slots.b)
      and not resourcehub_private.in_maintenance(r.id,slots.a,slots.b)
      and not resourcehub_private.held_slot(r.id,slots.a,slots.b,person)
      and not exists(select from public.bookings x where x.resource_id=r.id and x.status in ('approved','in_use')
        and x.starts_at<slots.b and x.ends_at>slots.a)
      and not exists(select from public.bookings x where x.requester_user_id=person
        and x.status in ('pending','approved','in_use') and x.disrupted_at is null
        and x.starts_at<slots.b+make_interval(mins=>gap) and x.ends_at>slots.a-make_interval(mins=>gap))
    group by slots.a,slots.b having count(*)=cardinality(selected)
    order by slots.a limit maximum
  )
  select coalesce(jsonb_agg(jsonb_build_object('starts',a,'ends',b,'quotes',prices) order by a),'[]'::jsonb)
    into output from available;
  return output;
end $$;
revoke all on function resourcehub_private.plan_openings(uuid,uuid[],jsonb,integer) from public, anon, authenticated, service_role;

create function resourcehub_private.session_planner(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  ids uuid[] := array(select v::uuid from jsonb_array_elements_text(p_data->'resources') v order by v::uuid);
  campus_id uuid;
  plan_name text := btrim(p_data->>'label');
  wanted jsonb := p_data->'window';
  options jsonb;
  chosen jsonb;
  item jsonb;
  request_key uuid := (p_data->>'key')::uuid;
  prior resourcehub_private.plan_receipts;
  submitted uuid[] := '{}';
  receipt jsonb;
begin
  if actor is null then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action='mine' then
    return jsonb_build_object('equipment',coalesce((
      select jsonb_agg(jsonb_build_object('id',r.id,'campus',i.id,'university',i.name,'name',r.name,
        'location',r.location,'repair',r.under_repair) order by i.name,r.name,r.id)
      from public.resources r join public.institutions i on i.id=r.institution_id
      where i.is_active and r.listed and r.archived_at is null
        and resourcehub_private.has_active_resource_role(i.id,'student')
    ),'[]'::jsonb),'plans',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'resources',p.resources,'label',p.label,
        'watch',p.watch,'sent',p.sent_at) order by p.created_at desc)
      from resourcehub_private.session_plans p where p.person=actor
    ),'[]'::jsonb));
  elsif p_action='remove' then
    delete from resourcehub_private.session_plans where person=actor and id=(p_data->>'id')::uuid;
    return 'true';
  end if;
  if cardinality(ids) not between 1 and 4 or (select count(distinct v) from unnest(ids) v)<>cardinality(ids)
    then raise exception 'Select one to four resources.' using errcode='22023'; end if;
  if p_action in ('submit','save','watch') then
    perform pg_advisory_xact_lock(hashtextextended('planner:'||actor::text,0));
  end if;
  if p_action='submit' then
    if request_key is null then raise exception 'Request ID required.' using errcode='22023'; end if;
    select * into prior from resourcehub_private.plan_receipts where person=actor and request_id=request_key;
    if found then
      if prior.details<>p_data then raise exception 'Request ID reused.' using errcode='22023'; end if;
      return to_jsonb(prior.receipts);
    end if;
    perform id from public.resources where id=any(ids) order by id for update;
  end if;
  select r.institution_id into campus_id from public.resources r
    where r.id=any(ids) and r.listed and r.archived_at is null
    group by r.institution_id having count(*)=cardinality(ids);
  if campus_id is null or not resourcehub_private.has_active_resource_role(campus_id,'student') then
    raise exception 'Choose resources from one active campus.' using errcode='42501';
  end if;
  if p_action in ('submit','find','watch') then
    options:=resourcehub_private.plan_openings(actor,ids,wanted,96);
    if p_action='find' then return options; end if;
  end if;
  if p_action in ('save','watch') then
    if plan_name is null or length(plan_name) not between 1 and 60 or
       (select count(*) from resourcehub_private.session_plans where person=actor)>=25
      then raise exception 'Check the name and limit of 25 saved plans.' using errcode='22023'; end if;
    if p_action='watch' and (options<>'[]'::jsonb or
      (((wanted->>'day')::date+(wanted->>'until')::time) at time zone 'Asia/Kolkata')<=now())
      then raise exception 'Search again before saving this alert.' using errcode='22023'; end if;
    insert into resourcehub_private.session_plans(person,campus,label,resources,watch)
      values(actor,campus_id,plan_name,ids,case when p_action='watch' then wanted end);
    return 'true';
  end if;
  if p_action is distinct from 'submit' or octet_length(p_data::text)>8192 or
    coalesce(length(trim(p_data->>'purpose')),0) not between 15 and 5000
    then raise exception 'Invalid session details.' using errcode='22023'; end if;
  select v into chosen from jsonb_array_elements(options) v
    where (v->>'starts')::timestamptz=(p_data->'slot'->>'starts')::timestamptz and v->'quotes'=p_data->'slot'->'quotes';
  if chosen is null then raise exception 'Opening or price changed.' using errcode='P0001'; end if;
  for item in select value from jsonb_array_elements(chosen->'quotes') loop
    receipt := resourcehub_private.booking_pilot('book',jsonb_build_object(
      'resource',item->>'resource','starts',chosen->>'starts','ends',chosen->>'ends',
      'purpose',btrim(p_data->>'purpose'),'keys',jsonb_build_array(gen_random_uuid()),
      'expected',jsonb_build_array(jsonb_build_object('hourly_rate',item->'rate','kind',item->'kind','project',item->'project'))));
    submitted:=array_append(submitted,(receipt#>>'{}')::uuid);
  end loop;
  insert into resourcehub_private.plan_receipts values(actor,request_key,p_data,submitted);
  return to_jsonb(submitted);
end $$;
create function public.session_planner(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.session_planner(p_action,p_data); end;
revoke all on function resourcehub_private.session_planner(text,jsonb),public.session_planner(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.session_planner(text,jsonb),public.session_planner(text,jsonb) to authenticated;

-- Check a rotating, bounded set on each existing reminder tick.
create function resourcehub_private.plan_alerts() returns integer language plpgsql security definer set search_path='' as $$
declare entry resourcehub_private.session_plans; total integer:=0; times jsonb;
begin
  for entry in select * from resourcehub_private.session_plans
    where watch is not null and sent_at is null and (watch->>'day')::date>=(now() at time zone 'Asia/Kolkata')::date
    order by checked_at nulls first,id limit 12 for update skip locked loop
    update resourcehub_private.session_plans set checked_at=now() where id=entry.id;
    times:=resourcehub_private.plan_openings(entry.person,entry.resources,entry.watch,1);
    if jsonb_array_length(times)>0 then
      insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
        values(entry.person,entry.campus,'Session opening found',
          'Check your saved plan for '||(entry.watch->>'day')||' in Session planner. Availability can change.',
          jsonb_build_object('type','session_plan','url','/student/planner'),'plan-'||entry.id::text)
        on conflict do nothing;
      update resourcehub_private.session_plans set sent_at=now() where id=entry.id;
      total:=total+1;
    end if;
  end loop;
  return total;
end $$;
revoke all on function resourcehub_private.plan_alerts() from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.plan_alerts() to service_role;
create or replace function public.case_expiry_reminders() returns integer language sql security invoker set search_path=''
begin atomic select resourcehub_private.case_expiry_reminders()+resourcehub_private.plan_alerts(); end;
