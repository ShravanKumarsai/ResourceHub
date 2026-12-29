-- Institutional access. New sensitive data lives outside the Data API.
-- An approved visitor has a distinct role. A booking always needs a current
-- authorization for that exact resource, including requests made outside the UI.
alter table public.institution_membership_roles drop constraint institution_membership_roles_role_check,
  add constraint institution_membership_roles_role_check check(role in ('student','resource_owner','institution_admin','visitor'));

create table resourcehub_private.campus_profiles (
  institution_id uuid primary key references public.institutions on delete cascade,
  domain text unique check(domain=lower(domain) and domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,}$'),
  description text check(length(description)<=2000),
  city text check(length(city)<=120),
  website text check(length(website)<=400 and website ~ '^https://[^/[:space:]]+'),
  departments text[] not null default '{}' check(cardinality(departments)<=100)
);
create table resourcehub_private.campus_roster (
  institution_id uuid references public.institutions on delete cascade,
  email text check(length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  student_id text not null check(length(trim(student_id)) between 1 and 80),
  department text not null check(length(trim(department)) between 1 and 120),
  valid_until date not null,
  primary key(institution_id,email), unique(institution_id,student_id)
);
create table resourcehub_private.partnerships (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.institutions on delete cascade,
  to_id uuid not null references public.institutions on delete cascade check(to_id<>from_id),
  requested_by uuid not null,
  status text not null default 'pending' check(status in ('pending','active','rejected','revoked'))
);
create unique index partnership_pair on resourcehub_private.partnerships(least(from_id,to_id),greatest(from_id,to_id))
  where status in ('pending','active');
create table resourcehub_private.equipment_access (
  resource_id uuid primary key references public.resources on delete cascade,
  mode text not null check(mode in ('internal','external','partners','department','restricted')),
  department text check(length(department)<=120),
  visitor_rate numeric(10,2) check(visitor_rate>=0 and visitor_rate<'Infinity'),
  partner_rate numeric(10,2) check(partner_rate>=0 and partner_rate<'Infinity'),
  check(mode<>'department' or nullif(trim(department),'') is not null)
);
create table resourcehub_private.access_applications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('student','researcher','visit','institution')),
  user_id uuid not null references public.profiles on delete cascade,
  email text not null,
  institution_id uuid references public.institutions on delete cascade,
  home_id uuid references public.institutions on delete cascade,
  resource_id uuid references public.resources on delete cascade,
  created_at timestamptz not null default now(),
  valid_from date not null,
  valid_until date not null check(valid_until>=valid_from),
  details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<=20000),
  status text not null default 'pending' check(status in ('pending','endorsed','approved','rejected','revoked','withdrawn')),
  document_path text unique,
  note text check(length(note)<=2000),
  endorsed_by uuid,
  check((kind='visit')=(home_id is not null) and home_id<>institution_id),
  check((kind in ('researcher','visit'))=(resource_id is not null)),
  check(institution_id is not null or kind='institution')
);
create unique index campus_enrollment_id on resourcehub_private.access_applications(institution_id,(details->>'student_id'))
  where status='approved' and kind='student';
create index applications_host on resourcehub_private.access_applications(institution_id,created_at desc);
create index applications_home on resourcehub_private.access_applications(home_id,created_at desc) where home_id is not null;
create index applications_resource on resourcehub_private.access_applications(resource_id);
create index applications_identity on resourcehub_private.access_applications(user_id,institution_id,kind,status);
create unique index single_open_application on resourcehub_private.access_applications(user_id,kind,institution_id,resource_id)
  nulls not distinct where status in ('pending','endorsed');
create table resourcehub_private.access_events (
  id bigint generated always as identity primary key,
  application_id uuid, institution_id uuid, actor_id uuid, action text not null, note text,
  created_at timestamptz not null default now()
);
create index access_events_campus on resourcehub_private.access_events(institution_id, created_at desc);
revoke all on resourcehub_private.campus_profiles,resourcehub_private.campus_roster,
  resourcehub_private.partnerships,resourcehub_private.equipment_access,resourcehub_private.access_applications,
  resourcehub_private.access_events from public,anon,authenticated,service_role;
alter table public.bookings add column access_kind text, add column booked_rate numeric(10,2),
  add column access_application_id uuid;

-- Enrollment is evaluated against the exact identity approved by the college.
-- Preserve pre-migration members until they are enrolled in the new process.
create function resourcehub_private.enrolled(person uuid, campus uuid, through_date date)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.institution_memberships m
    join public.institution_membership_roles g on g.membership_id=m.id and g.role='student'
    join public.institutions i on m.institution_id=i.id and i.is_active
    where m.status='active' and m.user_id=person and m.institution_id=campus)
    and not exists(select 1 from (
      select a.status,a.valid_until from resourcehub_private.access_applications a
      where a.kind='student' and a.user_id=person and a.institution_id=campus and a.status in ('approved','revoked')
      order by (a.status='approved') desc,a.created_at desc,a.id desc limit 1
    ) last_review where last_review.status='revoked' or last_review.valid_until<through_date)
$$;
create function resourcehub_private.partnered(a uuid,b uuid)
returns boolean language sql stable set search_path='' as $$
  select a is not null and b is not null and exists(select 1 from resourcehub_private.partnerships p
    join public.institutions i on i.id=a and i.is_active
    where least(p.from_id,p.to_id)=least(a,b) and greatest(p.from_id,p.to_id)=greatest(a,b) and p.status='active')
$$;

-- All slot checks, including reschedules, use inclusive Indian calendar days.
create function resourcehub_private.access_quote(r public.resources, person uuid, slot_start timestamptz, slot_end timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  rule resourcehub_private.equipment_access;
  grant_row resourcehub_private.access_applications;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  last_day date := greatest(today, ((slot_end-interval '1 microsecond') at time zone 'Asia/Kolkata')::date);
  category text; price numeric:=r.hourly_rate;
begin
  select * into rule from resourcehub_private.equipment_access where resource_id=r.id;
  rule.mode:=coalesce(rule.mode,'internal');
  if person is not null and exists(select from public.institutions i where i.id=r.institution_id and i.is_active) then
    if rule.mode<>'restricted' and resourcehub_private.enrolled(person,r.institution_id,last_day) then
      select * into grant_row from resourcehub_private.access_applications a where user_id=person
        and institution_id=r.institution_id and kind='student' and status='approved'
        order by created_at desc,id desc limit 1;
      if rule.mode<>'department' or lower(grant_row.details->>'department')=lower(rule.department) then category:='student'; end if;
    elsif rule.mode in ('restricted','external','partners') and exists(
      select from public.institution_memberships m join public.institution_membership_roles mr on mr.membership_id=m.id
      where m.user_id=person and m.institution_id=r.institution_id and m.status='active' and mr.role='visitor'
    ) then
      select * into grant_row from resourcehub_private.access_applications a
        where a.user_id=person and a.institution_id=r.institution_id and a.resource_id=r.id and a.status='approved'
          and a.valid_until>=last_day and (slot_start is null or a.valid_from<=(slot_start at time zone 'Asia/Kolkata')::date)
          and (a.kind='researcher' and rule.mode<>'partners' or
            a.kind='visit' and rule.mode<>'restricted' and resourcehub_private.enrolled(person,a.home_id,last_day)
            and (rule.mode<>'partners' or resourcehub_private.partnered(a.home_id,r.institution_id)))
        order by valid_from,created_at desc limit 1;
      category:=grant_row.kind;
      if category is not null then
        price:=coalesce(case when resourcehub_private.partnered(grant_row.home_id,r.institution_id) then rule.partner_rate end,
          rule.visitor_rate,price);
      end if;
    end if;
  end if;
  return jsonb_build_object('allowed',category is not null,'kind',category,'hourly_rate',price,'mode',rule.mode,
    'department',rule.department,'visitor_rate',rule.visitor_rate,'partner_rate',rule.partner_rate,
    'valid_from',grant_row.valid_from,'valid_until',grant_row.valid_until,'application_id',grant_row.id);
end $$;

-- Access changes can block a handover. Never block return, cancellation, or
-- maintenance incident handling on an expired grant.
create function resourcehub_private.check_booking_access() returns trigger
language plpgsql security definer set search_path='' as $$
declare q jsonb; item public.resources;
begin
  if new.status not in ('pending','approved','in_use') then return new; end if;
  select * into strict item from public.resources where id=new.resource_id;
  q:=resourcehub_private.access_quote(item,new.requester_user_id,new.starts_at,new.ends_at);
  if (q->>'allowed')::boolean is not true or
    (new.status='in_use' and (q->>'valid_from')::date>(now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Institutional access does not cover this booking.' using errcode='42501';
  end if;
  if tg_op='INSERT' or new.starts_at<>old.starts_at or new.ends_at<>old.ends_at then
    new.access_kind:=q->>'kind'; new.booked_rate:=(q->>'hourly_rate')::numeric;
    new.access_application_id:=(q->>'application_id')::uuid;
  end if;
  return new;
end $$;
create trigger bookings_institutional_access before insert or update of starts_at,ends_at,status,resource_id on public.bookings
  for each row execute function resourcehub_private.check_booking_access();

-- Keep existing RPC signatures and their locks, limits and training checks.
-- Only the borrower workflows accept visitor credentials. The trigger above
-- checks the actual slot even for automated repair moves and series inserts.
do $patch$
declare f record; body text;
begin
 for f in select p.oid,p.proname from pg_proc p
 where p.pronamespace in ('public'::regnamespace,'resourcehub_private'::regnamespace)
 and p.proname in ('advance_queue','list_my_resource_waiting_list','repair_alternatives','create_resource_booking','get_resource_booking_availability','apply_repair_preferences',
   'finish_booking_move','booking_calendar_feed','equipment_operations','record_booking_condition_report',
   'booking_workspace','set_ranked_repair_preferences','has_active_resource_role')
 loop
   body:=pg_get_functiondef(f.oid);
   body:=regexp_replace(body,'\.role\s*=\s*''student''','.role in (''student'',''visitor'')','gi');
   if f.proname='advance_queue' then
     body:=replace(body,'and w.starts_at > moment','and w.starts_at > moment and (resourcehub_private.access_quote(r,w.requester_user_id,w.starts_at,w.ends_at)->>''allowed'')::boolean');
   elsif f.proname='get_resource_booking_availability' then
     body:=replace(body,'IF NOT v_active_student THEN','IF NOT v_active_student OR NOT (resourcehub_private.access_quote(v_resource,v_actor,p_starts_at,p_ends_at)->>''allowed'')::boolean THEN');
   elsif f.proname='repair_alternatives' then
     body:=replace(body,'r.hourly_rate::numeric','(resourcehub_private.access_quote(r,auth.uid(),b.starts_at,b.ends_at)->>''hourly_rate'')::numeric');
     body:=replace(body,'where b.id=p_booking_id','where (resourcehub_private.access_quote(r,auth.uid(),b.starts_at,b.ends_at)->>''allowed'')::boolean and b.id=p_booking_id');
   elsif f.proname='has_active_resource_role' then
     body:=replace(body,'g.role=p_role','(g.role=p_role or (p_role=''student'' and g.role=''visitor''))');
   elsif f.proname='booking_workspace' then
     body:=replace(body,'''resourceRate'',r.hourly_rate','''resourceRate'',coalesce(b.booked_rate,r.hourly_rate),''accessKind'',coalesce(b.access_kind,''student'')');
     body:=replace(body,'''requesterAffiliation'',''Institutional member''','''requesterAffiliation'',case b.access_kind when ''researcher'' then ''Researcher'' when ''visit'' then ''Visiting student'' else ''Institutional member'' end');
   elsif f.proname='set_ranked_repair_preferences' then
     body:=replace(body,'r.hourly_rate','(resourcehub_private.access_quote(r,auth.uid(),p_starts[1],p_ends[1])->>''hourly_rate'')::numeric');
   elsif f.proname='apply_repair_preferences' then
     body:=replace(body,'when r.hourly_rate>b.auto_move_rate then ''price''','');
     body:=replace(body,'when choice.a<=clock_timestamp()', $guard$when not (resourcehub_private.access_quote(r,b.requester_user_id,choice.a,choice.z)->>'allowed')::boolean then 'eligibility'
          when (resourcehub_private.access_quote(r,b.requester_user_id,choice.a,choice.z)->>'hourly_rate')::numeric>b.auto_move_rate then 'price'
          when choice.a<=clock_timestamp()$guard$);
   end if;
   if body<>pg_get_functiondef(f.oid) then execute body; end if;
 end loop;
end $patch$;

-- Direct membership requests are for managers. New student enrollment uses
-- the verified application route. Existing pending requests remain reviewable.
alter policy "Users can request their own institution membership" on public.institution_memberships
  with check (user_id=(select auth.uid()) and status='pending' and requested_role='resource_owner'
    and reviewed_at is null and reviewed_by is null and verified_at is null and verified_by is null
    and exists(select from public.institutions i where i.id=institution_memberships.institution_id and i.is_active));

create function resourcehub_private.roster_match(a resourcehub_private.access_applications)
returns boolean language sql stable set search_path='' as $$
  select exists(select from resourcehub_private.campus_roster e where e.institution_id=a.institution_id
    and e.email=a.email and e.student_id=a.details->>'student_id'
    and lower(e.department)=lower(a.details->>'department') and e.valid_until>=a.valid_until)
$$;
create function resourcehub_private.check_application(a resourcehub_private.access_applications)
returns void language plpgsql set search_path='' as $$
declare profile resourcehub_private.campus_profiles; mode_name text;
begin
  if not exists(select from auth.users where id=a.user_id and email_confirmed_at is not null and lower(email)=a.email)
    then raise exception 'Verify your current email before applying.'; end if;
  if a.kind='institution' then
    if coalesce(length(trim(a.details->>'name')),0) not between 2 and 200
      or coalesce(a.details->>'website','') !~ '^https://[^/[:space:]]+' or length(a.details->>'website')>400
      or lower(a.details->>'domain') is distinct from split_part(a.email,'@',2)
      then raise exception 'Provide a university name, HTTPS website and matching email domain.'; end if;
    return;
  end if;
  if not exists(select from public.institutions where id=a.institution_id and is_active)
    then raise exception 'Choose an active university.'; end if;
  if a.valid_until<(now() at time zone 'Asia/Kolkata')::date or a.valid_until<a.valid_from
    then raise exception 'Select a current or future access period.'; end if;
  if a.kind='student' then
    select * into profile from resourcehub_private.campus_profiles where institution_id=a.institution_id;
    if coalesce(length(trim(a.details->>'student_id')),0) not between 1 and 80
      or coalesce(length(trim(a.details->>'department')),0) not between 1 and 120
      or coalesce(length(trim(a.details->>'year')),0) not between 1 and 32
      or (cardinality(profile.departments)>0 and not (a.details->>'department'=any(profile.departments)))
      then raise exception 'Provide your enrollment ID, department and academic year.'; end if;
    if (profile.domain is not null and profile.domain<>split_part(a.email,'@',2)
      or exists(select from resourcehub_private.campus_roster where institution_id=a.institution_id and
        (email=a.email or student_id=a.details->>'student_id')))
      and not resourcehub_private.roster_match(a) then
      raise exception 'Use your university email or ask your college to verify your enrollment details and graduation date.';
    end if;
    return;
  end if;
  if coalesce(length(trim(a.details->>'project')),0) not between 3 and 160
    or coalesce(length(trim(a.details->>'proposal')),0) not between 20 and 4000
    then raise exception 'Include a project title and a proposal of 20 to 4000 characters.'; end if;
  select e.mode into mode_name from public.resources r join resourcehub_private.equipment_access e on e.resource_id=r.id
    where r.id=a.resource_id and r.institution_id=a.institution_id and r.listed and r.archived_at is null;
  if mode_name is null or not (mode_name='external' or mode_name='restricted' and a.kind='researcher'
       or mode_name='partners' and a.kind='visit' and resourcehub_private.partnered(a.home_id,a.institution_id)) then
    raise exception 'This equipment does not accept this type of application.';
  end if;
  if a.kind='visit' and (a.home_id=a.institution_id or not resourcehub_private.enrolled(a.user_id,a.home_id,a.valid_until))
    then raise exception 'Your home enrollment must cover your visit.'; end if;
end $$;

-- Private supporting files. Only the applicant and current reviewers at the
-- relevant institution may read an attachment. Submitted files are immutable.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('access-evidence','access-evidence',false,5242880,array['application/pdf']);
create function resourcehub_private.access_file(path text, removal boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare a resourcehub_private.access_applications;
begin
  if auth.uid() is null then return false; end if;
  select * into a from resourcehub_private.access_applications where document_path=path;
  if split_part(path,'/',1)=auth.uid()::text then return not removal or a.id is null; end if;
  return not removal and resourcehub_private.staff_assured(true) and
    (resourcehub_private.is_institution_admin(a.home_id) or
      (a.status<>'withdrawn' and (a.kind<>'visit' or a.endorsed_by is not null)
       and resourcehub_private.is_institution_admin(a.institution_id)));
end $$;
create policy access_upload on storage.objects for insert to authenticated with check (
  bucket_id='access-evidence' and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}\.pdf$'));
create policy access_read on storage.objects for select to authenticated using (
  bucket_id='access-evidence' and resourcehub_private.access_file(name,false));
create policy access_remove on storage.objects for delete to authenticated using (
  bucket_id='access-evidence' and resourcehub_private.access_file(name,true));

create function resourcehub_private.submit_access(d jsonb)
returns uuid language plpgsql set search_path='' as $$
declare a resourcehub_private.access_applications; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  a.kind:=d->>'kind'; a.user_id:=auth.uid(); a.details:=d->'details';
  perform pg_advisory_xact_lock(hashtextextended(a.user_id::text,0));
  if (select count(*) from resourcehub_private.access_applications where user_id=a.user_id
      and created_at>now()-interval '1 hour')>=25 then raise exception 'Too many applications. Try again later.'; end if;
  select lower(email) into strict a.email from auth.users where id=a.user_id;
  a.valid_from:=case when a.kind in ('institution','student') then today else (d->>'valid_from')::date end;
  a.valid_until:=case when a.kind='institution' then today+90 else (d->>'valid_until')::date end;
  if a.valid_from<today or a.valid_until>today+(case when a.kind='student' then interval '8 years' else interval '2 years' end)
    then raise exception 'Check the requested access dates.'; end if;
  if a.kind<>'institution' then a.institution_id:=(d->>'institution_id')::uuid; end if;
  if a.kind='visit' then a.home_id:=(d->>'home_id')::uuid; end if;
  if a.kind in ('visit','researcher') then a.resource_id:=(d->>'resource_id')::uuid; end if;
  a.document_path:=nullif(d->>'document_path','');
  if a.document_path is not null and (split_part(a.document_path,'/',1)<>a.user_id::text or
    not exists(select from storage.objects where bucket_id='access-evidence' and name=a.document_path for share))
    then raise exception 'Upload your supporting PDF before applying.'; end if;
  perform resourcehub_private.check_application(a);
  if a.kind in ('researcher','visit') and exists(
    select from resourcehub_private.access_applications x where x.user_id=a.user_id and x.resource_id=a.resource_id
    and x.status in ('pending','endorsed','approved') and x.valid_from<=a.valid_until and x.valid_until>=a.valid_from)
    then raise exception 'This equipment already has an overlapping application or grant.'; end if;
  if exists(select from resourcehub_private.access_applications existing where existing.user_id=a.user_id
      and existing.kind=a.kind and existing.institution_id is not distinct from a.institution_id
      and existing.resource_id is not distinct from a.resource_id and existing.status in ('pending','endorsed'))
    then raise exception 'An application is already awaiting review.'; end if;
  insert into resourcehub_private.access_applications(kind,user_id,email,institution_id,home_id,resource_id,
    valid_from,valid_until,details,document_path) values(a.kind,a.user_id,a.email,a.institution_id,a.home_id,a.resource_id,
    a.valid_from,a.valid_until,a.details,a.document_path) returning id into a.id;
  insert into resourcehub_private.access_events(application_id,institution_id,actor_id,action)
    values(a.id,coalesce(a.home_id,a.institution_id),a.user_id,'apply');
  return a.id;
end $$;

create function resourcehub_private.decide_access(target uuid, decision text, reason text)
returns void language plpgsql set search_path='' as $$
declare a resourcehub_private.access_applications; campus uuid; actor uuid:=auth.uid(); member uuid; result text;
begin
  select * into a from resourcehub_private.access_applications where id=target for update;
  if actor is null or a.id is null then raise exception 'Application unavailable.'; end if;
  campus:=case when a.kind='visit' and a.status='pending' then a.home_id else a.institution_id end;
  if decision='withdraw' and actor=a.user_id and a.status in ('pending','endorsed') then result:='withdrawn';
  else
    if actor=a.user_id or a.kind='institution' or not resourcehub_private.staff_assured(true)
      or not resourcehub_private.is_institution_admin(campus) then raise exception 'Verified independent administrator required.'; end if;
    if decision in ('reject','revoke') and nullif(trim(reason),'') is null then raise exception 'Include a reason.'; end if;
    if decision='reject' and a.status in ('pending','endorsed') then result:='rejected';
    elsif decision='revoke' and a.status='approved' then result:='revoked';
    elsif decision='endorse' and a.kind='visit' and a.status='pending' then
      perform resourcehub_private.check_application(a);
      a.endorsed_by:=actor; result:='endorsed';
    elsif decision='approve' and ((a.kind='visit' and a.status='endorsed' and a.endorsed_by<>actor)
      or (a.kind in ('researcher','student') and a.status='pending')) then
      perform resourcehub_private.check_application(a);
      perform pg_advisory_xact_lock(hashtextextended(a.user_id::text,0));
      -- A suspended or rejected membership must be resolved by campus governance.
      insert into public.institution_memberships as m(institution_id,user_id,status,verified_at,verified_by,reviewed_at,reviewed_by)
        values(campus,a.user_id,'active',now(),actor,now(),actor)
        on conflict(institution_id,user_id) do update set verified_at=now(),verified_by=actor
        where m.status='active' returning id into member;
      if member is null then raise exception 'Resolve the existing membership before approving.'; end if;
      insert into public.institution_membership_roles(membership_id,role,granted_by)
        values(member,case when a.kind='student' then 'student' else 'visitor' end,actor)
        on conflict do nothing;
      if a.kind='student' then
        update resourcehub_private.access_applications set status='revoked',note='Expired enrollment replaced.'
          where institution_id=campus and kind='student' and status='approved' and details->>'student_id'=a.details->>'student_id'
            and valid_until<a.valid_from;
        if exists(select from resourcehub_private.access_applications other where other.kind='student'
          and other.institution_id=campus and other.status='approved' and other.user_id<>a.user_id
          and other.details->>'student_id'=a.details->>'student_id' and other.valid_until>=a.valid_from)
          then raise exception 'This enrollment ID is already assigned.'; end if;
        update resourcehub_private.access_applications set status='revoked',note='Replaced by renewed enrollment.'
          where institution_id=campus and kind='student' and user_id=a.user_id and status='approved';
      end if;
      result:='approved';
    else raise exception 'This decision is unavailable.'; end if;
  end if;
  update resourcehub_private.access_applications set status=result,note=reason,endorsed_by=a.endorsed_by where id=target;
  insert into resourcehub_private.access_events(application_id,institution_id,actor_id,action,note)
    values(target,campus,actor,decision,reason);
  if result='revoked' and a.kind='student' then
    with invalidated as (
      update resourcehub_private.access_applications set status='revoked',note='Home enrollment was revoked.'
        where user_id=a.user_id and home_id=campus and kind='visit' and status in ('approved','endorsed','pending')
        returning id,institution_id
    ) insert into resourcehub_private.access_events(application_id,institution_id,actor_id,action,note)
        select id,institution_id,actor,'revoke','Home enrollment revoked' from invalidated;
  end if;
  if campus is not null and decision<>'withdraw' then
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(a.user_id,campus,'University access update','Your application was '||result||'. Review it in My applications.',
        jsonb_build_object('type','campus_access','url','/access'));
  end if;
end $$;

-- Applications to create an institution have no existing campus authority.
-- A platform operator must independently verify a university and its first
-- administrator. No client role can invoke this function or claim a domain.
create function resourcehub_private.verify_university(target uuid, verified_domain text, slug_value text, review_note text)
returns uuid language plpgsql set search_path='' as $$
declare a resourcehub_private.access_applications; member uuid; campus uuid;
begin
  select * into strict a from resourcehub_private.access_applications where id=target and kind='institution' and status='pending' for update;
  if nullif(trim(review_note),'') is null then raise exception 'Record the verification result.'; end if;
  if verified_domain is not null then
    perform resourcehub_private.check_application(a);
    if verified_domain<>lower(a.details->>'domain') then raise exception 'Domain mismatch.'; end if;
    insert into public.institutions(name,slug,staff_mfa_required) values(a.details->>'name',slug_value,true) returning id into campus;
    insert into resourcehub_private.campus_profiles(institution_id,domain,description,city,website)
      values(campus,verified_domain,a.details->>'description',a.details->>'city',a.details->>'website');
    insert into public.institution_memberships(institution_id,user_id,status,reviewed_at,verified_at)
      values(campus,a.user_id,'active',now(),now()) returning id into member;
    insert into public.institution_membership_roles(membership_id,role) values(member,'institution_admin');
  end if;
  update resourcehub_private.access_applications set institution_id=campus,note=review_note,
    status=case when campus is null then 'rejected' else 'approved' end where id=target;
  insert into resourcehub_private.access_events(application_id,institution_id,action,note)
    values(target,campus,case when campus is null then 'university rejected' else 'university verified' end,review_note);
  return campus;
end $$;

create function resourcehub_private.campus_mutation(op text,d jsonb)
returns void language plpgsql set search_path='' as $$
declare
  actor uuid:=auth.uid(); campus uuid:=(d->>'institution_id')::uuid;
  item public.resources; pair resourcehub_private.partnerships;
  choice text:=d->>'decision'; incoming uuid:=(d->>'to_id')::uuid;
begin
  if op='policy' then
    select * into strict item from public.resources where id=(d->>'resource_id')::uuid for update;
    campus:=item.institution_id;
    if item.owner_user_id is distinct from actor or not resourcehub_private.has_active_resource_role(campus,'resource_owner')
      then raise exception 'Only the equipment manager may edit this policy.'; end if;
    insert into resourcehub_private.equipment_access(resource_id,mode,department,visitor_rate,partner_rate)
      values(item.id,d->>'mode',case when d->>'mode'='department' then trim(d->>'department') end,
        (d->>'visitor_rate')::numeric,(d->>'partner_rate')::numeric)
      on conflict(resource_id) do update set mode=excluded.mode,department=excluded.department,
        visitor_rate=excluded.visitor_rate,partner_rate=excluded.partner_rate;
  else
    if op='partnership' then
      select * into strict pair from resourcehub_private.partnerships where id=(d->>'id')::uuid for update;
      campus:=case when choice='revoke' and resourcehub_private.is_institution_admin(pair.from_id) then pair.from_id else pair.to_id end;
    end if;
    if not resourcehub_private.staff_assured(true) or not resourcehub_private.is_institution_admin(campus)
      then raise exception 'Verified campus administrator required.'; end if;
    case op
    when 'roster' then
      if coalesce(jsonb_array_length(d->'rows'),0) not between 1 and 500 or
        exists(select from jsonb_array_elements(d->'rows') x where (x->>'valid_until')::date<(now() at time zone 'Asia/Kolkata')::date)
        then raise exception 'Check roster size and dates.'; end if;
      insert into resourcehub_private.campus_roster(institution_id,email,student_id,department,valid_until)
        select campus,lower(trim(x->>'email')),trim(x->>'student_id'),trim(x->>'department'),(x->>'valid_until')::date
          from jsonb_array_elements(d->'rows') x
        on conflict(institution_id,email) do update set student_id=excluded.student_id,department=excluded.department,valid_until=excluded.valid_until;
    when 'profile' then
      if exists(select from jsonb_array_elements_text(d->'departments') x where length(trim(x)) not between 1 and 120)
        then raise exception 'Check department names.'; end if;
      insert into resourcehub_private.campus_profiles(institution_id,description,city,website,departments)
        values(campus,d->>'description',d->>'city',nullif(d->>'website',''),array(select jsonb_array_elements_text(d->'departments')))
        on conflict(institution_id) do update set description=excluded.description,city=excluded.city,
          website=excluded.website,departments=excluded.departments;
    when 'partner' then
      if not exists(select from public.institutions where id=incoming and is_active) then raise exception 'Choose an active university.'; end if;
      insert into resourcehub_private.partnerships(from_id,to_id,requested_by) values(campus,incoming,actor);
    when 'partnership' then
      if pair.status='pending' and choice in ('approve','reject') and pair.requested_by<>actor then
        update resourcehub_private.partnerships set status=case choice when 'approve' then 'active' else 'rejected' end where id=pair.id;
      elsif pair.status='active' and choice='revoke' then update resourcehub_private.partnerships set status='revoked' where id=pair.id;
      else raise exception 'This partnership decision is unavailable.'; end if;
    else raise exception 'Unknown operation.'; end case;
  end if;
  insert into resourcehub_private.access_events(institution_id,actor_id,action,note)
    values(campus,actor,op,coalesce(choice,d->>'mode',incoming::text));
end $$;

create function resourcehub_private.access_dashboard(campus uuid, personal boolean)
returns jsonb language plpgsql stable set search_path='' as $$
declare actor uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Kolkata')::date; applications jsonb;
begin
  if not personal and (not resourcehub_private.staff_assured(true) or not resourcehub_private.is_institution_admin(campus))
    then raise exception 'Verified campus administrator required.'; end if;
  select coalesce(jsonb_agg((to_jsonb(a)-'endorsed_by')||jsonb_build_object(
    'display_name',p.display_name,'resource_name',r.name,
    'roster_match',case when personal then false else resourcehub_private.roster_match(a) end)
    order by a.created_at desc),'[]') into applications
  from resourcehub_private.access_applications a join public.profiles p on p.id=a.user_id
    left join public.resources r on r.id=a.resource_id
  where case when personal then a.user_id=actor else a.kind<>'institution' and
    (a.home_id=campus or (a.institution_id=campus and (a.kind<>'visit' or a.endorsed_by is not null))) end;
  if personal then
    return jsonb_build_object('applications',applications,'email',(select email from auth.users where id=actor),
      'homes',array(select jsonb_build_object('id',i.id,'name',i.name) from public.institutions i where i.is_active
        and resourcehub_private.enrolled(actor,i.id,today)));
  end if;
  return jsonb_build_object('applications',applications,
    'roster',array(select to_jsonb(x)-'institution_id' from resourcehub_private.campus_roster x where x.institution_id=campus order by email),
    'partnerships',array(select to_jsonb(x)-'requested_by' from resourcehub_private.partnerships x where campus in (x.from_id,x.to_id)),
    'events',array(select to_jsonb(x)-'actor_id' from resourcehub_private.access_events x where x.institution_id=campus order by x.created_at desc limit 200),
    'totals',array(select jsonb_build_object('kind',coalesce(b.access_kind,'student'),'count',count(*),
      'hours',round(sum(extract(epoch from b.ends_at-b.starts_at))/3600,1)) from public.bookings b
      where b.institution_id=campus and b.status in ('approved','in_use','completed') group by coalesce(b.access_kind,'student')),
    'affected',array(select jsonb_build_object('booking_id',b.id,'resource_id',b.resource_id,'starts_at',b.starts_at,'status',b.status)
      from public.bookings b join public.resources r on r.id=b.resource_id
      where b.institution_id=campus and b.status in ('pending','approved') and b.ends_at>now()
      and not (resourcehub_private.access_quote(r,b.requester_user_id,b.starts_at,b.ends_at)->>'allowed')::boolean order by b.starts_at));
end $$;

create function resourcehub_private.campus_access(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); item public.resources; policies jsonb; manager boolean:=p_action='owner';
begin
  if p_action='quote' then
    select r.* into strict item from public.resources r join public.institutions i on i.id=r.institution_id
      where r.id=(p_data->>'resource_id')::uuid and r.listed and r.archived_at is null and i.is_active;
    return resourcehub_private.access_quote(item,actor,null,null)-'application_id';
  end if;
  if p_action<>'directory' and actor is null then raise exception 'Sign in to continue.'; end if;
  if p_action in ('directory','owner') then
    select coalesce(jsonb_agg(jsonb_build_object('resource_id',r.id,'institution_id',r.institution_id,
      'mode',coalesce(e.mode,'internal'),'department',e.department,'partner_rate',e.partner_rate,'visitor_rate',e.visitor_rate)),'[]')
      into policies from public.resources r join public.institutions i on i.id=r.institution_id
      left join resourcehub_private.equipment_access e on e.resource_id=r.id
      where i.is_active and r.archived_at is null and case when manager then
        r.owner_user_id=actor and resourcehub_private.has_active_resource_role(i.id,'resource_owner') else r.listed end;
    if not manager then
      return jsonb_build_object('policies',policies,'institutions',array(
        select jsonb_build_object('id',i.id,'name',i.name,'slug',i.slug,'support_email',i.support_email,
          'review_days',i.review_days,'domain',c.domain,'description',c.description,'city',c.city,'website',c.website,
          'departments',coalesce(c.departments,'{}'),'partners',array(select case when x.from_id=i.id then x.to_id else x.from_id end
            from resourcehub_private.partnerships x where i.id in (x.from_id,x.to_id) and x.status='active'),
          'resource_count',(select count(*) from public.resources r where r.institution_id=i.id and r.listed and r.archived_at is null))
        from public.institutions i left join resourcehub_private.campus_profiles c on c.institution_id=i.id
        where i.is_active order by i.name));
    end if;
    return (with scoped as materialized (
      select b.*,coalesce(b.access_kind,'student') kind,coalesce(b.booked_rate,r.hourly_rate) price
      from public.bookings b join public.resources r on r.id=b.resource_id
      where r.owner_user_id=actor and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner')
    ) select jsonb_build_object('policies',policies,
      'bookings',array(select jsonb_build_object('booking_id',b.id,'kind',b.kind,'hourly_rate',b.price,'project',a.details->>'project')
        from scoped b left join resourcehub_private.access_applications a on a.id=b.access_application_id
        order by b.created_at desc limit 250),
      'totals',array(select jsonb_build_object('resource_id',resource_id,'kind',kind,'count',count(*),
        'hours',round(sum(extract(epoch from ends_at-starts_at))/3600,1)) from scoped
        where status in ('approved','in_use','completed') group by resource_id,kind)));
  end if;
  if actor is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid request.'; end if;
  case p_action
    when 'mine' then return resourcehub_private.access_dashboard(null,true);
    when 'admin' then return resourcehub_private.access_dashboard((p_data->>'institution_id')::uuid,false);
    when 'apply' then
      if exists(select from jsonb_each(p_data->'details') x where jsonb_typeof(x.value)<>'string')
        then raise exception 'Use text fields in your application.'; end if;
      return to_jsonb(resourcehub_private.submit_access(p_data));
    when 'review' then perform resourcehub_private.decide_access((p_data->>'id')::uuid,p_data->>'decision',p_data->>'note');
    when 'withdraw' then perform resourcehub_private.decide_access((p_data->>'id')::uuid,'withdraw',null);
    else perform resourcehub_private.campus_mutation(p_action,p_data);
  end case;
  return 'true'::jsonb;
end $$;

alter table resourcehub_private.access_applications enable row level security;
alter table resourcehub_private.campus_profiles enable row level security;
alter table resourcehub_private.campus_roster enable row level security;
alter table resourcehub_private.partnerships enable row level security;
alter table resourcehub_private.access_events enable row level security;
alter table resourcehub_private.equipment_access enable row level security;
revoke all on function resourcehub_private.campus_access(text,jsonb),
  resourcehub_private.check_booking_access(),resourcehub_private.enrolled(uuid,uuid,date),
  resourcehub_private.partnered(uuid,uuid),resourcehub_private.access_quote(public.resources,uuid,timestamptz,timestamptz),
  resourcehub_private.roster_match(resourcehub_private.access_applications),
  resourcehub_private.check_application(resourcehub_private.access_applications),
  resourcehub_private.access_file(text,boolean),resourcehub_private.submit_access(jsonb),
  resourcehub_private.decide_access(uuid,text,text),resourcehub_private.verify_university(uuid,text,text,text),
  resourcehub_private.campus_mutation(text,jsonb),resourcehub_private.access_dashboard(uuid,boolean)
  from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.access_file(text,boolean) to authenticated;
grant execute on function resourcehub_private.campus_access(text,jsonb) to anon,authenticated;

create function public.campus_access(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
  select resourcehub_private.campus_access(p_action,p_data);
end;
revoke all on function public.campus_access(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.campus_access(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
