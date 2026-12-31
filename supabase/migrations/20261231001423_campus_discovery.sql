-- Verified campus branding and lab descriptions. The Data API exposes no underlying tables.
alter table resourcehub_private.campus_profiles
  add column mark text check(mark ~ '^[A-Z0-9]{2,8}$'),
  add column accent text not null default 'orange' check(accent in ('orange','teal','blue','rose')),
  add column latitude numeric(8,5) check(latitude between -90 and 90),
  add column longitude numeric(8,5) check(longitude between -180 and 180),
  add constraint campus_pin_pair check((latitude is null)=(longitude is null));

alter table resourcehub_private.campus_roster add column academic_year smallint check(academic_year between 1 and 12);

create table resourcehub_private.campus_labs (
  resource_id uuid primary key references public.resources on delete cascade,
  institution_id uuid not null references public.institutions on delete cascade,
  department text not null check(length(department) between 1 and 120),
  lab text not null check(length(lab) between 1 and 120),
  methods text not null check(length(methods)<=240),
  samples text not null check(length(samples)<=240),
  precision_note text not null check(length(precision_note)<=120)
);
create index campus_labs_campus on resourcehub_private.campus_labs(institution_id);
create table resourcehub_private.campus_invites (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions on delete cascade,
  email text not null check(length(email)<=254 and email ~ '^[^[:space:]@,]+@[^[:space:]@,]+[.][^[:space:]@,]+$'),
  kind text not null check(kind in ('student','resource_owner')),
  expires_at timestamptz not null default now()+interval '72 hours',
  used_at timestamptz, revoked_at timestamptz
);
create unique index campus_invites_pending on resourcehub_private.campus_invites(institution_id,email,kind)
  where used_at is null and revoked_at is null;
alter table resourcehub_private.campus_labs enable row level security;
alter table resourcehub_private.campus_invites enable row level security;
revoke all on resourcehub_private.campus_labs, resourcehub_private.campus_invites
  from public,anon,authenticated,service_role;

create function resourcehub_private.campus_setup(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  campus uuid:=(p_data->>'institution_id')::uuid;
  dest text:=lower(trim(p_data->>'email'));
  item uuid:=(p_data->>'resource_id')::uuid;
  invitation resourcehub_private.campus_invites;
  profile resourcehub_private.campus_profiles;
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  result jsonb:='true';
begin
  if p_action='public' then
    return jsonb_build_object(
      'profiles', array(select jsonb_build_object('institution_id',c.institution_id,'mark',c.mark,
        'accent',c.accent,'latitude',c.latitude,'longitude',c.longitude)
        from resourcehub_private.campus_profiles c join public.institutions i on i.id=c.institution_id
        where i.is_active and c.domain is not null and (campus is null or c.institution_id=campus)),
      'labs', array(select to_jsonb(l) from resourcehub_private.campus_labs l
        join public.resources r on r.id=l.resource_id and r.institution_id=l.institution_id
        join public.institutions i on i.id=l.institution_id
        join resourcehub_private.campus_profiles c on c.institution_id=i.id
        where i.is_active and c.domain is not null and l.department=any(c.departments)
          and r.listed and r.archived_at is null and (campus is null or i.id=campus)));
  end if;
  if actor is null or jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'Sign in first.' using errcode='42501';
  end if;
  if p_action='accept' then
    select v.* into invitation from resourcehub_private.campus_invites v
      join public.institutions i on i.id=v.institution_id and i.is_active
      join resourcehub_private.campus_profiles c on c.institution_id=i.id and c.domain is not null
      join auth.users u on u.id=actor and lower(u.email)=v.email and u.email_confirmed_at is not null
      where v.id=(p_data->>'id')::uuid and v.expires_at>clock_timestamp()
        and v.revoked_at is null and v.used_at is null for update of v;
    if not found then raise exception 'Invitation unavailable.' using errcode='42501'; end if;
    campus:=invitation.institution_id;
    if invitation.kind='resource_owner' then
      -- The normal independent review queue owns all role grants.
      insert into public.institution_memberships(institution_id,user_id,status,requested_role)
        values(campus,actor,'pending','resource_owner');
    end if;
    update resourcehub_private.campus_invites set used_at=now() where id=invitation.id;
    result:=jsonb_build_object('kind',invitation.kind,'institution_id',campus);
  else
    if resourcehub_private.staff_assured(true) is not true
      or resourcehub_private.is_institution_admin(campus) is not true then
      raise exception 'Verified campus administrator required.' using errcode='42501';
    end if;
    select c.* into profile from resourcehub_private.campus_profiles c join public.institutions i on i.id=c.institution_id
      where i.id=campus and i.is_active and c.domain is not null for update of c;
    if not found then raise exception 'Verify the university domain first.' using errcode='42501'; end if;
    case p_action
    when 'admin' then
      return jsonb_build_object(
        'roster_count',(select count(*) from resourcehub_private.campus_roster where institution_id=campus),
        'renewals',array(select jsonb_build_object('email',email,'academic_year',academic_year,'valid_until',valid_until)
          from resourcehub_private.campus_roster where institution_id=campus and valid_until<=today+30
          order by valid_until,email limit 50),
        'invites',array(select jsonb_build_object('id',id,'kind',kind,'email',email,'expires_at',expires_at)
          from resourcehub_private.campus_invites where institution_id=campus and expires_at>now()
            and used_at is null and revoked_at is null order by expires_at desc limit 100));
    when 'brand' then
      update resourcehub_private.campus_profiles set mark=nullif(upper(trim(p_data->>'mark')),''),
        accent=p_data->>'accent',latitude=nullif(p_data->>'latitude','')::numeric,
        longitude=nullif(p_data->>'longitude','')::numeric where institution_id=campus;
    when 'lab' then
      if not exists(select from public.resources where id=item and institution_id=campus and listed
        and archived_at is null for share) or (p_data->>'department'=any(profile.departments)) is not true
      then raise exception 'Choose a published department and instrument.'; end if;
      insert into resourcehub_private.campus_labs(resource_id,institution_id,department,lab,methods,samples,precision_note)
        values(item,campus,p_data->>'department',trim(p_data->>'lab'),trim(p_data->>'methods'),
          trim(p_data->>'samples'),trim(p_data->>'precision_note'))
        on conflict(resource_id) do update set institution_id=excluded.institution_id,
          department=excluded.department,lab=excluded.lab,methods=excluded.methods,
          samples=excluded.samples,precision_note=excluded.precision_note;
    when 'unassign' then
      delete from resourcehub_private.campus_labs where institution_id=campus and resource_id=item;
      if not found then raise exception 'Assignment no longer exists.'; end if;
    when 'roster' then
      if exists(select from jsonb_array_elements(p_data->'rows') x where cardinality(profile.departments)>0
        and not (trim(x->>'department')=any(profile.departments))) then raise exception 'Unknown department.'; end if;
      perform resourcehub_private.campus_mutation('roster',p_data);
      update resourcehub_private.campus_roster e set academic_year=(x->>'academic_year')::smallint
        from jsonb_array_elements(p_data->'rows') x where e.institution_id=campus and e.email=lower(trim(x->>'email'))
        and x ? 'academic_year';
      return 'true'::jsonb;
    when 'invite' then
      update resourcehub_private.campus_invites set revoked_at=now() where institution_id=campus and email=dest
        and kind=p_data->>'kind' and used_at is null and revoked_at is null;
      insert into resourcehub_private.campus_invites(institution_id,email,kind)
        values(campus,dest,p_data->>'kind') returning to_jsonb(id) into result;
    when 'revoke' then
      update resourcehub_private.campus_invites set revoked_at=now()
        where institution_id=campus and id=(p_data->>'id')::uuid and used_at is null and revoked_at is null;
      if not found then raise exception 'Invitation unavailable.'; end if;
    else raise exception 'Unknown campus action.';
    end case;
  end if;
  insert into resourcehub_private.access_events(institution_id,actor_id,action)
    values(campus,actor,'campus setup: '||p_action);
  return result;
end $$;

create function public.campus_setup(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.campus_setup(p_action,p_data); end;
revoke all on function public.campus_setup(text,jsonb),resourcehub_private.campus_setup(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.campus_setup(text,jsonb),resourcehub_private.campus_setup(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
