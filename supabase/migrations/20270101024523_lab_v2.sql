-- Workshop records supplement the service desk. They cannot clear a safety hold,
-- change training or issue a purchase to a vendor.
alter table resourcehub_private.service_orders add column due_at timestamptz;
create table resourcehub_private.lab_assets (
  resource_id uuid primary key references public.resources on delete cascade,
  acquisition numeric(12,2) check(acquisition between 0 and 9999999999.99),
  floor_name text check(length(floor_name) between 1 and 80),
  grid_ref text check(grid_ref ~ '^[A-F][1-6]$'),
  revision integer not null default 1,
  check((floor_name is null) = (grid_ref is null))
);
create table resourcehub_private.lab_purchases (
  id uuid primary key,
  resource_id uuid not null,
  item text not null,
  units integer not null check(units between 1 and 1000000),
  estimate numeric(12,2) not null check(estimate between 0 and 9999999999.99),
  paid numeric(12,2) check(paid between 0 and estimate),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  reviewed_by uuid check(reviewed_by<>requested_by),
  reviewed_at timestamptz,
  received_at timestamptz,
  state text not null default 'requested' check(state in ('requested','approved','received','declined','cancelled')),
  foreign key(resource_id,item) references resourcehub_private.supply_stock(resource_id,item) on delete cascade
);
create unique index one_lab_restock on resourcehub_private.lab_purchases(resource_id,item)
  where state in ('requested','approved');
create index purchase_history on resourcehub_private.lab_purchases(resource_id,requested_at desc);
create index pending_purchases on resourcehub_private.lab_purchases(requested_at) where state='requested';
alter table resourcehub_private.lab_assets enable row level security;
alter table resourcehub_private.lab_purchases enable row level security;
revoke all on resourcehub_private.lab_assets,resourcehub_private.lab_purchases from public,anon,authenticated,service_role;

-- Archiving an instrument must not orphan a pending decision or delivery.
create function resourcehub_private.prevent_open_purchase_archive() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from resourcehub_private.lab_purchases where resource_id=new.id and state in ('requested','approved'))
    then raise exception 'Receive or cancel outstanding supply requests before archiving this unit.'; end if;
  return new;
end $$;
revoke all on function resourcehub_private.prevent_open_purchase_archive() from public,anon,authenticated,service_role;
create trigger check_outstanding_supplies before update of archived_at on public.resources
  for each row when(old.archived_at is null and new.archived_at is not null)
  execute function resourcehub_private.prevent_open_purchase_archive();

-- This helper is reachable only inside service_desk's existing authenticated boundary.
create function resourcehub_private.lab_workshop(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  actor uuid:=auth.uid();
  target uuid:=(p_data->>'id')::uuid;
  unit public.resources;
  purchase resourcehub_private.lab_purchases;
  job resourcehub_private.service_orders;
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  deadline timestamptz;
  item_name text:=lower(btrim(p_data->>'item'));
  remaining numeric;
  recent numeric;
  projected integer;
  service_cost numeric;
  purchase_cost numeric;
  asset resourcehub_private.lab_assets;
  subject_id uuid;
begin
  if actor is null then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action='lab_overview' then
    return coalesce((select jsonb_agg(to_jsonb(x) order by x.due_at nulls last,x.due nulls last,x.name,x.id) from (
      select r.id,r.name,r.institution_id,i.name as campus,r.location,r.under_repair,
        a.floor_name,a.grid_ref,u.due,o.due_at,o.status,o.technician is null as unassigned,
        (select count(*) from resourcehub_private.supply_stock s
          where s.resource_id=r.id and s.quantity<=s.reorder_at) as low,
        (select count(*) from resourcehub_private.lab_purchases p
          where p.resource_id=r.id and p.state='approved') as deliveries
      from public.resources r join public.institutions i on i.id=r.institution_id
      left join resourcehub_private.lab_assets a on a.resource_id=r.id
      left join resourcehub_private.lab_units u on u.resource_id=r.id
      left join resourcehub_private.service_orders o on o.resource_id=r.id and o.accepted_at is null
      where r.archived_at is null and r.owner_user_id=actor
        and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner')
    ) x),'[]');
  elsif p_action='lab_reviews' then
    return coalesce((select jsonb_agg(to_jsonb(x) order by x.requested_at,x.id) from (
      select p.id,p.resource_id,p.item,p.units,p.estimate,p.requested_at,p.state,r.name,i.name as campus
      from resourcehub_private.lab_purchases p join public.resources r on r.id=p.resource_id
      join public.institutions i on i.id=r.institution_id
      where p.state='requested' and r.archived_at is null and p.requested_by<>actor and r.owner_user_id<>actor
        and resourcehub_private.is_institution_admin(r.institution_id)
      order by p.requested_at,p.id limit 50
    ) x),'[]');
  end if;

  if p_action<>'lab_read' then
    perform pg_advisory_xact_lock(hashtextextended('resource-retirement:'||target::text,0));
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||target::text,0));
  end if;
  select * into unit from public.resources where id=target and archived_at is null for share;
  if not found then raise exception 'Unit unavailable.' using errcode='42501'; end if;
  if p_action in ('lab_approve','lab_decline') then
    if unit.owner_user_id=actor or not resourcehub_private.is_institution_admin(unit.institution_id)
      or not resourcehub_private.staff_assured(true)
      then raise exception 'Independent administrator verification required.' using errcode='42501'; end if;
    update resourcehub_private.lab_purchases set reviewed_by=actor,reviewed_at=now(),
        state=case when p_action='lab_approve' then 'approved' else 'declined' end
      where id=(p_data->>'purchase')::uuid and requested_by<>actor and resource_id=target and state='requested'
      returning * into purchase;
    if not found then raise exception 'Refresh the purchase queue.'; end if;
    subject_id:=purchase.id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(unit.owner_user_id,unit.institution_id,'Supply request reviewed',
        unit.name||' · Request '||purchase.state||'.',jsonb_build_object('url','/equipment?id='||target||'#supplies'));
  elsif unit.owner_user_id is distinct from actor or not resourcehub_private.has_active_resource_role(unit.institution_id,'resource_owner') then
    raise exception 'Manager access required.' using errcode='42501';
  elsif p_action='lab_read' then
    select * into asset from resourcehub_private.lab_assets where resource_id=target;
    select coalesce(sum(cost_inr),0) into service_cost from resourcehub_private.service_orders
      where resource_id=target and accepted_at is not null;
    select coalesce(sum(paid),0) into purchase_cost from resourcehub_private.lab_purchases
      where resource_id=target and state='received';
    select greatest(0,interval_hours-resourcehub_private.hours_since_service(target)) into remaining
      from resourcehub_private.service_plan where resource_id=target and interval_hours is not null;
    select coalesce(sum(extract(epoch from (least(checked_in_at,now())-greatest(checked_out_at,now()-interval '30 days')))),0)/3600
      into recent from public.handover_records where resource_id=target and return_confirmed_at is not null
      and checked_in_at>now()-interval '30 days' and checked_out_at<now();
    if remaining=0 then projected:=0;
    elsif remaining>0 and recent>0 and remaining*30/recent<=3650 then projected:=ceil(remaining*30/recent)::int; end if;
    return jsonb_build_object('asset',case when asset.resource_id is not null then to_jsonb(asset) end,
      'service',service_cost,'supplies',purchase_cost,'total',service_cost+purchase_cost+coalesce(asset.acquisition,0),
      'recent',round(recent,2),'remaining',round(remaining,2),'forecast',today+projected,
      'due',(select due from resourcehub_private.lab_units where resource_id=target),
      'purchases',coalesce((select jsonb_agg(to_jsonb(x) order by x.requested_at desc) from (
        select id,item,units,estimate,paid,state,requested_at,received_at from resourcehub_private.lab_purchases
          where resource_id=target and state in ('requested','approved')
        union all
        (select id,item,units,estimate,paid,state,requested_at,received_at from resourcehub_private.lab_purchases
          where resource_id=target and state not in ('requested','approved') order by requested_at desc limit 10)
      ) x),'[]'));
  elsif p_action='lab_asset' then
    if (p_data->>'revision')::int=0 then
      insert into resourcehub_private.lab_assets(resource_id,acquisition,floor_name,grid_ref)
        values(target,nullif(p_data->>'acquisition','')::numeric,nullif(btrim(p_data->>'floor'),''),
          nullif(upper(btrim(p_data->>'cell')),''));
    else
      update resourcehub_private.lab_assets set acquisition=nullif(p_data->>'acquisition','')::numeric,
        floor_name=nullif(btrim(p_data->>'floor'),''),grid_ref=nullif(upper(btrim(p_data->>'cell')),''),revision=revision+1
        where resource_id=target and revision=(p_data->>'revision')::int;
      if not found then raise exception 'Asset details changed. Refresh before saving.'; end if;
    end if;
  elsif p_action='lab_deadline' then
    deadline:=(p_data->>'until')::timestamptz;
    if deadline is null or deadline<=now() or deadline>now()+interval '366 days' then
      raise exception 'Choose a future deadline within one year.'; end if;
    update resourcehub_private.service_orders set due_at=deadline
      where id=(p_data->>'job')::uuid and resource_id=target and status='open'
        and technician=(p_data->>'technician')::uuid
        and due_at is not distinct from nullif(p_data->>'previous','')::timestamptz
      returning * into job;
    if not found then raise exception 'Check the current technician and deadline.'; end if;
    subject_id:=job.id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(job.technician,unit.institution_id,'Service deadline',
        unit.name||' · Due '||to_char(deadline at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI')||' IST.',
        jsonb_build_object('url','/equipment?id='||unit.id));
  elsif p_action='lab_request' then
    insert into resourcehub_private.lab_purchases(id,resource_id,item,units,estimate,requested_by)
      values((p_data->>'key')::uuid,target,item_name,(p_data->>'units')::int,(p_data->>'estimate')::numeric,actor)
      returning id into subject_id;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select m.user_id,unit.institution_id,'Supply request',unit.name||' · Review a supply request.',
        jsonb_build_object('url','/equipment#reviews')
      from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
      where m.institution_id=unit.institution_id and m.status='active' and m.user_id<>actor and g.role='institution_admin';
    if not found then raise exception 'An independent campus administrator is needed to review this request.'; end if;
  elsif p_action='lab_cancel' then
    update resourcehub_private.lab_purchases set state='cancelled'
      where resource_id=target and id=(p_data->>'purchase')::uuid and state in ('requested','approved') returning id into subject_id;
    if not found then raise exception 'Refresh the purchase queue.'; end if;
  elsif p_action='lab_receive' then
    if nullif(p_data->>'paid','') is null or p_data->>'confirm' is distinct from 'yes' then
      raise exception 'Confirm receipt and enter the actual cost.'; end if;
    update resourcehub_private.lab_purchases set paid=(p_data->>'paid')::numeric,state='received',received_at=now()
      where resource_id=target and id=(p_data->>'purchase')::uuid and state='approved' and reviewed_by<>actor
      returning * into purchase;
    if not found then raise exception 'An approved, unreceived request is required.'; end if;
    subject_id:=purchase.id;
    update resourcehub_private.supply_stock set quantity=quantity+purchase.units,revision=revision+1
      where resource_id=target and item=purchase.item;
  else raise exception 'Unknown workshop action.' using errcode='22023'; end if;
  insert into resourcehub_private.asset_log(resource_id,actor,action,subject) values(target,actor,p_action,subject_id);
  return 'true';
end $$;
revoke all on function resourcehub_private.lab_workshop(text,jsonb) from public,anon,authenticated,service_role;

-- Keep one audited, authenticated entry point. Reassignment resets a deadline
-- agreed with the former technician, and cannot silently carry it forward.
do $upgrade$
declare src text:=pg_get_functiondef('resourcehub_private.service_desk(text,jsonb)'::regprocedure);
begin
  if strpos(src,'if p_action=''list'' then')=0 or strpos(src,'set technician=tech,status=''open''')=0 then
    raise exception 'Unexpected service desk definition.'; end if;
  src:=replace(src,'if p_action=''list'' then',
    'if left(p_action,4)=''lab_'' then return resourcehub_private.lab_workshop(p_action,p_data); end if;
     if p_action=''list'' then');
  execute replace(src,'set technician=tech,status=''open''','set technician=tech,due_at=null,status=''open''');
end $upgrade$;
notify pgrst,'reload schema';
