-- No profile or project membership grants equipment access. Every borrower
-- must still use the existing per-resource, per-session authorization checks.
create table resourcehub_private.research_profiles (
  person uuid primary key references public.profiles on delete cascade,
  affiliation text check(length(affiliation)<=160),
  orcid text check(orcid ~ '^[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$'),
  experience text check(length(experience)<=2000)
);
create table resourcehub_private.research_projects (
  id uuid primary key default gen_random_uuid(),
  lead uuid not null references public.profiles on delete cascade,
  name text not null check(length(trim(name)) between 3 and 160),
  proposal text not null check(length(trim(proposal)) between 20 and 4000),
  funding text check(length(funding)<=240),
  budget numeric(12,2) not null check(budget>=0 and budget<'Infinity'),
  created_at timestamptz not null default now()
);
create index research_lead on resourcehub_private.research_projects(lead,created_at desc);
create table resourcehub_private.project_people (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references resourcehub_private.research_projects on delete cascade,
  address text not null check(address=lower(address) and length(address)<=254 and address ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  person uuid references public.profiles on delete cascade,
  capacity text not null check(capacity in ('collaborator','supervisor')),
  decision text not null default 'pending' check(decision in ('pending','accepted','declined','revoked')),
  decided_at timestamptz,
  unique(project_id,address)
);
create index project_recipient on resourcehub_private.project_people(address);
create index project_identity on resourcehub_private.project_people(person);
create table resourcehub_private.project_bookings (
  booking_id uuid primary key references public.bookings on delete cascade,
  project_id uuid not null references resourcehub_private.research_projects on delete cascade,
  linked_by uuid not null,
  linked_at timestamptz not null default now()
);
create index project_sessions on resourcehub_private.project_bookings(project_id);
create table resourcehub_private.project_costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references resourcehub_private.research_projects on delete cascade,
  label text not null check(length(trim(label)) between 3 and 160),
  amount numeric(12,2) not null check(amount<>0 and abs(amount)<'Infinity'),
  created_at timestamptz not null default now()
);
create index project_cost_history on resourcehub_private.project_costs(project_id,created_at);
-- Excludes PII, private evidence, reviewer notes, access codes and storage URLs.
create function resourcehub_private.project_statement(project uuid)
returns jsonb language sql stable set search_path='' as $$
  with sessions as (
    select b.id,r.name,b.starts_at,b.ends_at,b.status,b.booked_rate rate,
      case when b.status in ('pending','approved','in_use') then
        round(b.booked_rate*extract(epoch from b.ends_at-b.starts_at)/3600,2) end planned,
      case when b.status='completed' and h.checked_in_at>=h.checked_out_at then
        round(b.booked_rate*extract(epoch from h.checked_in_at-h.checked_out_at)/3600,2) end actual
    from resourcehub_private.project_bookings pb join public.bookings b on b.id=pb.booking_id
      join public.resources r on r.id=b.resource_id left join public.handover_records h on h.booking_id=b.id
    where pb.project_id=project
  )
  select jsonb_build_object('sessions',array(select to_jsonb(s) from sessions s order by starts_at desc),
    'costs',array(select to_jsonb(c)-'project_id' from resourcehub_private.project_costs c where project_id=project order by created_at desc),
    'planned',coalesce(sum(planned),0),'actual',coalesce(sum(actual),0),
    'adjustments',coalesce((select sum(amount) from resourcehub_private.project_costs where project_id=project),0),
    'unpriced',count(*) filter(where status='completed' and actual is null or status in ('pending','approved','in_use') and planned is null))
    from sessions
$$;

create function resourcehub_private.research_hub(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); address_now text;
  target uuid:=nullif(p_data->>'id','')::uuid;
  p resourcehub_private.research_projects;
  person resourcehub_private.project_people;
  profile jsonb; statement jsonb; chosen public.bookings;
  decision_name text:=p_data->>'decision'; amount numeric;
begin
  select lower(email) into address_now from auth.users where id=actor and email_confirmed_at is not null;
  if actor is null or address_now is null or not resourcehub_private.staff_assured(false) then
    raise exception 'Check your verified session.' using errcode='42501';
  end if;
  select to_jsonb(x)-'person' into profile from resourcehub_private.research_profiles x where x.person=actor;
  profile:=coalesce(profile,'{}');
  case p_action
  when 'profile' then
    insert into resourcehub_private.research_profiles as x values(actor,left(trim(p_data->>'affiliation'),160),
      nullif(upper(trim(p_data->>'orcid')),''),trim(p_data->>'experience'))
      on conflict on constraint research_profiles_pkey do update
        set affiliation=excluded.affiliation,orcid=excluded.orcid,experience=excluded.experience;
    return 'true';
  when 'create' then
    insert into resourcehub_private.research_projects(lead,name,proposal,budget,funding)
    values(actor,trim(p_data->>'name'),trim(p_data->>'proposal'),(p_data->>'budget')::numeric,trim(p_data->>'funding')) returning id into target;
    return to_jsonb(target);
  when 'respond' then
    select * into strict person from resourcehub_private.project_people where id=target and address=address_now and decision='pending' for update;
    if decision_name is null or decision_name not in ('accepted','declined') or exists(
        select from resourcehub_private.research_projects where id=person.project_id and lead=actor)
      then raise exception 'This invitation is unavailable.'; end if;
    if decision_name='accepted' and person.capacity='supervisor' and
      (not resourcehub_private.staff_assured(true) or not exists(
        select from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
        join public.institutions i on m.institution_id=i.id
        where m.user_id=actor and m.status='active' and mr.role in ('institution_admin','resource_owner') and i.is_active)) then
      raise exception 'Sponsorship requires a verified manager or campus administrator with MFA.';
    end if;
    update resourcehub_private.project_people set decision=decision_name,person=actor,decided_at=now() where id=target;
    return 'true';
  when 'budgets' then
    return to_jsonb(array(select jsonb_build_object('id',x.id,'name',x.name,
      'remaining',x.budget-(totals->>'actual')::numeric-(totals->>'planned')::numeric-(totals->>'adjustments')::numeric,
      'unpriced',totals->'unpriced') from resourcehub_private.research_projects x
      cross join lateral resourcehub_private.project_statement(x.id) totals
      where x.lead=actor or exists(select from resourcehub_private.project_people pp where pp.project_id=x.id and pp.person=actor and pp.decision='accepted')
      order by x.created_at desc));
  when 'mine' then
    return jsonb_build_object('profile',profile,
      'projects',array(select jsonb_build_object('id',x.id,'name',x.name,'lead',x.lead=actor) from resourcehub_private.research_projects x
        where x.lead=actor or exists(select from resourcehub_private.project_people pp where pp.project_id=x.id and pp.person=actor and pp.decision='accepted')
        order by x.created_at desc),
      'requests',array(select jsonb_build_object('id',pp.id,'capacity',pp.capacity,'name',x.name,'proposal',x.proposal,'from',u.display_name)
        from resourcehub_private.project_people pp join resourcehub_private.research_projects x on x.id=pp.project_id
        join public.profiles u on u.id=x.lead where pp.address=address_now and pp.decision='pending' and x.lead<>actor));
  when 'export' then
    insert into resourcehub_private.pilot_history(actor,action) values(actor,'privacy export');
    return jsonb_build_object('profile',profile,
      'decisions',array(select jsonb_build_object('application',h.application_id,'stage',h.stage,'date',h.changed_at,'note',h.note)
        from resourcehub_private.case_history h join resourcehub_private.access_applications a on a.id=h.application_id where a.user_id=actor),
      'team',array(select jsonb_build_object('project',team.name,'role',pp.capacity,'decision',pp.decision,'date',pp.decided_at)
        from resourcehub_private.project_people pp join resourcehub_private.research_projects team on team.id=pp.project_id where pp.person=actor),
      'projects',array(select to_jsonb(x)-'lead' from resourcehub_private.research_projects x where x.lead=actor),
      'sessions',array(select jsonb_build_object('booking',b.id,'rate',b.booked_rate,'access',b.access_kind,'project',pb.project_id)
        from public.bookings b left join resourcehub_private.project_bookings pb on pb.booking_id=b.id where b.requester_user_id=actor),
      'applications',array(select to_jsonb(a)-array['document_path','endorsed_by','user_id'] from resourcehub_private.access_applications a where a.user_id=actor));
  else null;
  end case;
  if p_action='prefill' and target is null then return profile; end if;
  select * into p from resourcehub_private.research_projects where id=target for update;
  if p.id is null or (p.lead<>actor and not exists(select from resourcehub_private.project_people pp where pp.project_id=p.id
    and pp.person=actor and pp.decision='accepted')) then raise exception 'Project unavailable.' using errcode='42501'; end if;
  if p_action='prefill' then return profile||jsonb_build_object('project',p.name,'proposal',p.proposal,'funding',p.funding); end if;
  statement:=resourcehub_private.project_statement(p.id);
  if p_action='statement' then
    insert into resourcehub_private.pilot_history(actor,action,target) values(actor,'statement export',target);
    return jsonb_build_object('name',p.name,'budget',p.budget)||statement;
  end if;
  if p_action='detail' then
    return (to_jsonb(p)-'lead')||statement||jsonb_build_object('lead',actor=p.lead,
      'people',array(select to_jsonb(pp)-array['person','project_id'] from resourcehub_private.project_people pp where pp.project_id=p.id and actor=p.lead),
      'choices',array(select jsonb_build_object('id',b.id,'name',r.name,'starts_at',b.starts_at,'status',b.status,'cost',
        round(b.booked_rate*extract(epoch from b.ends_at-b.starts_at)/3600,2)) from public.bookings b join public.resources r on r.id=b.resource_id
        where b.requester_user_id=actor and b.status not in ('cancelled','rejected') and not exists(select from resourcehub_private.project_bookings x where x.booking_id=b.id)
        order by b.starts_at desc limit 100),
      'applications',array(select jsonb_build_object('id',a.id,'name',r.name,'status',a.status) from resourcehub_private.access_applications a
        join public.resources r on r.id=a.resource_id where a.user_id=actor and a.details->>'project_id'=p.id::text));
  end if;
  if p_action='link' then
    if exists(select from resourcehub_private.project_bookings pb where pb.project_id=p.id and pb.booking_id=(p_data->>'booking')::uuid and pb.linked_by=actor) then return 'true'; end if;
    select * into strict chosen from public.bookings b where b.id=(p_data->>'booking')::uuid and b.requester_user_id=actor and b.status not in ('cancelled','rejected') for share;
    if (statement->>'planned')::numeric+(statement->>'actual')::numeric+(statement->>'adjustments')::numeric+
       coalesce(chosen.booked_rate*extract(epoch from chosen.ends_at-chosen.starts_at)/3600,0)>p.budget
       and (p_data->>'confirm') is distinct from 'yes' then raise exception 'Review the budget warning before linking this booking.'; end if;
    insert into resourcehub_private.project_bookings(booking_id,project_id,linked_by) values(chosen.id,p.id,actor);
    return 'true';
  end if;
  if actor<>p.lead then raise exception 'Only the project lead can change this.' using errcode='42501'; end if;
  case p_action
  when 'invite' then
    if lower(trim(p_data->>'email'))=address_now or (select count(*) from resourcehub_private.project_people where project_id=p.id)>=100
       then raise exception 'Check the recipient and team size.'; end if;
    insert into resourcehub_private.project_people(project_id,address,capacity)
    values(p.id,lower(trim(p_data->>'email')),p_data->>'capacity');
  when 'revoke' then
    update resourcehub_private.project_people set decision='revoked',decided_at=now() where project_id=p.id and id=(p_data->>'invite')::uuid and decision in ('pending','accepted');
    if not found then raise exception 'Invitation unavailable.'; end if;
  when 'cost' then
    amount:=(p_data->>'amount')::numeric;
    insert into resourcehub_private.project_costs(id,project_id,label,amount)
      values((p_data->>'key')::uuid,p.id,trim(p_data->>'label'),amount);
  when 'budget' then
    update resourcehub_private.research_projects set budget=(p_data->>'budget')::numeric where id=p.id;
  else raise exception 'Unknown project action.'; end case;
  return 'true';
end $$;

revoke all on function resourcehub_private.project_statement(uuid),resourcehub_private.research_hub(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.research_hub(text,jsonb) to authenticated;
create function public.research_hub(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' begin atomic
  select resourcehub_private.research_hub(p_action,p_data);
end;
revoke all on function public.research_hub(text,jsonb) from public,anon,service_role;
grant execute on function public.research_hub(text,jsonb) to authenticated;
create table resourcehub_private.pilot_operators (
  person uuid primary key references public.profiles on delete cascade,
  until_at timestamptz not null
);
create table resourcehub_private.review_delegations (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references public.institution_memberships on delete cascade,
  department text not null check(length(department) between 1 and 120),
  begins date not null, ends date not null check(ends between begins and begins+90),
  revoked_at timestamptz
);
create index review_members on resourcehub_private.review_delegations(member);
create table resourcehub_private.pilot_history (
  id bigint generated always as identity primary key, actor uuid not null,
  action text not null, target uuid, campus uuid, prior jsonb, result jsonb, reason text,
  recorded timestamptz not null default clock_timestamp()
);
create index pilot_by_campus on resourcehub_private.pilot_history(campus,recorded desc);
create table resourcehub_private.document_checks (
  object_id uuid primary key, generation text not null, clean boolean not null,
  scanned_at timestamptz not null default now(), held boolean not null default false
);
create table resourcehub_private.document_permissions (
  reviewer uuid, object_id uuid, expires timestamptz not null, primary key(reviewer,object_id)
);
alter table resourcehub_private.research_profiles enable row level security;
revoke all on resourcehub_private.research_profiles from public,anon,authenticated,service_role;
alter table resourcehub_private.research_projects enable row level security;
revoke all on resourcehub_private.research_projects from public,anon,authenticated,service_role;
alter table resourcehub_private.project_people enable row level security;
revoke all on resourcehub_private.project_people from public,anon,authenticated,service_role;
alter table resourcehub_private.project_bookings enable row level security;
revoke all on resourcehub_private.project_bookings from public,anon,authenticated,service_role;
alter table resourcehub_private.project_costs enable row level security;
revoke all on resourcehub_private.project_costs from public,anon,authenticated,service_role;
alter table resourcehub_private.pilot_operators enable row level security;
revoke all on resourcehub_private.pilot_operators from public,anon,authenticated,service_role;
alter table resourcehub_private.review_delegations enable row level security;
revoke all on resourcehub_private.review_delegations from public,anon,authenticated,service_role;
alter table resourcehub_private.pilot_history enable row level security;
revoke all on resourcehub_private.pilot_history from public,anon,authenticated,service_role;
alter table resourcehub_private.document_checks enable row level security;
revoke all on resourcehub_private.document_checks from public,anon,authenticated,service_role;
alter table resourcehub_private.document_permissions enable row level security;
revoke all on resourcehub_private.document_permissions from public,anon,authenticated,service_role;

-- Supabase Storage must match the exact generation scanned. An uploader
-- can remove their own unattached object without opening it to reviewers.
create or replace function resourcehub_private.access_file(path text, removal boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare a resourcehub_private.access_applications;
begin
  if auth.uid() is null then return false; end if;
  select * into a from resourcehub_private.access_applications where document_path=path;
  if split_part(path,'/',1)=auth.uid()::text then
    return a.id is null or (not removal and exists(select from storage.objects o
      join resourcehub_private.document_checks c on c.object_id=o.id where o.name=path and o.bucket_id='access-evidence'
      and c.clean and c.generation=coalesce(o.version,o.updated_at::text)));
  end if;
  return not removal and resourcehub_private.staff_assured(true) and a.status<>'withdrawn' and
    (resourcehub_private.is_institution_admin(a.home_id) or
     ((a.kind<>'visit' or a.endorsed_by is not null) and resourcehub_private.is_institution_admin(a.institution_id)))
    and exists(select from storage.objects o join resourcehub_private.document_checks c on c.object_id=o.id
      join resourcehub_private.document_permissions p on p.object_id=o.id
      where o.name=path and o.bucket_id='access-evidence' and c.clean
       and c.generation=coalesce(o.version,o.updated_at::text) and p.reviewer=auth.uid() and p.expires>now());
end $$;
create function resourcehub_private.scan_evidence(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_action='pending' then
    return to_jsonb(array(select jsonb_build_object('id',o.id,'path',o.name,'generation',coalesce(o.version,o.updated_at::text))
      from storage.objects o where bucket_id='access-evidence' and not exists(select from resourcehub_private.document_checks c
        where c.object_id=o.id and c.generation=coalesce(o.version,o.updated_at::text)) order by created_at limit 25));
  elsif p_action='verdict' and jsonb_typeof(p_data->'clean')='boolean' then
    insert into resourcehub_private.document_checks(object_id,generation,clean)
      select o.id,p_data->>'generation',(p_data->>'clean')::boolean from storage.objects o
      where bucket_id='access-evidence' and o.id=(p_data->>'id')::uuid and coalesce(o.version,o.updated_at::text)=p_data->>'generation'
      on conflict(object_id) do update set generation=excluded.generation,clean=excluded.clean,scanned_at=now();
    return to_jsonb(found);
  elsif p_action='retention' then
    -- Dry-run inventory only. Never remove evidence without the institution's authorization.
    return to_jsonb(array(select jsonb_build_object('id',o.id,'orphan',a.id is null,'created',o.created_at,'campus',a.institution_id)
      from storage.objects o left join resourcehub_private.access_applications a on a.document_path=o.name
      left join resourcehub_private.document_checks c on c.object_id=o.id
      where o.bucket_id='access-evidence' and not coalesce(c.held,false) and
       ((a.id is null and o.created_at<now()-interval '7 days') or
        (a.status in ('rejected','withdrawn','revoked','approved') and greatest(a.created_at::date,a.valid_until)<current_date-365
          and not exists(select from resourcehub_private.case_history h where h.application_id=a.id and h.changed_at>now()-interval '365 days')))
      order by o.created_at));
  end if;
  raise exception 'Invalid scanner operation.';
end $$;

create function resourcehub_private.pilot_admin(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); cid uuid:=(p_data->>'campus')::uuid; item uuid:=(p_data->>'id')::uuid;
  why text:=trim(p_data->>'reason'); domain_name text:=lower(trim(p_data->>'domain'));
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  a resourcehub_private.access_applications; d resourcehub_private.review_delegations;
  before_value jsonb; after_value jsonb; member_id uuid; obj uuid;
begin
  if actor is null or not resourcehub_private.staff_assured(true) then raise exception 'MFA required.' using errcode='42501'; end if;
  if p_action not in ('queue','readiness','assignments','document') and coalesce(length(why),0) not between 12 and 800 then
    raise exception 'Record a reason of 12 to 800 characters.'; end if;
  if p_action in ('queue','verify','reject','domain') then
    if not exists(select from resourcehub_private.pilot_operators where person=actor and until_at>now()) then
      raise exception 'Operator access required.' using errcode='42501'; end if;
    if p_action='queue' then
      return jsonb_build_object('applications',array(select jsonb_build_object('id',x.id,'email',x.email,'name',x.details->>'name',
        'domain',x.details->>'domain','website',x.details->>'website','duplicate',exists(select from public.institutions i
          left join resourcehub_private.campus_profiles c on c.institution_id=i.id where lower(trim(i.name))=lower(trim(x.details->>'name'))
          or c.domain=lower(x.details->>'domain')))
        from resourcehub_private.access_applications x where x.kind='institution' and x.status='pending' and x.user_id<>actor order by x.created_at),
        'unverified',array(select jsonb_build_object('id',i.id,'name',i.name,'contact',i.support_email) from public.institutions i
          left join resourcehub_private.campus_profiles c on c.institution_id=i.id where i.is_active and c.domain is null
          and not exists(select from public.institution_memberships m where m.user_id=actor and m.institution_id=i.id)),
        'delivery', (select jsonb_build_object('failures',count(*) filter(where status='failed'),
          'delayed',count(*) filter(where delivered_at is null and status in ('pending','processing') and created_at<now()-interval '5 minutes'))
          from public.notification_delivery_jobs where created_at>now()-interval '7 days'));
    end if;
    if p_action<>'reject' and (p_data->>'checked' is distinct from 'yes' or domain_name is null or domain_name !~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,}$') then
      raise exception 'Independently verify the registrar and university domain.'; end if;
    if p_action='domain' then
      cid:=item;
      if not exists(select from public.institutions i where i.id=cid and i.is_active) or
        exists(select from public.institution_memberships m where m.user_id=actor and m.institution_id=cid)
        then raise exception 'Independent operator required.'; end if;
      insert into resourcehub_private.campus_profiles as c(institution_id,domain) values(cid,domain_name)
        on conflict(institution_id) do update set domain=excluded.domain where c.domain is null;
      if not found then raise exception 'Domain already registered.'; end if;
    else
      select * into strict a from resourcehub_private.access_applications where id=item and kind='institution' and status='pending' for update;
      if a.user_id=actor then raise exception 'Independent operator required.'; end if;
      if p_action='verify' then
        perform pg_advisory_xact_lock(hashtext(lower(trim(a.details->>'name'))));
        if exists(select from public.institutions i where lower(trim(i.name))=lower(trim(a.details->>'name')))
          or coalesce(p_data->>'slug','') !~ '^[a-z0-9][a-z0-9-]{2,62}$' then raise exception 'Check for a duplicate campus or invalid slug.'; end if;
      end if;
      cid:=resourcehub_private.verify_university(item,case when p_action='verify' then domain_name end,p_data->>'slug',
        case when p_action='verify' then 'University verified.' else 'University verification declined. Contact support for review.' end);
    end if;
    after_value:=jsonb_build_object('domain',domain_name,'campus',cid);
  elsif p_action in ('assignments','recommend') then
    if p_action='assignments' then
      return to_jsonb(array(select distinct jsonb_build_object('id',x.id,'campus',i.name,'department',d1.department,'kind',x.kind,
        'name',p.display_name,'proposal',x.details->>'proposal','student',x.details->>'student_id')
        from resourcehub_private.review_delegations d1 join public.institution_memberships m on m.id=d1.member
        join public.institution_membership_roles r on r.membership_id=m.id and r.role in ('resource_owner','institution_admin')
        join resourcehub_private.access_applications x on x.institution_id=m.institution_id and lower(x.details->>'department')=lower(d1.department)
        join public.profiles p on p.id=x.user_id join public.institutions i on i.id=x.institution_id
        where m.user_id=actor and m.status='active' and i.is_active and today between d1.begins and d1.ends and d1.revoked_at is null
          and x.user_id<>actor and x.status='pending' and x.kind in ('student','researcher')));
    end if;
    select * into strict a from resourcehub_private.access_applications where id=item and status='pending' and kind in ('student','researcher') for update;
    if not exists(select from jsonb_array_elements(resourcehub_private.pilot_admin('assignments','{}')) x where x->>'id'=item::text)
       then raise exception 'Assignment unavailable.'; end if;
    cid:=a.institution_id;
    insert into resourcehub_private.access_events(application_id,institution_id,actor_id,action,note) values(item,cid,actor,'Department recommendation',why);
  else
    if resourcehub_private.is_institution_admin(cid) is not true then raise exception 'Campus administrator required.' using errcode='42501'; end if;
    case p_action
    when 'readiness' then
      return (select jsonb_build_object('name',i.name,'domain',c.domain,'contact',i.support_email,'days',i.review_days,'required',i.staff_mfa_required,
        'admins',(select count(distinct m.user_id) from public.institution_memberships m join public.institution_membership_roles r on r.membership_id=m.id
          where m.status='active' and m.institution_id=cid and r.role='institution_admin' and exists(select from auth.mfa_factors f where f.user_id=m.user_id and f.status='verified' and f.factor_type='totp')),
        'listed',(select count(*) from public.resources where institution_id=cid and listed and archived_at is null),
        'external',(select count(*) from public.resources r join resourcehub_private.equipment_access e on e.resource_id=r.id
          where institution_id=cid and listed and archived_at is null and not under_repair and e.mode='external'),
        'partners',(select count(*) from resourcehub_private.partnerships where cid in (from_id,to_id) and status='active'),
        'overdue',(select count(*) from resourcehub_private.access_applications x where x.institution_id=cid and (x.status='endorsed' or x.status='pending' and x.kind<>'visit')
          and x.created_at < now()-make_interval(days=>i.review_days)),
        'delegates',array(select jsonb_build_object('id',v.id,'name',p.display_name,'department',v.department,'begins',v.begins,'ends',v.ends)
          from resourcehub_private.review_delegations v join public.institution_memberships m on m.id=v.member join public.profiles p on p.id=m.user_id
          where m.institution_id=cid and v.revoked_at is null and v.ends>=today),
        'holds',array(select jsonb_build_object('id',x.id,'held',dc.held,'date',x.created_at,'kind',x.kind)
          from resourcehub_private.access_applications x join storage.objects o on o.name=x.document_path and o.bucket_id='access-evidence'
          join resourcehub_private.document_checks dc on dc.object_id=o.id where x.institution_id=cid and (x.kind<>'visit' or x.endorsed_by is not null)
          order by x.created_at desc))
        from public.institutions i left join resourcehub_private.campus_profiles c on c.institution_id=i.id where i.id=cid);
    when 'delegate' then
      select distinct m.id into strict member_id from public.institution_memberships m join auth.users u on u.id=m.user_id
        join public.institution_membership_roles r on r.membership_id=m.id where m.institution_id=cid and m.status='active' and
        r.role in ('resource_owner','institution_admin') and m.user_id<>actor and lower(u.email)=lower(trim(p_data->>'email')) and u.email_confirmed_at is not null;
      insert into resourcehub_private.review_delegations(member,department,begins,ends)
        values(member_id,trim(p_data->>'department'),(p_data->>'begins')::date,(p_data->>'ends')::date) returning * into d;
      item:=d.id; after_value:=to_jsonb(d);
    when 'revoke' then
      select v.* into strict d from resourcehub_private.review_delegations v join public.institution_memberships m on m.id=v.member
        where v.id=item and m.institution_id=cid and v.revoked_at is null for update of v;
      before_value:=to_jsonb(d);
      update resourcehub_private.review_delegations set revoked_at=now() where id=item returning * into d;
      after_value:=to_jsonb(d);
    when 'document','hold','release' then
      select * into strict a from resourcehub_private.access_applications where id=item and institution_id=cid and (kind<>'visit' or endorsed_by is not null or home_id=cid)
        or id=item and home_id=cid and p_action='document';
      select o.id into strict obj from storage.objects o join resourcehub_private.document_checks dc on dc.object_id=o.id
        where o.name=a.document_path and bucket_id='access-evidence' and dc.generation=coalesce(o.version,o.updated_at::text) and (p_action<>'document' or dc.clean);
      if p_action='document' then
        insert into resourcehub_private.document_permissions values(actor,obj,now()+interval '15 seconds')
          on conflict(reviewer,object_id) do update set expires=excluded.expires;
        if resourcehub_private.access_file(a.document_path,false) is not true then raise exception 'Review unavailable.'; end if;
      else
        update resourcehub_private.document_checks set held=p_action='hold' where object_id=obj and held<>(p_action='hold');
        if not found then raise exception 'Reload the hold list.'; end if;
        before_value:=to_jsonb(p_action='release'); after_value:=to_jsonb(p_action='hold');
      end if;
    else raise exception 'Unknown action.'; end case;
    insert into resourcehub_private.access_events(institution_id,actor_id,action,note) values(cid,actor,p_action,why);
  end if;
  insert into resourcehub_private.pilot_history(actor,action,target,campus,prior,result,reason)
    values(actor,p_action,item,cid,before_value,after_value,why);
  return 'true';
end $$;
create function public.pilot_admin(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' begin atomic
  select resourcehub_private.pilot_admin(p_action,p_data);
end;
revoke all on function public.pilot_admin(text,jsonb),resourcehub_private.pilot_admin(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pilot_admin(text,jsonb),resourcehub_private.pilot_admin(text,jsonb) to authenticated;
create function public.scan_evidence(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' begin atomic
  select resourcehub_private.scan_evidence(p_action,p_data);
end;
revoke all on function public.scan_evidence(text,jsonb),resourcehub_private.scan_evidence(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.scan_evidence(text,jsonb),resourcehub_private.scan_evidence(text,jsonb) to service_role;
