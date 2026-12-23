-- Private operational data. Never expose serial numbers or student training requests in the catalogue.
create table resourcehub_private.asset_rules (
  resource_id uuid primary key references public.resources on delete cascade,
  require_review boolean not null default false,
  mandatory boolean not null default false,
  asset_tag text check (length(asset_tag) <= 80)
);
create table resourcehub_private.asset_clearance (
  resource_id uuid references public.resources on delete cascade,
  member_id uuid references public.institution_memberships on delete cascade,
  requested_at timestamptz not null default now(),
  decision text not null default 'pending' check (decision in ('pending','verified','declined')),
  reviewer uuid references auth.users on delete set null,
  valid_until timestamptz,
  primary key (resource_id, member_id)
);
create index clearance_by_member on resourcehub_private.asset_clearance(member_id);
create table resourcehub_private.maintenance_windows (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null check (length(note) between 1 and 300),
  cancelled_at timestamptz,
  check (starts_at < ends_at)
);
create index maintenance_upcoming on resourcehub_private.maintenance_windows(resource_id, ends_at) where cancelled_at is null;
create table resourcehub_private.asset_log (
  id bigint generated always as identity primary key,
  resource_id uuid not null references public.resources on delete cascade,
  actor uuid references auth.users on delete set null,
  action text not null,
  subject uuid,
  recorded_at timestamptz not null default now()
);
create index asset_history on resourcehub_private.asset_log(resource_id, recorded_at desc);
alter table resourcehub_private.asset_log enable row level security;
alter table resourcehub_private.asset_rules enable row level security;
alter table resourcehub_private.asset_clearance enable row level security;
alter table resourcehub_private.maintenance_windows enable row level security;
revoke all on resourcehub_private.asset_log, resourcehub_private.asset_rules,
  resourcehub_private.asset_clearance, resourcehub_private.maintenance_windows from public, anon, authenticated;

create function resourcehub_private.in_maintenance(p_resource_id uuid, p_start timestamptz, p_end timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.incidents where resource_id=p_resource_id
    and status='investigating' and severity='critical')
    or exists(select 1 from resourcehub_private.maintenance_windows m where m.resource_id=p_resource_id
    and m.cancelled_at is null and m.starts_at < p_end and m.ends_at > p_start)
$$;
-- Keep the initial classification through equipment renames. Only a reviewed
-- database change may relax a mandatory rule. A manager can opt other assets in.
insert into resourcehub_private.asset_rules(resource_id,mandatory)
select id,true from public.resources
where (name || ' ' || coalesce(description,'')) ~* 'hydraulic[[:space:]-]+(machine|press)';
create function resourcehub_private.classify_equipment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (new.name || ' ' || coalesce(new.description,'')) ~* 'hydraulic[[:space:]-]+(machine|press)' then
    insert into resourcehub_private.asset_rules(resource_id,mandatory) values(new.id,true)
    on conflict(resource_id) do update set mandatory=true;
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.classify_equipment() from public,anon,authenticated,service_role;
create trigger classify_equipment after insert or update of name,description on public.resources
for each row execute function resourcehub_private.classify_equipment();

-- Conservative floor for the hydraulic machinery in the existing catalogue.
-- Other equipment is explicitly classified by its manager.
create function resourcehub_private.asset_review_required(r public.resources)
returns boolean language sql stable security definer set search_path='' as $$
  select (r.name || ' ' || coalesce(r.description,'')) ~* 'hydraulic[[:space:]-]+(machine|press)'
    or exists(select 1 from resourcehub_private.asset_rules where resource_id=r.id and (require_review or mandatory))
$$;
create function resourcehub_private.has_clearance(r public.resources, member uuid, person uuid, deadline timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select not resourcehub_private.asset_review_required(r) or (
    coalesce(btrim(array_to_string(r.training,'')),'')<>'' and coalesce(btrim(array_to_string(r.safety,'')),'')<>''
    and exists(select 1 from resourcehub_private.asset_clearance c join public.institution_memberships m on m.id=c.member_id
      where c.resource_id=r.id and m.id=member and m.institution_id=r.institution_id and m.user_id=person
        and m.status='active' and c.decision='verified' and c.valid_until>=deadline and c.reviewer<>m.user_id))
$$;
revoke all on function resourcehub_private.has_clearance(public.resources,uuid,uuid,timestamptz) from public,anon,authenticated,service_role;

create function resourcehub_private.asset_booking_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare r public.resources;
begin
  if new.status not in ('approved','pending','in_use') then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || new.resource_id::text,0));
  if resourcehub_private.in_maintenance(new.resource_id,new.starts_at,new.ends_at) then
    raise exception 'Maintenance is scheduled for this time.' using errcode='23514';
  end if;
  select * into r from public.resources where id=new.resource_id;
  -- An owner-reviewed request is allowed to queue while training is completed.
  -- Gate approval (including automatic confirmation) and collection, never return.
  if new.status in ('approved','in_use') and not resourcehub_private.has_clearance(r,new.requester_membership_id,new.requester_user_id,new.ends_at) then raise exception 'Safety clearance required.' using errcode='42501'; end if;
  return new;
end $$;
create trigger bookings_require_clearance before insert or update of starts_at,ends_at,status,resource_id on public.bookings
for each row execute function resourcehub_private.asset_booking_guard();
revoke all on function resourcehub_private.in_maintenance(uuid,timestamptz,timestamptz),
  resourcehub_private.asset_review_required(public.resources),resourcehub_private.asset_booking_guard() from public, anon, authenticated;

create function public.equipment_operations(p_id uuid, p_action text default 'read', p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r public.resources; actor_id uuid:=auth.uid(); manager boolean; member uuid; subject_id uuid;
  needs_review boolean; ready boolean; starts timestamptz; ends timestamptz; result jsonb;
begin
  if p_action is null or p_action not in ('read','request','rules','verify','decline','schedule','cancel') or
    p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>2000 then
    raise exception 'Invalid operation.' using errcode='22023'; end if;
  if p_action<>'read' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-booking:' || p_id::text,0));
  end if;
  select * into r from public.resources where id=p_id and archived_at is null;
  if not found or not exists(select 1 from public.institutions where id=r.institution_id and is_active)
    then raise exception 'Equipment unavailable.' using errcode='42501'; end if;
  manager:=coalesce(r.owner_user_id=actor_id and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner'),false);
  if (not manager and (not r.listed or p_action not in ('read','request'))) or (p_action<>'read' and actor_id is null)
    then raise exception 'Equipment unavailable.' using errcode='42501'; end if;
  select m.id into member from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
    where m.user_id=actor_id and m.institution_id=r.institution_id and m.status='active' and mr.role='student';
  needs_review:=resourcehub_private.asset_review_required(r);
  ready:=coalesce(btrim(array_to_string(r.training,'')),'')<>'' and coalesce(btrim(array_to_string(r.safety,'')),'')<>'';
  if p_action='request' then
    if member is null or manager or not r.listed or not needs_review or not ready then
      raise exception 'Training review unavailable.' using errcode='42501'; end if;
    insert into resourcehub_private.asset_clearance(resource_id,member_id) values(p_id,member)
      on conflict(resource_id,member_id) do update set decision='pending',reviewer=null,valid_until=null,requested_at=now()
      where (asset_clearance.decision='verified' and asset_clearance.reviewer is null) or asset_clearance.valid_until<=now() or (asset_clearance.decision='declined' and asset_clearance.requested_at<now()-interval '1 hour');
    if not found then raise exception 'A review was recently requested.'; end if;
    subject_id:=member;
  elsif p_action='rules' then
    insert into resourcehub_private.asset_rules(resource_id, require_review, asset_tag) values(p_id,(p_payload->>'review')::boolean,nullif(btrim(p_payload->>'tag'),''))
      on conflict(resource_id) do update set require_review=excluded.require_review,asset_tag=excluded.asset_tag;
    needs_review:=resourcehub_private.asset_review_required(r);
  elsif p_action in ('verify','decline') then
    subject_id:=(p_payload->>'member')::uuid;
    if p_action='verify' then
      ends:=(p_payload->>'until')::timestamptz;
      if not ready or ends is null or ends<=now() or ends>now()+interval '2 years' then raise exception 'Invalid certification expiry.'; end if;
    end if;
    update resourcehub_private.asset_clearance c set decision=case when p_action='verify' then 'verified' else 'declined' end,
      reviewer=actor_id, valid_until=ends
      from public.institution_memberships m where c.resource_id=p_id and c.member_id=subject_id and m.id=c.member_id
        and m.user_id<>actor_id and m.institution_id=r.institution_id and m.status='active';
    if not found then raise exception 'Review unavailable.'; end if;
  elsif p_action='schedule' then
    starts:=(p_payload->>'start')::timestamptz; ends:=(p_payload->>'end')::timestamptz;
    if starts<now()-interval '1 minute' or ends>now()+interval '5 years' or ends<=starts then raise exception 'Invalid service dates.'; end if;
    if exists(select 1 from public.bookings b where b.resource_id=p_id and b.status in ('approved','in_use')
      and b.starts_at<ends and b.ends_at>starts) or resourcehub_private.in_maintenance(p_id,starts,ends)
      then raise exception 'This overlaps a reservation or service window.'; end if;
    insert into resourcehub_private.maintenance_windows(resource_id, starts_at, ends_at, note)
      values(p_id,starts,ends,btrim(p_payload->>'note')) returning id into subject_id;
  elsif p_action='cancel' then
    subject_id:=(p_payload->>'window')::uuid;
    update resourcehub_private.maintenance_windows set cancelled_at=now()
      where resource_id=p_id and id=subject_id and cancelled_at is null and ends_at>now();
    if not found then raise exception 'Window unavailable.'; end if;
  end if;
  if p_action<>'read' then
    insert into resourcehub_private.asset_log(resource_id,actor,action,subject) values(p_id,actor_id,p_action,subject_id);
  end if;
  select jsonb_build_object('required',needs_review,'ready',ready,'manager',manager,
    'status',case when c.decision='verified' and (c.valid_until<=now() or c.reviewer is null) then 'expired' else c.decision end,
    'until',c.valid_until) into result from (select 1) one left join resourcehub_private.asset_clearance c
    on c.resource_id=p_id and c.member_id=member;
  if manager then
    result:=result || jsonb_build_object('mandatory',coalesce((select mandatory from resourcehub_private.asset_rules where resource_id=p_id),false),'tag',(select asset_tag from resourcehub_private.asset_rules where resource_id=p_id),
      'windows',(select jsonb_agg(w order by w.starts_at) from resourcehub_private.maintenance_windows w where w.resource_id=p_id and w.cancelled_at is null and w.ends_at>now()),
      'reviews',(select jsonb_agg(jsonb_build_object('id',m.id,'name',p.display_name,'status',c.decision,'until',c.valid_until) order by c.requested_at desc)
        from resourcehub_private.asset_clearance c join public.institution_memberships m on m.id=c.member_id
        left join public.profiles p on p.id=m.user_id where c.resource_id=p_id and m.institution_id=r.institution_id and m.status='active'));
  end if;
  return result;
end $$;
revoke all on function public.equipment_operations(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.equipment_operations(uuid,text,jsonb) to authenticated;

-- One bounded, scoped task list per workspace, independent of listing count.
create function public.training_tasks(p_manager boolean)
returns table(resource_id uuid, title text, action_needed text)
language sql stable security definer set search_path='' as $$
  select r.id, r.name::text, case
    when p_manager and (coalesce(btrim(array_to_string(r.training,'')),'')='' or coalesce(btrim(array_to_string(r.safety,'')),'')='')
      then 'Publish training and safety instructions'
    when p_manager then 'Review training requests'
    else 'Training verification required before collection' end
  from public.resources r join public.institutions i on i.id=r.institution_id
  where i.is_active and r.archived_at is null and resourcehub_private.asset_review_required(r)
  and ((p_manager and r.owner_user_id=auth.uid() and resourcehub_private.has_active_resource_role(i.id,'resource_owner')
    and (coalesce(btrim(array_to_string(r.training,'')),'')='' or coalesce(btrim(array_to_string(r.safety,'')),'')=''
         or exists(select 1 from resourcehub_private.asset_clearance c where c.resource_id=r.id and c.decision='pending')))
  or (not p_manager and r.listed and resourcehub_private.has_active_resource_role(i.id,'student')
    and exists(select 1 from public.bookings b where b.resource_id=r.id and b.requester_user_id=auth.uid()
      and b.status in ('pending','approved') and b.ends_at>now()
      and not resourcehub_private.has_clearance(r,b.requester_membership_id,b.requester_user_id,b.ends_at))))
  order by r.name,r.id limit 50
$$;
revoke all on function public.training_tasks(boolean) from public,anon,service_role;
grant execute on function public.training_tasks(boolean) to authenticated;
