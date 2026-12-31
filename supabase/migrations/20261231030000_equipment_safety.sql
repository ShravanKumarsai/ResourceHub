-- Private equipment passports. Captured hours use returned loans, never reserved hours.
create table resourcehub_private.passports (
  resource_id uuid primary key references public.resources on delete restrict,
  purchased date, warranty date, price numeric(12,2) check(price between 0 and 9999999999),
  interval_hours integer check(interval_hours between 1 and 100000),
  serviced timestamptz, retirement text check(length(retirement) between 10 and 500),
  retired_at timestamptz,
  check(warranty>=purchased)
);
create table resourcehub_private.service_orders (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources on delete restrict,
  technician uuid not null, assigned_by uuid not null, created_at timestamptz not null default now(),
  task text not null check(length(trim(task)) between 5 and 500),
  report text check(length(trim(report)) between 10 and 1000),
  amount numeric(12,2) check(amount between 0 and 9999999999),
  reported_at timestamptz, reviewed_by uuid check(reviewed_by<>technician),
  reviewed_at timestamptz, cleared boolean
);
create unique index active_order on resourcehub_private.service_orders(resource_id) where cleared is null;
create index tech_orders on resourcehub_private.service_orders(technician) where cleared is null;
create index order_history on resourcehub_private.service_orders(resource_id,created_at desc);
create table resourcehub_private.lab_stock (
  resource_id uuid references public.resources on delete restrict,
  label text check(length(trim(label)) between 2 and 100),
  quantity integer not null check(quantity between 0 and 10000000),
  minimum integer not null check(minimum between 0 and 10000000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(resource_id,label)
);
create table resourcehub_private.lab_sop (
  resource_id uuid references public.resources on delete restrict,
  revision integer, author uuid not null, published timestamptz not null default now(),
  instructions text not null check(length(trim(instructions)) between 20 and 6000),
  video text check(length(video)<=500 and video ~ '^https://[A-Za-z0-9-]+([.][A-Za-z0-9-]+)*[.][A-Za-z]{2,}(/[^[:space:]]*)?$'),
  question text not null check(length(trim(question)) between 10 and 300),
  answer text not null check(length(trim(answer)) between 1 and 120),
  primary key(resource_id,revision)
);
create table resourcehub_private.lab_ack (
  resource_id uuid, revision integer, member_id uuid references public.institution_memberships on delete cascade,
  accepted_at timestamptz not null default now(),
  primary key(resource_id,revision,member_id),
  foreign key(resource_id,revision) references resourcehub_private.lab_sop
);
create table resourcehub_private.lab_equivalence (
  resource_id uuid references public.resources on delete restrict,
  source_id uuid references public.resources on delete restrict,
  partnership uuid not null references resourcehub_private.partnerships,
  approved_by uuid not null, approved_at timestamptz not null default now(),
  primary key(resource_id,source_id)
);
alter table resourcehub_private.passports enable row level security;
alter table resourcehub_private.service_orders enable row level security;
alter table resourcehub_private.lab_stock enable row level security;
alter table resourcehub_private.lab_sop enable row level security;
alter table resourcehub_private.lab_ack enable row level security;
alter table resourcehub_private.lab_equivalence enable row level security;
revoke all on resourcehub_private.passports,resourcehub_private.service_orders,resourcehub_private.lab_stock,
  resourcehub_private.lab_sop,resourcehub_private.lab_ack,resourcehub_private.lab_equivalence from public,anon,authenticated,service_role;

create function resourcehub_private.lab_hours(rid uuid,since_at timestamptz) returns numeric
language sql stable set search_path='' as $$
  select coalesce(sum(extract(epoch from checked_in_at-greatest(checked_out_at,since_at)))/3600,0)
  from public.handover_records where resource_id=rid and checked_in_at>coalesce(since_at,'-infinity'::timestamptz)
$$;
create function resourcehub_private.service_due(rid uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from resourcehub_private.passports p where p.resource_id=rid and p.interval_hours is not null
    and resourcehub_private.lab_hours(rid,p.serviced)>=p.interval_hours)
$$;
revoke all on function resourcehub_private.lab_hours(uuid,timestamptz),resourcehub_private.service_due(uuid)
 from public,anon,authenticated,service_role;

-- Use the same maintenance flag for usage limits, damage and pending inspection.
-- This invokes existing ranked rebooking, disruption and queue notifications.
create or replace function resourcehub_private.sync_release_hold(p_booking_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  r public.resources;
  h public.handover_records;
  moment timestamptz:=clock_timestamp();
  paused boolean;
begin
  select * into strict h from public.handover_records where booking_id=p_booking_id;
  select * into strict r from public.resources where id=h.resource_id for no key update;
  select exists(select from public.handover_records hr
    left join public.condition_reports cr on cr.id=hr.check_in_report_id
    left join resourcehub_private.asset_rules ar on ar.resource_id=hr.resource_id
    where hr.resource_id=r.id and (
      (hr.repair_started_at is not null and hr.repair_finished_at is null)
      or (hr.checked_in_at is not null and hr.return_confirmed_at is null
        and (cr.rating='damaged' or exists(select from unnest(cr.checklist) c where c like 'Kit · Missing · %') or ar.mandatory or ar.require_review)))) into paused;
  paused:=paused or resourcehub_private.service_due(r.id);
  if paused is distinct from r.under_repair then
    update public.resources set under_repair=paused where id=r.id;
    if paused then
      if resourcehub_private.service_due(r.id) then
        insert into public.notifications(recipient_id,institution_id,title,body,details)
          values(r.owner_user_id,r.institution_id,'Preventive service due',left(r.name,120)||' · Assign a technician before further use.',
            jsonb_build_object('url','/equipment?id='||r.id));
      end if;
      -- Preserve queue order without letting an unusable offer time out.
      update public.waiting_list_entries set status='waiting',offer_expires_at=null
        where resource_id=r.id and status='offered' and starts_at>moment and offer_expires_at>moment;
    else
      perform resourcehub_private.advance_queue(r.id);
    end if;

    insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
      select affected.person, r.institution_id,
        case when paused then 'Resource under maintenance' when h.repair_started_at is not null then 'Repair completed' else 'Inspection completed' end,
        case when paused then format('%s is under maintenance. Bookings and checkout are paused. Check My bookings before travelling.',r.name)
          else format('%s has cleared inspection or repair. Check My bookings for your current session or waiting-list status.',r.name) end,
        jsonb_build_object('type','repair_update','url','/student/bookings'),
        'repair:' || extract(epoch from moment) || ':' || h.id || ':' || paused || ':' || affected.person
      from (
        select requester_user_id as person from public.bookings where resource_id=r.id
          and status in ('pending','approved','in_use') and ends_at>moment
        union
        select requester_user_id from public.waiting_list_entries where resource_id=r.id
          and status in ('waiting','offered') and starts_at>moment
      ) affected;
  end if;
  return paused;
end $$;

create function resourcehub_private.lock_retired_unit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from resourcehub_private.passports where resource_id=old.id and retired_at is not null) then
    raise exception 'A retired asset cannot be restored.' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.lock_retired_unit() from public,anon,authenticated,service_role;
create trigger lock_retired_unit before update on public.resources for each row when (old.archived_at is not null)
  execute function resourcehub_private.lock_retired_unit();

-- A new SOP invalidates previous acknowledgements without erasing practical exam records.
create function resourcehub_private.sop_complete(rid uuid,mid uuid) returns boolean language sql stable set search_path='' as $$
  select coalesce((select exists(select from resourcehub_private.lab_ack a where a.resource_id=rid and a.member_id=mid
    and a.revision=s.revision) from resourcehub_private.lab_sop s where s.resource_id=rid order by revision desc limit 1),true)
$$;
-- Direct certifications only. No transitive recognition, no revival after a replacement partnership.
create function resourcehub_private.partner_expiry(r public.resources,person uuid) returns timestamptz
language sql stable set search_path='' as $$
  select max(c.valid_until) from resourcehub_private.lab_equivalence e
  join resourcehub_private.partnerships p on p.id=e.partnership and p.status='active'
  join public.resources src on src.id=e.source_id and src.archived_at is null and src.listed
  join resourcehub_private.asset_clearance c on c.resource_id=src.id
  join public.institution_memberships m on m.id=c.member_id and m.user_id=person and m.institution_id=src.institution_id and m.status='active'
  where e.resource_id=r.id and c.decision='verified' and c.reviewer<>person and c.valid_until>now()
    and resourcehub_private.partnered(src.institution_id,r.institution_id)
    and resourcehub_private.asset_review_required(src) and resourcehub_private.sop_complete(src.id,m.id)
    and not exists(select from resourcehub_private.asset_clearance local_c join public.institution_memberships lm on lm.id=local_c.member_id
      where local_c.resource_id=r.id and lm.user_id=person and local_c.decision in ('declined','pending'))
$$;
revoke all on function resourcehub_private.partner_expiry(public.resources,uuid),resourcehub_private.sop_complete(uuid,uuid)
 from public,anon,authenticated,service_role;

create or replace function resourcehub_private.has_clearance(r public.resources,member uuid,person uuid,deadline timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select not resourcehub_private.asset_review_required(r) or (
    coalesce(btrim(array_to_string(r.training,'')),'')<>'' and coalesce(btrim(array_to_string(r.safety,'')),'')<>''
    and resourcehub_private.sop_complete(r.id,member)
    and exists(select from public.institution_memberships m where m.id=member and m.institution_id=r.institution_id
      and m.user_id=person and m.status='active' and (
      exists(select from resourcehub_private.asset_clearance c where c.resource_id=r.id and c.member_id=member
        and c.decision='verified' and c.valid_until>=deadline and c.reviewer<>person)
      or resourcehub_private.partner_expiry(r,person)>=deadline)))
$$;

create function resourcehub_private.sop_before_exam() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.decision in ('pending','verified') and not resourcehub_private.sop_complete(new.resource_id,new.member_id)
    then raise exception 'The student must pass the latest safety quiz first.'; end if;
  return new;
end $$;
revoke all on function resourcehub_private.sop_before_exam() from public,anon,authenticated,service_role;
create trigger sop_before_exam before insert or update of decision on resourcehub_private.asset_clearance
  for each row execute function resourcehub_private.sop_before_exam();

-- Escalate all critical reports, including those filed through the original incident workflow.
create function resourcehub_private.alert_lab_staff() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.notifications(recipient_id,institution_id,title,body,details)
    select distinct m.user_id,new.institution_id,'Critical safety report',left(r.name,120)||' · Check the area immediately and review Incidents.',
      jsonb_build_object('url',case when m.user_id=r.owner_user_id then '/owner/incidents' else '/institution/incidents' end)
    from public.resources r join public.institution_memberships m on m.institution_id=r.institution_id and m.status='active'
    join public.institution_membership_roles g on g.membership_id=m.id
    where r.id=new.resource_id and (g.role='institution_admin' or (g.role='resource_owner' and m.user_id=r.owner_user_id));
  return new;
end $$;
revoke all on function resourcehub_private.alert_lab_staff() from public,anon,authenticated,service_role;
create trigger alert_lab_staff after insert on public.incidents for each row when(new.severity='critical')
 execute function resourcehub_private.alert_lab_staff();

create function resourcehub_private.equipment_safety(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  rid uuid:=(p_data->>'id')::uuid;
  mid uuid; assignee uuid; reference uuid;
  r public.resources;
  pass resourcehub_private.passports;
  sop resourcehub_private.lab_sop;
  owner_ok boolean; admin_ok boolean; tech_ok boolean; student_ok boolean;
  actions boolean:=p_action not in ('index','training','equipment');
  note text:=trim(p_data->>'note');
  result jsonb;
begin
  if actor is null or resourcehub_private.staff_assured(false) is not true then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_action is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>30000 then raise exception 'Invalid operation.'; end if;
  if p_action='index' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'campus',i.name,'retired',s.archived_at is not null,
      'assigned',j.id is not null,
      'procedure_due',p_data->>'area'='training' and not resourcehub_private.sop_complete(s.id,m.id),
      'expiry',c.valid_until,'decision',case when c.decision='verified'
        and (c.valid_until<=now() or c.reviewer is null) then 'expired' else c.decision end,
      'due',case when p_data->>'area'='equipment' then resourcehub_private.service_due(s.id) end)
      order by j.id is not null desc,c.valid_until nulls last,i.name,s.name,s.id)
      from public.resources s join public.institutions i on i.id=s.institution_id and i.is_active
      join public.institution_memberships m on m.user_id=actor and m.status='active' and m.institution_id=i.id
      left join resourcehub_private.asset_clearance c on c.resource_id=s.id and c.member_id=m.id
      left join resourcehub_private.service_orders j on j.resource_id=s.id and j.technician=actor and j.cleared is null
      where (resourcehub_private.is_institution_admin(i.id)
       or (resourcehub_private.has_active_resource_role(i.id,'resource_owner') and (s.owner_user_id=actor or (j.id is not null and p_data->>'area'='equipment')))
       or (p_data->>'area'='training' and s.listed and s.archived_at is null and resourcehub_private.has_active_resource_role(i.id,'student')))
       and (s.archived_at is null or (p_data->>'area'='equipment' and exists(
         select from resourcehub_private.passports where resource_id=s.id and retired_at is not null)))),'[]');
  end if;
  select * into r from public.resources where id=rid;
  select m.id into mid from public.institution_memberships m join public.institutions i on i.id=m.institution_id and i.is_active
    where m.user_id=actor and m.institution_id=r.institution_id and m.status='active';
  if mid is null then raise exception 'Membership required.' using errcode='42501'; end if;
  owner_ok:=r.owner_user_id=actor and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner');
  admin_ok:=resourcehub_private.is_institution_admin(r.institution_id);
  student_ok:=r.listed and resourcehub_private.has_active_resource_role(r.institution_id,'student');
  tech_ok:=resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner') and exists(
    select from resourcehub_private.service_orders where resource_id=rid and technician=actor and cleared is null);
  if actions then
    if not (owner_ok or admin_ok or tech_ok or student_ok) then raise exception 'Permission denied.' using errcode='42501'; end if;
    if p_action='retire' then perform pg_advisory_xact_lock(hashtextextended('resource-retirement:'||rid::text,0)); end if;
    select * into r from public.resources where id=rid and institution_id=r.institution_id and owner_user_id=r.owner_user_id for no key update;
    if not found then raise exception 'Refresh equipment.'; end if;
    student_ok:=student_ok and r.listed;
    perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||rid::text,0));
  end if;
  if r.archived_at is not null and p_action<>'equipment' then raise exception 'Asset archived.' using errcode='42501'; end if;
  select * into sop from resourcehub_private.lab_sop where resource_id=rid order by revision desc limit 1;

  if p_action='training' and (student_ok or owner_ok or admin_ok) then
    return jsonb_build_object('name',r.name,'owner',owner_ok,'admin',admin_ok,'student',student_ok,
      'training',coalesce(r.training,'{}'),'safety',coalesce(r.safety,'{}'),'required',resourcehub_private.asset_review_required(r),
      'status',(select case when c.decision='verified' and (c.reviewer is null or c.valid_until<=now()) then 'expired' else c.decision end
        from resourcehub_private.asset_clearance c where c.resource_id=rid and c.member_id=mid),
      'expiry',(select c.valid_until from resourcehub_private.asset_clearance c where c.resource_id=rid and c.member_id=mid),
      'recognized',case when student_ok then resourcehub_private.partner_expiry(r,actor) end,
      'qualified',student_ok and resourcehub_private.has_clearance(r,mid,actor,now()),
      'sop',case when sop.revision is not null then to_jsonb(sop)-'answer'-'author' end,'passed',resourcehub_private.sop_complete(rid,mid),
      'partners',case when admin_ok then array(select jsonb_build_object('id',src.id,'title',i.name||' · '||src.name,
        'accepted',e.source_id is not null) from public.resources src join public.institutions i on i.id=src.institution_id
        left join resourcehub_private.lab_equivalence e on e.resource_id=rid and e.source_id=src.id
        where (src.listed and src.archived_at is null and resourcehub_private.partnered(i.id,r.institution_id)
          and resourcehub_private.asset_review_required(src)) or e.source_id is not null order by i.name,src.name) end,
      'reviews',case when owner_ok then array(select jsonb_build_object('member',c.member_id,'name',p.display_name,'status',c.decision,
        'passed',resourcehub_private.sop_complete(rid,c.member_id),'expiry',c.valid_until)
        from resourcehub_private.asset_clearance c join public.institution_memberships m on m.id=c.member_id
        join public.profiles p on p.id=m.user_id where c.resource_id=rid and m.status='active' order by c.requested_at desc) end);
  elsif p_action='emergency' and (student_ok or owner_ok or admin_ok or tech_ok) then
    if note is null or length(note) not between 10 and 1000 then raise exception 'Explain the hazard and location.'; end if;
    if exists(select from public.incidents where resource_id=rid and reporter_user_id=actor and severity='critical'
      and created_at>now()-interval '1 minute') then raise exception 'Hazard already reported. Contact emergency services now.'; end if;
    insert into public.incidents(institution_id,resource_id,reporter_membership_id,reporter_user_id,severity,title,description)
      values(r.institution_id,rid,mid,actor,'critical','Urgent safety hazard',note) returning id into reference;
    insert into public.incident_events(incident_id,institution_id,actor_id,to_status,note)
      values(reference,r.institution_id,actor,'open','Critical hazard escalated to campus staff.');
    insert into public.activity_events(institution_id,actor_id,resource_id,incident_id,event_type,summary)
      values(r.institution_id,actor,rid,reference,'incident_reported','Critical hazard reported.');
    return to_jsonb(reference);
  elsif p_action='pass' and student_ok then
    if sop.revision is null or sop.revision is distinct from (p_data->>'revision')::int or p_data->>'confirm' is distinct from 'yes'
      then raise exception 'Review and accept the latest instructions.'; end if;
    if lower(trim(p_data->>'answer')) is distinct from lower(sop.answer) then raise exception 'Review the procedure and try the question again.'; end if;
    insert into resourcehub_private.lab_ack(resource_id,revision,member_id) values(rid,sop.revision,mid) on conflict do nothing;
    return 'true';
  elsif p_action='request' and student_ok then
    if not resourcehub_private.sop_complete(rid,mid) then raise exception 'Pass the safety check first.'; end if;
    perform public.equipment_operations(rid,'request','{}');
    return 'true';
  elsif p_action='publish' and owner_ok then
    if nullif(trim(array_to_string(r.training,'')),'') is null or nullif(trim(array_to_string(r.safety,'')),'') is null then
      raise exception 'Add training and safety instructions in resource settings first.'; end if;
    if coalesce(sop.revision,0) is distinct from (p_data->>'revision')::integer then raise exception 'Refresh to review the latest revision.'; end if;
    insert into resourcehub_private.lab_sop(resource_id,revision,author,instructions,video,question,answer)
      values(rid,coalesce(sop.revision,0)+1,actor,note,nullif(trim(p_data->>'video'),''),trim(p_data->>'question'),trim(p_data->>'answer'));
    insert into resourcehub_private.asset_rules(resource_id,mandatory) values(rid,true) on conflict(resource_id) do update set mandatory=true;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select distinct b.requester_user_id,r.institution_id,'Updated safety procedure',left(r.name,120)||' · Complete the new safety check before collection.',
        jsonb_build_object('url','/training?id='||rid) from public.bookings b where b.resource_id=rid and b.status in ('pending','approved') and b.ends_at>now();
  elsif p_action in ('recognize','withdraw') and admin_ok and resourcehub_private.staff_assured(true) then
    reference:=(p_data->>'source')::uuid;
    if p_action='recognize' then
      if sop.revision is null then raise exception 'Publish a local safety procedure first.'; end if;
      insert into resourcehub_private.lab_equivalence(resource_id,source_id,partnership,approved_by)
        select rid,s.id,p.id,actor from public.resources s join resourcehub_private.partnerships p
          on s.institution_id in (p.from_id,p.to_id) and r.institution_id in (p.from_id,p.to_id)
        where s.id=reference and s.institution_id<>r.institution_id and p.status='active' and s.listed and s.archived_at is null
          and resourcehub_private.asset_review_required(s) and resourcehub_private.partnered(s.institution_id,r.institution_id);
    else
      delete from resourcehub_private.lab_equivalence where resource_id=rid and source_id=reference;
    end if;
    if not found then raise exception 'Check the campus agreement.'; end if;
  elsif p_action in ('verify','decline') and owner_ok then
    if p_action='verify' and p_data->>'confirm' is distinct from 'yes' then raise exception 'Confirm the practical assessment.'; end if;
    perform public.equipment_operations(rid,p_action,jsonb_build_object('member',p_data->>'member','until',p_data->>'until'));
    return 'true';
  elsif p_action='equipment' and (owner_ok or admin_ok or tech_ok) then
    select * into pass from resourcehub_private.passports where resource_id=rid;
    result:=jsonb_build_object('name',r.name,'owner',owner_ok,'admin',admin_ok,'tech',tech_ok,'archived',r.archived_at is not null,
      'orders',array(select to_jsonb(j)||jsonb_build_object('mine',j.technician=actor,'name',p.display_name)
        from resourcehub_private.service_orders j left join public.profiles p on p.id=j.technician
        where j.resource_id=rid and (owner_ok or admin_ok or j.technician=actor) order by j.created_at desc),
      'repair',r.under_repair,'due',resourcehub_private.service_due(rid),
      'condition',(select return_rating from public.handover_records where resource_id=rid and return_confirmed_at is not null
        order by return_confirmed_at desc limit 1),
      'incidents',(select count(*) from public.incidents where resource_id=rid and status<>'resolved'),
      'inspection',(select due from resourcehub_private.lab_units where resource_id=rid),
      'hours',round(resourcehub_private.lab_hours(rid,null),2),'since',round(resourcehub_private.lab_hours(rid,pass.serviced),2));
    if owner_ok or admin_ok then
      result:=result||jsonb_build_object('passport',case when pass.resource_id is not null then to_jsonb(pass) end,'stock',array(select to_jsonb(s) from resourcehub_private.lab_stock s
        where resource_id=rid order by s.quantity<=s.minimum desc,label),
        'technicians',array(select jsonb_build_object('id',m.user_id,'name',p.display_name) from public.institution_memberships m
          join public.institution_membership_roles g on g.membership_id=m.id and g.role='resource_owner'
          join public.profiles p on p.id=m.user_id where m.institution_id=r.institution_id and m.status='active' order by p.display_name));
    end if;
    return result;
  elsif p_action='passport' and owner_ok then
    if nullif(p_data->>'purchased','')::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Purchase cannot be in the future.'; end if;
    insert into resourcehub_private.passports(resource_id,purchased,warranty,price,interval_hours)
      values(rid,nullif(p_data->>'purchased','')::date,nullif(p_data->>'warranty','')::date,
       nullif(p_data->>'price','')::numeric,nullif(p_data->>'hours','')::integer)
      on conflict(resource_id) do update set purchased=excluded.purchased,warranty=excluded.warranty,price=excluded.price,
        interval_hours=coalesce(excluded.interval_hours,passports.interval_hours)
      where passports.interval_hours is null or excluded.interval_hours<=passports.interval_hours;
    if not found then raise exception 'Service intervals can only be tightened.'; end if;
    if resourcehub_private.service_due(rid) then
      perform resourcehub_private.sync_release_hold((select booking_id from public.handover_records where resource_id=rid
        order by checked_out_at desc limit 1));
    end if;
  elsif p_action='stock' and owner_ok then
    insert into resourcehub_private.lab_stock(resource_id,label,quantity,minimum)
      values(rid,trim(p_data->>'label'),(p_data->>'quantity')::integer,(p_data->>'minimum')::integer)
      on conflict(resource_id,label) do update set quantity=excluded.quantity,minimum=excluded.minimum,updated_at=clock_timestamp()
        where lab_stock.updated_at=(p_data->>'stamp')::timestamptz;
    if not found then raise exception 'Stock changed. Refresh before counting again.'; end if;
  elsif p_action='assign' and (owner_ok or admin_ok) then
    assignee:=(p_data->>'technician')::uuid;
    if not exists(select from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
      where m.institution_id=r.institution_id and m.status='active' and m.user_id=assignee and g.role='resource_owner')
      then raise exception 'Choose an active campus technician.'; end if;
    insert into resourcehub_private.service_orders(resource_id,technician,assigned_by,task) values(rid,assignee,actor,note)
      returning id into reference;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(assignee,r.institution_id,'Service assigned',left(r.name,120)||' · Review the work order.',jsonb_build_object('url','/equipment?id='||rid));
  elsif p_action='report' and tech_ok then
    update resourcehub_private.service_orders set report=note,amount=(p_data->>'amount')::numeric,reported_at=now()
      where id=(p_data->>'order')::uuid and resource_id=rid and technician=actor and reported_at is null and cleared is null and note is not null and (p_data->>'amount') is not null
      returning id into reference;
    if not found then raise exception 'Work order unavailable.'; end if;
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      select distinct m.user_id,r.institution_id,'Service clearance requested',left(r.name,120)||' · Review the service report.',
        jsonb_build_object('url','/equipment?id='||rid)
      from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
      where m.institution_id=r.institution_id and m.status='active' and m.user_id<>actor
        and (g.role='institution_admin' or (g.role='resource_owner' and m.user_id=r.owner_user_id));
  elsif p_action in ('clear','reject') and (owner_ok or admin_ok) then
    if p_action='clear' and resourcehub_private.staff_assured(true) is not true then raise exception 'Two-step verification required.'; end if;
    update resourcehub_private.service_orders set reviewed_by=actor,reviewed_at=now(),cleared=p_action='clear'
      where id=(p_data->>'order')::uuid and resource_id=rid and cleared is null and technician<>actor
      and (p_action='reject' or (reported_at is not null and report is not null)) returning id,technician into reference,assignee;
    if not found then raise exception 'An independent reviewer and service report are required.'; end if;
    if p_action='clear' then
      if exists(select from public.handover_records where resource_id=rid and return_confirmed_at is null)
        then raise exception 'Complete all handovers first.'; end if;
      insert into resourcehub_private.passports(resource_id,serviced) values(rid,now())
        on conflict(resource_id) do update set serviced=excluded.serviced;
      if r.under_repair then
        perform resourcehub_private.sync_release_hold(h.booking_id) from public.handover_records h
          where h.resource_id=rid order by h.checked_out_at desc limit 1;
      end if;
    end if;
    insert into public.notifications(recipient_id,institution_id,title,body)
      values(assignee,r.institution_id,'Service reviewed',left(r.name,120)||case when p_action='clear' then ' · Cleared' else ' · Closed without clearance' end);
  elsif p_action='retire' and owner_ok and resourcehub_private.staff_assured(true) and p_data->>'confirm'='yes' then
    if note is null or length(note) not between 10 and 500 then raise exception 'Provide a retirement reason.'; end if;
    if r.under_repair or exists(select from resourcehub_private.service_orders where resource_id=rid and cleared is null)
      or exists(select from public.incidents where resource_id=rid and status<>'resolved')
      or exists(select from public.waiting_list_entries where resource_id=rid and status in ('waiting','offered'))
      or exists(select from public.handover_records where resource_id=rid and return_confirmed_at is null)
      then raise exception 'Resolve service orders, incidents and handovers first.'; end if;
    perform public.archive_resource(rid);
    insert into resourcehub_private.passports(resource_id,retirement,retired_at) values(rid,note,now())
      on conflict(resource_id) do update set retirement=excluded.retirement,retired_at=excluded.retired_at;
    insert into public.activity_events(institution_id,actor_id,resource_id,event_type,summary)
      values(r.institution_id,actor,rid,'asset_retired','Equipment permanently retired. Audit retained.');
  else raise exception 'Permission denied.' using errcode='42501'; end if;
  insert into resourcehub_private.asset_log(resource_id,actor,action,subject) values(rid,actor,p_action,reference);
  return 'true';
end $$;
revoke all on function resourcehub_private.equipment_safety(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.equipment_safety(text,jsonb) to authenticated;
create function public.equipment_safety(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path=''
begin atomic
 select resourcehub_private.equipment_safety(p_action,p_data);
end;
revoke all on function public.equipment_safety(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.equipment_safety(text,jsonb) to authenticated;
notify pgrst,'reload schema';
