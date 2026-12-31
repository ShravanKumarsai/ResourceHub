-- Equipment passports and work orders. The release hold is shared with damaged
-- returns, so a technician report alone can never release a unit.
create table resourcehub_private.service_plan (
  resource_id uuid primary key references public.resources on delete cascade,
  interval_hours integer check(interval_hours between 1 and 100000),
  retired_at timestamptz,
  retirement_reason text check(length(retirement_reason) between 8 and 500)
);
create table resourcehub_private.service_orders (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources on delete cascade,
  opened_at timestamptz not null default now(),
  reason text not null check(length(reason) between 8 and 500),
  technician uuid,
  status text not null default 'open' check(status in ('open','submitted','accepted')),
  report text check(length(report) between 8 and 500),
  cost_inr numeric(12,2) check(cost_inr between 0 and 9999999999.99),
  accepted_by uuid,
  accepted_at timestamptz,
  check(accepted_by<>technician)
);
create unique index service_open_unit on resourcehub_private.service_orders(resource_id) where accepted_at is null;
create index service_by_unit on resourcehub_private.service_orders(resource_id,opened_at desc);
create index service_by_technician on resourcehub_private.service_orders(technician) where accepted_at is null;
create table resourcehub_private.supply_stock (
  resource_id uuid references public.resources on delete cascade,
  item text check(length(item) between 1 and 80),
  quantity integer not null check(quantity between 0 and 1000000),
  reorder_at integer not null check(reorder_at between 0 and 1000000),
  revision integer not null default 1,
  primary key(resource_id,item)
);
alter table resourcehub_private.service_plan enable row level security;
alter table resourcehub_private.service_orders enable row level security;
alter table resourcehub_private.supply_stock enable row level security;
revoke all on resourcehub_private.service_plan,resourcehub_private.service_orders,resourcehub_private.supply_stock
  from public,anon,authenticated,service_role;

create function resourcehub_private.hours_since_service(unit_id uuid)
returns numeric language sql stable set search_path='' as $$
  select coalesce(sum(greatest(extract(epoch from (h.checked_in_at-h.checked_out_at)),0)),0)/3600
  from public.handover_records h where h.resource_id=unit_id and h.return_confirmed_at is not null
    and h.checked_in_at>coalesce((select max(accepted_at) from resourcehub_private.service_orders
      where resource_id=unit_id),'-infinity'::timestamptz)
$$;

-- Extend the existing inspection and repair gate in place. All existing
-- disruption, priority rebooking and waiting-list triggers continue to run.
do $migration$
declare src text:=pg_get_functiondef('resourcehub_private.sync_release_hold(uuid)'::regprocedure);
begin
  if strpos(src,'if paused is distinct from r.under_repair then')=0 then raise exception 'Unexpected release gate.'; end if;
  execute replace(src,'if paused is distinct from r.under_repair then',
    'paused:=paused or exists(select from resourcehub_private.service_orders where resource_id=r.id and accepted_at is null);
     if paused is distinct from r.under_repair then');
end $migration$;

create function resourcehub_private.service_hold(unit_id uuid)
returns void language plpgsql set search_path='' as $$
declare bid uuid; held boolean; unit public.resources;
begin
  select booking_id into bid from public.handover_records where resource_id=unit_id order by checked_out_at desc limit 1;
  if found then
    perform resourcehub_private.sync_release_hold(bid);
    return;
  end if;
  -- A first service may predate the first loan.
  held:=exists(select from resourcehub_private.service_orders where resource_id=unit_id and accepted_at is null);
  update public.resources set under_repair=held where id=unit_id and under_repair is distinct from held returning * into unit;
  if not found then return; end if;
  if held then
    update public.waiting_list_entries set status='waiting',offer_expires_at=null
      where resource_id=unit_id and status='offered' and starts_at>now() and offer_expires_at>now();
  else
    perform resourcehub_private.advance_queue(unit_id);
  end if;
  insert into public.notifications(recipient_id,institution_id,title,body,details)
    select distinct requester_user_id,unit.institution_id,'Equipment service',
      unit.name||case when held then ' is under maintenance. Review your booking.' else ' is available after service. Review your booking.' end,
      jsonb_build_object('url','/student/bookings')
    from public.bookings where resource_id=unit_id and status in ('pending','approved') and ends_at>now();
end $$;

create function resourcehub_private.service_threshold(unit_id uuid)
returns void language plpgsql set search_path='' as $$
declare hours_due integer;
begin
  select interval_hours into hours_due from resourcehub_private.service_plan where resource_id=unit_id and retired_at is null;
  if hours_due is null or resourcehub_private.hours_since_service(unit_id)<hours_due then return; end if;
  insert into resourcehub_private.service_orders(resource_id,reason)
    values(unit_id,'Preventive service due after '||hours_due||' hours.') on conflict do nothing;
  if found then
    perform resourcehub_private.service_hold(unit_id);
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select owner_user_id,institution_id,'Service due',name||' reached the service interval. Assign a technician.',
        jsonb_build_object('url','/equipment?id='||id) from public.resources where id=unit_id;
  end if;
end $$;
create function resourcehub_private.check_service_meter()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||new.resource_id::text,0));
  perform resourcehub_private.service_threshold(new.resource_id);
  return new;
end $$;
create trigger check_service_meter after update of return_confirmed_at on public.handover_records
  for each row when(old.return_confirmed_at is null and new.return_confirmed_at is not null)
  execute function resourcehub_private.check_service_meter();

create function resourcehub_private.protect_retirement()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from resourcehub_private.service_plan where resource_id=new.id and retired_at is not null)
    or exists(select from resourcehub_private.service_orders where resource_id=new.id and accepted_at is null)
    then raise exception 'Retired equipment or open service order.' using errcode='23514'; end if;
  return new;
end $$;
create trigger protect_retirement before update of archived_at on public.resources
  for each row when(old.archived_at is distinct from new.archived_at) execute function resourcehub_private.protect_retirement();
revoke all on function resourcehub_private.hours_since_service(uuid),resourcehub_private.service_hold(uuid),
  resourcehub_private.service_threshold(uuid),resourcehub_private.check_service_meter(),resourcehub_private.protect_retirement()
  from public,anon,authenticated,service_role;

create function resourcehub_private.service_desk(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  unit_id uuid:=(p_data->>'id')::uuid;
  unit public.resources;
  manager boolean;
  job resourcehub_private.service_orders;
  tech uuid;
  note text:=nullif(btrim(p_data->>'note'),'');
  stock_name text:=lower(btrim(p_data->>'item'));
begin
  if actor is null or p_action is null then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (
      select r.id,r.name,r.location,i.name as campus,r.under_repair,p.retired_at,p.retirement_reason
      from public.resources r join public.institutions i on i.id=r.institution_id
      left join resourcehub_private.service_plan p on p.resource_id=r.id
      where (r.archived_at is null or p.retired_at is not null)
        and ((r.owner_user_id=actor and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner'))
          or (exists(select from resourcehub_private.service_orders o where o.resource_id=r.id and o.technician=actor and o.accepted_at is null)
            and (resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner') or resourcehub_private.is_institution_admin(r.institution_id))))
    ) x),'[]');
  end if;
  if p_action<>'read' then
    perform pg_advisory_xact_lock(hashtextextended('resource-retirement:'||unit_id::text,0));
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||unit_id::text,0));
  end if;
  select * into unit from public.resources where id=unit_id and archived_at is null for share;
  if not found then raise exception 'Unit unavailable.' using errcode='42501'; end if;
  select * into job from resourcehub_private.service_orders where resource_id=unit.id and accepted_at is null;
  manager:=unit.owner_user_id=actor and resourcehub_private.has_active_resource_role(unit.institution_id,'resource_owner');
  if manager is not true and (job.technician is distinct from actor or p_action not in ('read','submit') or
    not (resourcehub_private.has_active_resource_role(unit.institution_id,'resource_owner') or resourcehub_private.is_institution_admin(unit.institution_id)))
    then raise exception 'Staff access required.' using errcode='42501'; end if;
  if p_action='read' then
    return jsonb_build_object('name',unit.name,'location',unit.location,'manager',manager,'held',unit.under_repair,
      'hours',round(resourcehub_private.hours_since_service(unit.id),2),
      'interval',(select interval_hours from resourcehub_private.service_plan where resource_id=unit.id),
      'tag',(select asset_tag from resourcehub_private.asset_rules where resource_id=unit.id),
      'condition',(select return_rating from public.handover_records where resource_id=unit.id
        and return_confirmed_at is not null order by return_confirmed_at desc limit 1),
      'job',case when job.id is not null then to_jsonb(job) end,
      'staff',case when manager then (select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(p.display_name,''),'Staff member')))
        from public.institution_memberships m join public.profiles p on p.id=m.user_id
        where m.institution_id=unit.institution_id and m.status='active' and m.user_id<>actor
          and exists(select from public.institution_membership_roles g where g.membership_id=m.id and g.role in ('resource_owner','institution_admin'))) end,
      'history',case when manager then (select jsonb_agg(to_jsonb(x) order by x.accepted_at desc) from
        (select report,reason,cost_inr,accepted_at from resourcehub_private.service_orders
         where resource_id=unit.id and accepted_at is not null order by accepted_at desc limit 12) x) end,
      'stock',case when manager then (select jsonb_agg(to_jsonb(s) order by (s.quantity<=s.reorder_at) desc,s.item)
        from resourcehub_private.supply_stock s where s.resource_id=unit.id) end);
  elsif p_action='interval' then
    insert into resourcehub_private.service_plan(resource_id,interval_hours) values(unit.id,(p_data->>'hours')::int)
      on conflict(resource_id) do update set interval_hours=excluded.interval_hours;
    perform resourcehub_private.service_threshold(unit.id);
  elsif p_action='open' then
    if exists(select from public.bookings where resource_id=unit.id and status='in_use')
      then raise exception 'Record the return before taking this unit offline.'; end if;
    insert into resourcehub_private.service_orders(resource_id,reason) values(unit.id,note);
    perform resourcehub_private.service_hold(unit.id);
  elsif p_action='stock' then
    if (p_data->>'revision')::int=0 then
      insert into resourcehub_private.supply_stock(resource_id,item,quantity,reorder_at)
        values(unit.id,stock_name,(p_data->>'quantity')::int,(p_data->>'minimum')::int);
    else
      update resourcehub_private.supply_stock set quantity=(p_data->>'quantity')::int,reorder_at=(p_data->>'minimum')::int,revision=revision+1
        where resource_id=unit.id and item=stock_name and revision=(p_data->>'revision')::int;
      if not found then raise exception 'Stock changed. Refresh to see the latest count.'; end if;
    end if;
  elsif p_action='retire' then
    if note is null or unit.under_repair or p_data->>'confirm' is distinct from unit.name then
      raise exception 'Resolve service holds and type the full equipment name.'; end if;
    perform public.archive_resource(unit.id);
    insert into resourcehub_private.service_plan(resource_id,retired_at,retirement_reason) values(unit.id,now(),note)
      on conflict(resource_id) do update set retired_at=now(),retirement_reason=note;
  elsif job.id is null or job.id is distinct from (p_data->>'job')::uuid then
    raise exception 'Refresh the service order.';
  elsif p_action='assign' then
    tech:=(p_data->>'technician')::uuid;
    if not exists(select from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
      where m.user_id=tech and tech<>actor and m.status='active' and m.institution_id=unit.institution_id
        and g.role in ('resource_owner','institution_admin')) then raise exception 'Choose another authorised staff member.'; end if;
    update resourcehub_private.service_orders set technician=tech,status='open',report=null,cost_inr=null where id=job.id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(tech,unit.institution_id,'Equipment assignment',unit.name||' needs a service report.',jsonb_build_object('url','/equipment?id='||unit.id));
  elsif p_action='submit' and job.status='open' and job.technician=actor and note is not null and p_data->>'cost' is not null then
    update resourcehub_private.service_orders set report=note,cost_inr=(p_data->>'cost')::numeric,status='submitted' where id=job.id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(unit.owner_user_id,unit.institution_id,'Report ready',unit.name||' needs a service review.',jsonb_build_object('url','/equipment?id='||unit.id));
  elsif p_action='accept' and job.status='submitted' and job.technician<>actor and p_data->>'confirm'='yes'
    and job.technician=(p_data->>'technician')::uuid and job.report=p_data->>'report' and job.cost_inr=(p_data->>'cost')::numeric then
    if exists(select from public.bookings where resource_id=unit.id and status='in_use') then raise exception 'Complete the return first.'; end if;
    update resourcehub_private.service_orders set accepted_by=actor,accepted_at=now(),status='accepted' where id=job.id;
    perform resourcehub_private.service_hold(unit.id);
  else raise exception 'Check the current assignment and service status.'; end if;
  insert into resourcehub_private.asset_log(resource_id,actor,action) values(unit.id,actor,'service_'||p_action);
  return 'true';
end $$;
revoke all on function resourcehub_private.service_desk(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.service_desk(text,jsonb) to authenticated;
create function public.service_desk(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
  select resourcehub_private.service_desk(p_action,p_data);
end;
revoke all on function public.service_desk(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.service_desk(text,jsonb) to authenticated;
notify pgrst,'reload schema';

-- Courses are opt-in and versioned. The existing per-unit clearance remains
-- authoritative for bookings, approval, pool reservations and handover.
create table resourcehub_private.safety_courses (
  resource_id uuid references public.resources on delete cascade,
  version integer check(version>0),
  instructions text not null check(length(instructions) between 12 and 2000),
  video text check(video ~ '^https://[a-zA-Z0-9.-]+(/[^[:space:]]*)?$' and length(video)<=500),
  question text not null check(length(question) between 8 and 300),
  correct boolean not null,
  published_at timestamptz not null default now(),
  primary key(resource_id,version)
);
create table resourcehub_private.safety_attempts (
  resource_id uuid,
  version integer,
  member_id uuid references public.institution_memberships on delete cascade,
  acknowledged_at timestamptz not null default now(),
  passed boolean not null,
  partner_unit uuid references public.resources on delete set null,
  foreign key(resource_id,version) references resourcehub_private.safety_courses on delete cascade,
  primary key(resource_id,version,member_id)
);
create index safety_member on resourcehub_private.safety_attempts(member_id);
create index safety_partner_unit on resourcehub_private.safety_attempts(partner_unit);
alter table resourcehub_private.safety_courses enable row level security;
alter table resourcehub_private.safety_attempts enable row level security;
revoke all on resourcehub_private.safety_courses,resourcehub_private.safety_attempts from public,anon,authenticated,service_role;

-- Even a review on the older manager form must check the current course.
create function resourcehub_private.require_safety_pass()
returns trigger language plpgsql security definer set search_path='' as $$
declare current_version integer;
begin
  select max(version) into current_version from resourcehub_private.safety_courses where resource_id=new.resource_id;
  if current_version is not null and not exists(select from resourcehub_private.safety_attempts
    where resource_id=new.resource_id and member_id=new.member_id and version=current_version and passed)
    then raise exception 'The student must pass the current procedure check.'; end if;
  return new;
end $$;
create trigger require_safety_pass before insert or update of decision,valid_until on resourcehub_private.asset_clearance
  for each row when(new.decision='verified') execute function resourcehub_private.require_safety_pass();

create function resourcehub_private.refresh_course()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Edits to the underlying equipment instructions also invalidate old acknowledgements.
  insert into resourcehub_private.safety_courses(resource_id,version,instructions,video,question,correct)
    select resource_id,version+1,instructions,video,question,correct from resourcehub_private.safety_courses
      where resource_id=new.id order by version desc limit 1;
  return new;
end $$;
create trigger refresh_course after update of training,safety on public.resources
  for each row when(old.training is distinct from new.training or old.safety is distinct from new.safety)
  execute function resourcehub_private.refresh_course();

create function resourcehub_private.reset_training()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.notifications(recipient_id,institution_id,title,body,details)
    select distinct m.user_id,r.institution_id,'Training updated',r.name||' · Review the latest procedure before collection.',
      jsonb_build_object('url','/training?id='||r.id)
    from public.resources r join public.institution_memberships m on m.institution_id=r.institution_id and m.status='active'
    where r.id=new.resource_id and (exists(select from resourcehub_private.asset_clearance c where c.resource_id=r.id and c.member_id=m.id)
      or exists(select from public.bookings b where b.resource_id=r.id and b.requester_membership_id=m.id
        and b.status in ('pending','approved') and b.ends_at>now()));
  update resourcehub_private.asset_clearance set decision='pending',reviewer=null,valid_until=null
    where resource_id=new.resource_id and decision='verified';
  return new;
end $$;
create trigger reset_training after insert on resourcehub_private.safety_courses
  for each row execute function resourcehub_private.reset_training();

create function resourcehub_private.partner_certificates(target public.resources,learner uuid)
returns table(id uuid,source text,expires timestamptz) language sql stable set search_path='' as $$
  select r.id,i.name||' · '||r.name,c.valid_until
    from resourcehub_private.asset_clearance c
    join public.institution_memberships m on m.id=c.member_id and m.user_id=learner and m.status='active'
    join public.resources r on r.id=c.resource_id and r.institution_id=m.institution_id
    join public.institutions i on i.id=r.institution_id and i.is_active
    where r.archived_at is null and r.listed and r.institution_id<>target.institution_id and r.category=target.category
      and c.decision='verified' and c.valid_until>now() and c.reviewer<>learner
      and resourcehub_private.partnered(i.id,target.institution_id)
$$;
revoke all on function resourcehub_private.require_safety_pass(),resourcehub_private.reset_training(),
  resourcehub_private.refresh_course(),resourcehub_private.partner_certificates(public.resources,uuid)
  from public,anon,authenticated,service_role;

create function resourcehub_private.safety_desk(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  unit_id uuid:=(p_data->>'id')::uuid;
  unit public.resources;
  manager boolean;
  member uuid;
  course resourcehub_private.safety_courses;
  certificate uuid;
  ticket uuid;
  target_member uuid;
  deadline timestamptz;
  success boolean;
begin
  if actor is null or p_action is null then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'campus',i.name,
      'status',case when r.owner_user_id=actor then 'Manage' when c.valid_until<=now() then 'Expired'
        else coalesce(c.decision,'View safety rules') end,'expires',c.valid_until) order by i.name,r.name)
      from public.resources r join public.institutions i on i.id=r.institution_id
      join public.institution_memberships m on m.institution_id=r.institution_id and m.user_id=actor and m.status='active'
      left join resourcehub_private.asset_clearance c on c.resource_id=r.id and c.member_id=m.id
      where r.archived_at is null and ((r.listed and resourcehub_private.has_active_resource_role(i.id,'student'))
        or (r.owner_user_id=actor and resourcehub_private.has_active_resource_role(i.id,'resource_owner')))),'[]');
  end if;
  if p_action<>'read' then perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||unit_id::text,0)); end if;
  select * into unit from public.resources where id=unit_id and archived_at is null for share;
  if not found then raise exception 'Unit unavailable.' using errcode='42501'; end if;
  manager:=coalesce(unit.owner_user_id=actor and resourcehub_private.has_active_resource_role(unit.institution_id,'resource_owner'),false);
  select m.id into member from public.institution_memberships m where m.institution_id=unit.institution_id and m.status='active'
    and m.user_id=actor and resourcehub_private.has_active_resource_role(m.institution_id,'student');
  if not manager and (member is null or not unit.listed or unit.owner_user_id=actor) then
    raise exception 'Training unavailable.' using errcode='42501'; end if;
  select * into course from resourcehub_private.safety_courses where resource_id=unit.id order by version desc limit 1;
  if p_action='read' then
    return jsonb_build_object('name',unit.name,'manager',manager,'training',unit.training,'safety',unit.safety,
      'required',resourcehub_private.asset_review_required(unit),
      'course',case when course.version is not null then to_jsonb(course)-'correct' end,
      'clearance',(select jsonb_build_object('decision',c.decision,'until',c.valid_until)
        from resourcehub_private.asset_clearance c where c.resource_id=unit.id and c.member_id=member),
      'passed',exists(select from resourcehub_private.safety_attempts a where a.resource_id=unit.id and a.member_id=member and a.version=course.version and a.passed),
      'partners',case when not manager then (select jsonb_agg(to_jsonb(pc)) from resourcehub_private.partner_certificates(unit,actor) pc) end,
      'reviews',case when manager then (select jsonb_agg(jsonb_build_object('id',m.id,'name',p.display_name,'partner',pc.source,
        'expires',pc.expires,'decision',c.decision,'until',c.valid_until) order by c.requested_at)
        from resourcehub_private.asset_clearance c join public.institution_memberships m on m.id=c.member_id and m.status='active'
        join public.profiles p on p.id=m.user_id
        join resourcehub_private.safety_attempts a on a.member_id=m.id and a.resource_id=unit.id and a.version=course.version and a.passed
        left join lateral resourcehub_private.partner_certificates(unit,m.user_id) pc on pc.id=a.partner_unit
        where c.resource_id=unit.id and m.institution_id=unit.institution_id and m.user_id<>actor) end,
      'bookings',case when not manager then (select jsonb_agg(jsonb_build_object('id',b.id,'time',b.starts_at) order by b.starts_at desc)
        from public.bookings b where b.resource_id=unit.id and b.requester_user_id=actor and b.status in ('in_use','approved','completed')) end);
  elsif p_action='hazard' then
    ticket:=public.report_resource_incident_with_evidence(unit.id,(p_data->>'booking')::uuid,'critical',
      'Urgent safety report',p_data->>'note','{}'::text[],(p_data->>'key')::uuid);
    insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
      select m.user_id,unit.institution_id,'Urgent safety report',unit.name||' · Review the critical incident immediately.',
        jsonb_build_object('url','/institution/incidents'),'urgent:'||ticket||':'||m.user_id
      from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
      where m.institution_id=unit.institution_id and m.status='active' and g.role='institution_admin' on conflict do nothing;
    return to_jsonb(ticket);
  elsif p_action='publish' and manager then
    if p_data->>'confirm' is distinct from 'yes' or coalesce(btrim(array_to_string(unit.training,'')),'')=''
      or coalesce(btrim(array_to_string(unit.safety,'')),'')='' then raise exception 'Add training and safety instructions on the listing first.'; end if;
    if (p_data->>'version')::integer is distinct from coalesce(course.version,0) then raise exception 'Reload the newest procedure.'; end if;
    insert into resourcehub_private.asset_rules(resource_id,mandatory) values(unit.id,true) on conflict(resource_id) do update set mandatory=true;
    insert into resourcehub_private.safety_courses(resource_id,version,instructions,video,question,correct)
      values(unit.id,coalesce(course.version,0)+1,btrim(p_data->>'note'),nullif(btrim(p_data->>'video'),''),
        btrim(p_data->>'question'),(p_data->>'correct')::boolean);
  elsif course.version is null or course.version is distinct from (p_data->>'version')::int then
    raise exception 'Refresh to review the current procedure.';
  elsif p_action='assess' and not manager and p_data->>'confirm'='yes' and p_data->>'answer' in ('true','false') then
    certificate:=nullif(p_data->>'partner','')::uuid;
    if certificate is not null and not exists(select from resourcehub_private.partner_certificates(unit,actor) pc where pc.id=certificate)
      then raise exception 'Partner certificate unavailable.'; end if;
    if exists(select from resourcehub_private.asset_clearance where resource_id=unit.id and member_id=member
      and ((decision='declined' and requested_at>now()-interval '1 hour') or (decision='verified' and valid_until>now() and reviewer is not null)))
      then raise exception 'Your clearance is current or a recent decision is still in effect.'; end if;
    success:=course.correct=(p_data->>'answer')::boolean;
    insert into resourcehub_private.safety_attempts(resource_id,version,member_id,passed,partner_unit)
      values(unit.id,course.version,member,success,certificate)
      on conflict(resource_id,version,member_id) do update set passed=excluded.passed,acknowledged_at=now(),partner_unit=excluded.partner_unit
        where safety_attempts.acknowledged_at<now()-interval '1 minute';
    if not found then raise exception 'Wait one minute before attempting again.'; end if;
    if not success then return 'false'; end if;
    insert into resourcehub_private.asset_clearance(resource_id,member_id) values(unit.id,member)
      on conflict(resource_id,member_id) do update set decision='pending',requested_at=now(),reviewer=null,valid_until=null;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(unit.owner_user_id,unit.institution_id,'Practical review requested',unit.name||' · A student passed the procedure check.',
        jsonb_build_object('url','/training?id='||unit.id));
  elsif manager and p_action in ('verify','recognise','decline') then
    target_member:=(p_data->>'member')::uuid;
    deadline:=(p_data->>'until')::timestamptz;
    if p_action<>'decline' and p_data->>'confirm' is distinct from 'yes' then raise exception 'Confirm the practical review.'; end if;
    if p_action='recognise' and not exists(select from public.institution_memberships m
      join resourcehub_private.safety_attempts a on a.member_id=m.id and a.resource_id=unit.id and a.version=course.version and a.passed
      join lateral resourcehub_private.partner_certificates(unit,m.user_id) pc on pc.id=a.partner_unit
      where m.id=target_member and pc.expires>=deadline) then raise exception 'Check the partner certificate and expiry.'; end if;
    perform public.equipment_operations(unit.id,case when p_action='decline' then 'decline' else 'verify' end,
      jsonb_build_object('member',target_member,'until',deadline));
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select m.user_id,unit.institution_id,'Safety review',unit.name||case when p_action='decline' then ' · Clearance declined.' else ' · Clearance verified.' end,
        jsonb_build_object('url','/training?id='||unit.id) from public.institution_memberships m where m.id=target_member;
  else raise exception 'Operation unavailable.' using errcode='42501'; end if;
  insert into resourcehub_private.asset_log(resource_id,actor,action,subject) values(unit.id,actor,'safety_'||p_action,coalesce(target_member,member));
  return 'true';
end $$;
revoke all on function resourcehub_private.safety_desk(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.safety_desk(text,jsonb) to authenticated;
create function public.safety_desk(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
  select resourcehub_private.safety_desk(p_action,p_data);
end;
revoke all on function public.safety_desk(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.safety_desk(text,jsonb) to authenticated;
notify pgrst,'reload schema';
