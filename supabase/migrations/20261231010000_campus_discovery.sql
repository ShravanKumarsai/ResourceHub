-- Administrators attest public facility details. A link invites an application,
-- never a role grant. Credentials and reviewer identities stay private.
create table resourcehub_private.campus_brand (
  institution_id uuid primary key references public.institutions on delete cascade,
  motto text not null check(length(motto)<=160),
  accent text not null check(accent in ('orange','blue','green','purple')),
  latitude numeric(9,6) check(latitude between -90 and 90),
  longitude numeric(9,6) check(longitude between -180 and 180),
  check ((latitude is null)=(longitude is null))
);
create table resourcehub_private.research_labs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions on delete cascade,
  department text not null check(length(department) between 1 and 120),
  name text not null check(length(name) between 1 and 120),
  services text not null check(length(services) between 1 and 800),
  operators text not null check(length(operators) between 1 and 240),
  instructions text not null check(length(instructions)<=800),
  certifications text not null check(length(certifications)<=300),
  verified_at timestamptz not null default now(),
  unique(institution_id,department,name)
);
create table resourcehub_private.research_capabilities (
  resource_id uuid primary key references public.resources on delete cascade,
  lab_id uuid not null references resourcehub_private.research_labs on delete cascade,
  method text not null check(length(method) between 1 and 240),
  samples text not null check(length(samples)<=300),
  resolution text not null check(length(resolution)<=200)
);
create index capabilities_lab_idx on resourcehub_private.research_capabilities(lab_id);
create table resourcehub_private.campus_invites (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions on delete cascade,
  email text not null check(length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  kind text not null check(kind in ('student','resource_owner')),
  digest bytea unique not null,
  expires_at timestamptz not null default now()+interval '7 days',
  used_at timestamptz, revoked_at timestamptz
);
create unique index campus_invites_pending on resourcehub_private.campus_invites(institution_id,email,kind)
  where used_at is null and revoked_at is null;
alter table resourcehub_private.campus_brand enable row level security;
alter table resourcehub_private.research_labs enable row level security;
alter table resourcehub_private.research_capabilities enable row level security;
alter table resourcehub_private.campus_invites enable row level security;
revoke all on resourcehub_private.campus_brand,resourcehub_private.research_labs,
 resourcehub_private.research_capabilities,resourcehub_private.campus_invites from public,anon,authenticated,service_role;

create function resourcehub_private.research_directory()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'brands',array(select to_jsonb(b) from resourcehub_private.campus_brand b
      join public.institutions i on i.id=b.institution_id and i.is_active),
    'labs',array(select to_jsonb(l) from resourcehub_private.research_labs l
      join public.institutions i on i.id=l.institution_id and i.is_active
      join resourcehub_private.campus_profiles p on p.institution_id=i.id and l.department=any(p.departments)
      order by l.department,l.name),
    'capabilities',array(select to_jsonb(c) from resourcehub_private.research_capabilities c
      join public.resources r on r.id=c.resource_id and r.listed and r.archived_at is null
      join public.institutions i on r.institution_id=i.id and i.is_active
      join resourcehub_private.research_labs l on l.id=c.lab_id and l.institution_id=i.id
      join resourcehub_private.campus_profiles p on p.institution_id=i.id and l.department=any(p.departments)))
$$;
create function public.research_directory()
returns jsonb language sql stable security invoker set search_path=''
begin atomic select resourcehub_private.research_directory(); end;
revoke all on function public.research_directory(),resourcehub_private.research_directory() from public,anon,authenticated,service_role;
grant execute on function public.research_directory(),resourcehub_private.research_directory() to anon,authenticated;

create function resourcehub_private.campus_setup(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); campus uuid:=(p_data->>'campus')::uuid;
  address text:=lower(trim(p_data->>'email')); item uuid:=(p_data->>'id')::uuid;
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  ticket resourcehub_private.campus_invites; student resourcehub_private.campus_roster;
  secret text; result jsonb:='true'; branch text:=trim(p_data->>'department');
begin
  if actor is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16384
      or resourcehub_private.staff_assured(false) is not true
    then raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action in ('inspect','accept') then
    select t.* into ticket from resourcehub_private.campus_invites t
      join auth.users u on u.id=actor and u.email_confirmed_at is not null and lower(u.email)=t.email
      join public.institutions i on i.id=t.institution_id and i.is_active
      where t.digest=sha256(convert_to(p_data->>'token','UTF8'))
        and t.expires_at>now() and t.used_at is null and t.revoked_at is null for update of t;
    if not found then raise exception 'Invitation unavailable.' using errcode='42501'; end if;
    campus:=ticket.institution_id;
    if ticket.kind='student' then
      select * into strict student from resourcehub_private.campus_roster where institution_id=campus
        and email=ticket.email and valid_until>=today for share;
    end if;
    if p_action='inspect' then
      return jsonb_build_object('campus',(select name from public.institutions where id=campus),'kind',ticket.kind,
        'expires',ticket.expires_at,'department',student.department,'until',student.valid_until,'student',student.student_id);
    end if;
    if ticket.kind='student' then
      perform resourcehub_private.submit_access(jsonb_build_object('kind','student','institution_id',campus,
        'valid_until',student.valid_until,'details',jsonb_build_object('student_id',student.student_id,
        'department',student.department,'year',trim(p_data->>'year'))));
    else
      insert into public.institution_memberships(institution_id,user_id,requested_role)
        values(campus,actor,'resource_owner')
        on conflict(institution_id,user_id) do nothing;
      if not found and not exists(select from public.institution_memberships where institution_id=campus
        and user_id=actor and requested_role='resource_owner' and status='pending')
        then raise exception 'Existing membership requires separate review.'; end if;
    end if;
    update resourcehub_private.campus_invites set used_at=now() where id=ticket.id;
    item:=ticket.id;
  else
    if resourcehub_private.staff_assured(true) is not true or resourcehub_private.is_institution_admin(campus) is not true
      or not exists(select from public.institutions where id=campus and is_active)
      then raise exception 'Verified administrator required.' using errcode='42501'; end if;
    case p_action
    when 'snapshot' then
      return jsonb_build_object(
        'managers',(select count(*) from public.institution_memberships m join public.institution_membership_roles g
          on g.membership_id=m.id and g.role='resource_owner' where m.institution_id=campus and m.status='active'),
        'invites',array(select jsonb_build_object('id',t.id,'email',t.email,'expires',t.expires_at,'kind',t.kind)
          from resourcehub_private.campus_invites t where t.institution_id=campus and t.expires_at>now()
          and t.revoked_at is null and t.used_at is null order by t.expires_at),
        'enrollment',array(select jsonb_build_object('email',coalesce(r.email,a.email),'department',coalesce(r.department,a.details->>'department'),'graduation',r.valid_until,
          'year',a.details->>'year','expires',a.valid_until) from resourcehub_private.campus_roster r
          full join (select * from resourcehub_private.access_applications where institution_id=campus and kind='student' and status='approved') a
            on r.institution_id=a.institution_id and r.email=a.email
          where coalesce(r.institution_id,a.institution_id)=campus order by least(r.valid_until,a.valid_until),r.email));
    when 'brand' then
      insert into resourcehub_private.campus_brand values(campus,trim(p_data->>'motto'),p_data->>'accent',
        nullif(p_data->>'latitude','')::numeric,nullif(p_data->>'longitude','')::numeric)
      on conflict(institution_id) do update set motto=excluded.motto,accent=excluded.accent,
        latitude=excluded.latitude,longitude=excluded.longitude;
    when 'lab' then
      if p_data->>'attest' is distinct from 'yes' or not exists(select from resourcehub_private.campus_profiles
        where institution_id=campus and branch=any(departments)) then raise exception 'Verify the laboratory details.'; end if;
      insert into resourcehub_private.research_labs as l(id,institution_id,department,name,services,operators,instructions,certifications)
      values(coalesce(item,gen_random_uuid()),campus,branch,trim(p_data->>'name'),trim(p_data->>'services'),
        trim(p_data->>'operators'),trim(p_data->>'instructions'),trim(p_data->>'certifications'))
      on conflict(id) do update set department=excluded.department,name=excluded.name,services=excluded.services,
        operators=excluded.operators,instructions=excluded.instructions,certifications=excluded.certifications,verified_at=now()
        where l.institution_id=campus returning id into strict item;
    when 'unpublish' then
      delete from resourcehub_private.research_labs where id=item and institution_id=campus;
      if not found then raise exception 'Unknown lab.'; end if;
    when 'equipment' then
      perform from public.resources where id=item and institution_id=campus and listed and archived_at is null for share;
      if not found then raise exception 'Unknown resource.'; end if;
      delete from resourcehub_private.research_capabilities where resource_id=item;
      if nullif(p_data->>'lab','') is not null then
        insert into resourcehub_private.research_capabilities(resource_id,lab_id,method,samples,resolution)
          select item,id,trim(p_data->>'method'),trim(p_data->>'samples'),trim(p_data->>'resolution')
          from resourcehub_private.research_labs where institution_id=campus and id=(p_data->>'lab')::uuid;
        if not found then raise exception 'Unknown lab.'; end if;
      end if;
    when 'invite' then
      if p_data->>'kind'='student' and not exists(select from resourcehub_private.campus_roster
        where institution_id=campus and email=address and valid_until>=today)
        then raise exception 'Active roster entry required.'; end if;
      secret:=gen_random_uuid()::text;
      update resourcehub_private.campus_invites set revoked_at=now() where institution_id=campus and email=address
        and kind=p_data->>'kind' and used_at is null and revoked_at is null;
      insert into resourcehub_private.campus_invites(institution_id,email,kind,digest)
        values(campus,address,p_data->>'kind',sha256(convert_to(secret,'UTF8'))) returning id into item;
      result:=jsonb_build_object('token',secret);
    when 'revoke' then
      update resourcehub_private.campus_invites set revoked_at=now() where institution_id=campus and id=item
        and used_at is null and revoked_at is null;
      if not found then raise exception 'Invitation unavailable.'; end if;
    else raise exception 'Unexpected action.';
    end case;
  end if;
  insert into resourcehub_private.access_events(institution_id,actor_id,action,note)
    values(campus,actor,'campus setup '||p_action,item::text);
  return result;
end $$;
create function public.campus_setup(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.campus_setup(p_action,p_data); end;
revoke all on function public.campus_setup(text,jsonb),resourcehub_private.campus_setup(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.campus_setup(text,jsonb),resourcehub_private.campus_setup(text,jsonb) to authenticated;
