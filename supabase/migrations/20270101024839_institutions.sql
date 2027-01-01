-- Campus authentication is discovery only. The identity provider cannot grant
-- ResourceHub roles. Supabase owns provider configuration and certificate trust.
create function resourcehub_private.campus_sso(p_domain text,p_provider text)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select from resourcehub_private.campus_profiles c
    join public.institutions i on i.id=c.institution_id and i.is_active
    join auth.sso_domains d on lower(d.domain)=c.domain
    join auth.sso_providers p on p.id=d.sso_provider_id
    where c.domain=lower(trim(p_domain)) and length(p_domain)<=253
      and coalesce((to_jsonb(p)->>'disabled')::boolean,false) is false
      and (p_provider is null or p_provider='sso:'||p.id::text)
  )
$$;
create function public.campus_sso(p_domain text,p_provider text default null)
returns boolean language sql stable security invoker set search_path=''
begin atomic select resourcehub_private.campus_sso(p_domain,p_provider); end;
revoke all on function public.campus_sso(text,text),resourcehub_private.campus_sso(text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.campus_sso(text,text),resourcehub_private.campus_sso(text,text) to anon,authenticated;

-- Rule changes only affect new approvals and future extensions. Keep the
-- enrollment reference and previous/new validity in the existing access log.
create table resourcehub_private.department_policy (
  institution_id uuid references public.institutions on delete cascade,
  department text check(length(department) between 1 and 120),
  max_days integer not null check(max_days between 1 and 1826),
  require_roster boolean not null default false,
  primary key(institution_id,department)
);
alter table resourcehub_private.department_policy enable row level security;
revoke all on resourcehub_private.department_policy from public,anon,authenticated,service_role;

create function resourcehub_private.check_department_grant()
returns trigger language plpgsql set search_path='' as $$
declare policy resourcehub_private.department_policy; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if new.kind<>'student' or new.status<>'approved' then return new; end if;
  select * into policy from resourcehub_private.department_policy p
    where p.institution_id=new.institution_id and p.department=new.details->>'department' for share;
  if found then
    if new.valid_until>=today+policy.max_days then raise exception 'Exceeds department approval period.'; end if;
    if policy.require_roster and resourcehub_private.roster_match(new) is not true
      then raise exception 'Department requires a matching enrollment roster.'; end if;
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.check_department_grant() from public,anon,authenticated,service_role;
create trigger check_department_grant before insert or update of status,valid_until,details
  on resourcehub_private.access_applications for each row execute function resourcehub_private.check_department_grant();

create function resourcehub_private.semester(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  campus uuid:=(p_data->>'institution_id')::uuid;
  actor uuid:=auth.uid();
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  dept text:=p_data->>'department';
  profile resourcehub_private.campus_profiles;
  record_row resourcehub_private.campus_roster;
  a resourcehub_private.access_applications;
  selected jsonb;
  new_end date;
  affected integer:=0;
  reason text;
begin
  if actor is null or resourcehub_private.staff_assured(true) is not true
    or resourcehub_private.is_institution_admin(campus) is not true then
    raise exception 'Verified campus administrator required.' using errcode='42501';
  end if;
  select c.* into profile from resourcehub_private.campus_profiles c join public.institutions i on i.id=c.institution_id
    where c.institution_id=campus and c.domain is not null and i.is_active for share of c;
  if not found then raise exception 'A verified campus is required.' using errcode='42501'; end if;
  if p_action='read' then
    return jsonb_build_object('sso',resourcehub_private.campus_sso(profile.domain,null),
      'policies',array(select to_jsonb(p)-'institution_id' from resourcehub_private.department_policy p
        where p.institution_id=campus order by p.department),
      'history',array(select jsonb_build_object('action',e.action,'at',e.created_at,'note',e.note)
        from resourcehub_private.access_events e where e.institution_id=campus and e.action like 'Semester %'
        order by e.id desc limit 10));
  end if;
  if (dept=any(profile.departments)) is not true then raise exception 'Choose a current department.'; end if;
  if p_action='policy' then
    if p_data->>'max_days'='' then
      delete from resourcehub_private.department_policy where institution_id=campus and department=dept;
      reason:=dept||' · campus defaults';
    else
      insert into resourcehub_private.department_policy(institution_id,department,max_days,require_roster)
        values(campus,dept,(p_data->>'max_days')::integer,(p_data->>'require_roster')::boolean)
        on conflict(institution_id,department) do update set max_days=excluded.max_days,require_roster=excluded.require_roster;
      reason:=dept||' · '||(p_data->>'max_days')::integer||' days · roster required '||(p_data->>'require_roster')::boolean;
    end if;
    insert into resourcehub_private.access_events(institution_id,actor_id,action,note)
      values(campus,actor,'Semester policy',reason);
    return 'true';
  end if;
  if p_action='preview' then
    if length(p_data->>'q')>254 then raise exception 'Shorten your search.'; end if;
    return to_jsonb(array(
      select jsonb_build_object('id',x.id,'email',x.email,'student_id',r.student_id,'year',r.academic_year,
        'expires',x.valid_until,'roster',r.valid_until,
        'busy',exists(select from public.bookings b where b.requester_user_id=x.user_id
          and (b.institution_id=campus or b.access_application_id in
            (select v.id from resourcehub_private.access_applications v where v.home_id=campus and v.user_id=x.user_id))
          and (b.status='in_use' or b.status in ('approved','pending') and b.ends_at>now())))
      from resourcehub_private.access_applications x join resourcehub_private.campus_roster r
        on r.institution_id=x.institution_id and r.email=x.email and r.student_id=x.details->>'student_id'
      where x.institution_id=campus and x.kind='student' and x.status='approved' and x.user_id<>actor
        and x.details->>'department'=dept and r.department=dept
        and (nullif(trim(p_data->>'q'),'') is null or
          strpos(lower(r.email||' '||r.student_id),lower(trim(p_data->>'q')))>0)
      order by x.valid_until,r.email limit 101));
  end if;
  if p_action is null or p_action not in ('renew','graduate') or jsonb_typeof(p_data->'rows') is distinct from 'array'
    or jsonb_array_length(p_data->'rows') not between 1 and 100
    or (p_data->>'confirm') is distinct from p_action then raise exception 'Check your selection and confirm.'; end if;
  if p_action='renew' then
    new_end:=(p_data->>'until')::date;
    if new_end is null or new_end not between today+1 and today+365 then raise exception 'Choose a date within a year.'; end if;
  end if;
  for selected in select value from jsonb_array_elements(p_data->'rows') order by value->>'id' loop
    select * into a from resourcehub_private.access_applications where id=(selected->>'id')::uuid
      and institution_id=campus and kind='student' and status='approved' and user_id<>actor
      and details->>'department'=dept and valid_until=(selected->>'expires')::date for update;
    if not found then raise exception 'Enrollment changed. Preview the list again.'; end if;
    perform pg_advisory_xact_lock(hashtextextended(a.user_id::text,0));
    select * into record_row from resourcehub_private.campus_roster where institution_id=campus
      and department=dept and email=a.email and student_id=a.details->>'student_id'
      and valid_until=(selected->>'roster')::date for update;
    if not found or exists(select from resourcehub_private.access_applications x where x.institution_id=campus
      and x.user_id=a.user_id and x.kind='student' and x.status in ('pending','correction'))
    then raise exception 'Review pending applications or changes to the roster first.'; end if;
    if p_action='graduate' then
      if exists(select from public.bookings b where b.requester_user_id=a.user_id
        and (b.institution_id=campus or b.access_application_id in
          (select v.id from resourcehub_private.access_applications v where v.home_id=campus and v.user_id=a.user_id))
        and (b.status='in_use' or b.status in ('approved','pending') and b.ends_at>now()))
      then raise exception 'Resolve open bookings before graduation.'; end if;
      perform resourcehub_private.decide_access(a.id,'revoke','Graduated from '||dept||'.');
      delete from resourcehub_private.campus_roster where institution_id=campus and email=a.email;
      reason:=dept||' · ended '||today;
    else
      if new_end<=a.valid_until or not exists(select from public.institution_memberships m
        join public.institution_membership_roles g on g.membership_id=m.id and g.role='student'
        where m.user_id=a.user_id and m.institution_id=campus and m.status='active')
      then raise exception 'Only extend an existing active membership.'; end if;
      -- The registrar's verified roster bounds any bulk extension.
      if new_end>record_row.valid_until then raise exception 'Update the verified roster before extending beyond its end date.'; end if;
      reason:=dept||' · '||a.valid_until||' → '||new_end;
      a.valid_until:=new_end;
      perform resourcehub_private.check_application(a);
      update resourcehub_private.access_applications set valid_until=new_end where id=a.id;
      insert into public.notifications(recipient_id,institution_id,title,body,details)
        values(a.user_id,campus,'Enrollment renewed','Student access renewed through '||new_end||' IST.',
          jsonb_build_object('type','campus_access','applicationId',a.id,'url','/access?case='||a.id::text));
    end if;
    insert into resourcehub_private.access_events(application_id,institution_id,actor_id,action,note)
      values(a.id,campus,actor,'Semester '||p_action,reason);
    affected:=affected+1;
  end loop;
  return to_jsonb(affected);
end $$;
create function public.semester(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.semester(p_action,p_data); end;
revoke all on function public.semester(text,jsonb),resourcehub_private.semester(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.semester(text,jsonb),resourcehub_private.semester(text,jsonb) to authenticated;
notify pgrst,'reload schema';
