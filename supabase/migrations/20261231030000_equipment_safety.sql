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
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||unit_id::text,0));
    perform pg_advisory_xact_lock(hashtextextended('resource-retirement:'||unit_id::text,0));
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
