-- Applicant-only drafts are separate from submitted cases. Membership, dates and
-- destinations are checked fresh on every submission. No draft grants access.
create table resourcehub_private.case_drafts (
  user_id uuid references public.profiles on delete cascade,
  kind text check(kind in ('institution','student','researcher','visit')),
  draft jsonb not null check(octet_length(draft::text)<=24000),
  updated_at timestamptz not null default now(),
  primary key(user_id,kind)
);
create table resourcehub_private.case_history (
  id bigint generated always as identity primary key,
  application_id uuid not null references resourcehub_private.access_applications on delete cascade,
  changed_at timestamptz not null default now(),
  actor_id uuid,
  previous text not null,
  stage text not null,
  note text,
  previous_details jsonb
);
create index case_history_by_request on resourcehub_private.case_history(application_id,id desc);
alter table resourcehub_private.case_drafts enable row level security;
alter table resourcehub_private.case_history enable row level security;
revoke all on resourcehub_private.case_history,resourcehub_private.case_drafts from public,anon,authenticated,service_role;
alter table resourcehub_private.access_applications drop constraint access_applications_status_check,
  add constraint access_applications_status_check check(status in ('pending','endorsed','approved','rejected','revoked','withdrawn','correction'));
drop index resourcehub_private.single_open_application;
create unique index single_open_application on resourcehub_private.access_applications(user_id,kind,institution_id,resource_id)
  nulls not distinct where status in ('pending','endorsed','correction');
create index case_grants_expiring on resourcehub_private.access_applications(valid_until) where status='approved' and kind<>'institution';

-- Old and new clients use the same decision function. Include an exact, trusted
-- case id on notifications without changing the existing RPC's signature.
do $$
declare original text; patched text;
begin
  original:=pg_get_functiondef('resourcehub_private.decide_access(uuid,text,text)'::regprocedure);
  patched:=replace(original,'''type'',''campus_access'',''url'',''/access''',
    '''type'',''campus_access'',''applicationId'',target,''url'',''/access?case=''||target::text');
  if original=patched then raise exception 'Review notification definition changed.'; end if;
  execute patched;
end $$;

create function resourcehub_private.case_transition() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.status=new.status then return new; end if;
  if new.status in ('approved','endorsed','rejected','correction') and exists(
    select 1 from resourcehub_private.case_history h where h.application_id=old.id
    and h.stage='rejected' and h.actor_id=auth.uid()
  ) then raise exception 'Another administrator must review this appeal.'; end if;
  insert into resourcehub_private.case_history(application_id,actor_id,previous,stage,note,previous_details)
  values(old.id,auth.uid(),old.status,new.status,new.note,
    case when old.status='correction' and new.status='pending' then
      old.details||jsonb_build_object('valid_from',old.valid_from,'valid_until',old.valid_until) end);
  return new;
end $$;
create trigger record_case_transition before update of status on resourcehub_private.access_applications
  for each row execute function resourcehub_private.case_transition();

-- A case under revision stays out of both review queues. Any amendment to a
-- visiting application must be endorsed again, even when requested by the host.
create function resourcehub_private.case_change(op text,d jsonb) returns uuid
language plpgsql set search_path='' as $$
declare
  actor uuid:=auth.uid(); a resourcehub_private.access_applications; campus uuid;
  reason text:=nullif(trim(d->>'note'),''); path text:=nullif(d->>'document_path','');
  today date:=(now() at time zone 'Asia/Kolkata')::date; result text; submitted uuid;
begin
  if actor is null then raise exception 'Sign in to continue.'; end if;
  if op='apply' then
    if exists(select from jsonb_each(d->'details') e where jsonb_typeof(e.value)<>'string')
      then raise exception 'Check text fields.'; end if;
    submitted:=resourcehub_private.submit_access(d);
    delete from resourcehub_private.case_drafts where user_id=actor and kind=d->>'kind';
    return submitted;
  end if;
  select * into a from resourcehub_private.access_applications where id=(d->>'id')::uuid for update;
  if not found or a.kind='institution' then raise exception 'Request unavailable.'; end if;
  campus:=case when a.kind='visit' and (a.status='pending' or a.endorsed_by is null) then a.home_id else a.institution_id end;
  if op='correct' then
    if a.user_id=actor or not resourcehub_private.staff_assured(true)
      or not resourcehub_private.is_institution_admin(campus) or campus is distinct from (d->>'institution_id')::uuid
      or a.status not in ('pending','endorsed') then raise exception 'Review unavailable.'; end if;
    if reason is null or length(reason)>500 then raise exception 'Explain the required correction.'; end if;
    result:='correction';
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(a.user_id,campus,'Application correction requested','Please review the requested changes and resubmit.',
      jsonb_build_object('type','campus_access','applicationId',a.id,'url','/access?case='||a.id::text));
  elsif actor<>a.user_id then raise exception 'Request unavailable.';
  elsif op='appeal' and a.status='rejected' then
    if reason is null or length(reason) not between 10 and 1000 then raise exception 'Explain the appeal in 10 to 1000 characters.'; end if;
    if not exists(select 1 from resourcehub_private.case_history h where h.application_id=a.id and h.stage='rejected'
        and h.changed_at>=now()-interval '14 days')
      or exists(select 1 from resourcehub_private.case_history h where h.application_id=a.id and h.previous='rejected')
      then raise exception 'The appeal period has ended or this request was already appealed.'; end if;
    result:=case when a.endorsed_by is not null then 'endorsed' else 'pending' end;
  elsif op='withdraw' and a.status='correction' then
    result:='withdrawn'; reason:=null;
  elsif op='resubmit' and a.status='correction' then
    if d->>'kind' is distinct from a.kind or (d->>'institution_id')::uuid is distinct from a.institution_id
      or (d->>'home_id')::uuid is distinct from a.home_id or (d->>'resource_id')::uuid is distinct from a.resource_id
      or exists(select from jsonb_each(d->'details') e where jsonb_typeof(e.value)<>'string')
      then raise exception 'Keep the original institution and equipment when correcting a request.'; end if;
    a.details:=d->'details'; a.valid_until:=(d->>'valid_until')::date;
    a.valid_from:=case when a.kind='student' then today else (d->>'valid_from')::date end;
    if a.valid_from<today or a.valid_until>today+(case when a.kind='student' then interval '8 years' else interval '2 years' end)
      then raise exception 'Check the requested dates.'; end if;
    if path is not null then
      if split_part(path,'/',1)<>actor::text or not exists(select 1 from storage.objects
        where bucket_id='access-evidence' and name=path for share) then raise exception 'Upload a PDF from your account.'; end if;
      a.document_path:=path;
    end if;
    perform resourcehub_private.check_application(a);
    a.endorsed_by:=null; result:='pending'; reason:=null;
  else raise exception 'This action is unavailable.'; end if;
  if op in ('appeal','resubmit') and a.resource_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
    if exists(select from resourcehub_private.access_applications x where x.user_id=actor and x.resource_id=a.resource_id
      and x.id<>a.id and x.status in ('pending','endorsed','approved')
      and x.valid_from<=a.valid_until and x.valid_until>=a.valid_from)
      then raise exception 'Another application or grant covers these dates.'; end if;
  end if;
  update resourcehub_private.access_applications set details=a.details,valid_from=a.valid_from,valid_until=a.valid_until,
    document_path=a.document_path, endorsed_by=a.endorsed_by, status=result,note=reason where id=a.id;
  insert into resourcehub_private.access_events(application_id,institution_id,actor_id,action,note)
    values(a.id,campus,actor,op,reason);
  return a.id;
end $$;

create function resourcehub_private.case_expiry_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date; sent integer;
begin
  insert into public.notifications(recipient_id,institution_id,title,body,details,dedupe_key)
    select a.user_id,a.institution_id,'Access expires soon',
      'Your '||case when kind='student' then 'enrollment' else 'equipment access' end||' ends on '||
      to_char(a.valid_until,'DD Mon YYYY')||' IST. Check bookings and apply for renewal.',
      jsonb_build_object('type','campus_access','applicationId',a.id,'url','/access?case='||a.id::text),
      'case-renewal-'||a.id::text||case when a.valid_until<=today+3 then '-3' else '-14' end
    from resourcehub_private.access_applications a
    where status='approved' and kind<>'institution' and valid_until between today and today+14
      and not exists(select 1 from resourcehub_private.access_applications x where x.user_id=a.user_id
        and x.institution_id=a.institution_id and x.kind=a.kind and x.resource_id is not distinct from a.resource_id
        and x.valid_until>a.valid_until and x.valid_from<=a.valid_until+1 and x.status in ('pending','endorsed','approved'))
    on conflict do nothing;
  get diagnostics sent = row_count;
  return sent;
end $$;
create function public.case_expiry_reminders() returns integer language sql security invoker set search_path=''
begin atomic select resourcehub_private.case_expiry_reminders(); end;
revoke all on function public.case_expiry_reminders(),resourcehub_private.case_expiry_reminders() from public,anon,authenticated,service_role;
grant execute on function public.case_expiry_reminders(),resourcehub_private.case_expiry_reminders() to service_role;

-- Return at most a single page of personal or campus records. Only the
-- selected staff tab may include private student details.
create function resourcehub_private.case_page(d jsonb, personal boolean) returns jsonb
language plpgsql stable set search_path='' as $$
declare
  actor uuid:=auth.uid(); campus uuid:=(d->>'institution_id')::uuid; focus uuid:=(d->>'id')::uuid;
  tab text:=coalesce(d->>'view','requests'); today date:=(now() at time zone 'Asia/Kolkata')::date;
  skip_rows integer:=15*(least(1000000,greatest(1,(d->>'page')::integer))-1);
  records jsonb:='[]'; counts jsonb; answer jsonb; row_count bigint;
begin
  if actor is null or (not personal and (not resourcehub_private.staff_assured(true)
      or not resourcehub_private.is_institution_admin(campus)))
    then raise exception 'Access denied.' using errcode='42501'; end if;
  if personal or (focus is not null and tab<>'partners') or tab in ('requests','visits','grants') then
    with permitted as (
      select a.* from resourcehub_private.access_applications a where
        case when personal then a.user_id=actor
        else a.kind<>'institution' and (a.home_id=campus or (a.institution_id=campus and (a.kind<>'visit' or a.endorsed_by is not null))) end
      and case when focus is not null then a.id=focus when personal then true
        when tab='visits' then a.home_id=campus and a.status='pending'
        when tab='requests' then a.institution_id=campus and a.status in ('pending','endorsed')
        when tab='grants' then a.institution_id=campus and a.status='approved' and a.valid_until>=today else false end
      order by a.created_at desc,a.id limit 15 offset case when focus is null then skip_rows else 0 end
    )
    select coalesce(jsonb_agg((to_jsonb(a)-'endorsed_by')||jsonb_build_object(
      'display_name',p.display_name,'resource_name',r.name,
      'roster_match',not personal and resourcehub_private.roster_match(a::resourcehub_private.access_applications),
      'history',array(select jsonb_build_object('stage',h.stage,'previous',h.previous,'note',h.note,
        'changed_at',h.changed_at,'previous_details',h.previous_details)
        from resourcehub_private.case_history h where h.application_id=a.id order by h.id desc limit 20),
      'appeal_by',(select h.changed_at+interval '14 days' from resourcehub_private.case_history h
        where h.application_id=a.id and h.stage='rejected' and a.status='rejected' and a.kind<>'institution'
        and h.changed_at>=now()-interval '14 days' and not exists(select 1 from resourcehub_private.case_history h2
          where h2.application_id=a.id and h2.previous='rejected') limit 1),
      'independent',not personal and exists(select 1 from resourcehub_private.case_history h
        where h.application_id=a.id and h.actor_id=actor and h.stage='rejected'),
      'training',personal and a.status='approved' and r.id is not null and not resourcehub_private.has_clearance(
        r,(select m.id from public.institution_memberships m where m.user_id=a.user_id and m.institution_id=a.institution_id),
        a.user_id, greatest(now(),a.valid_from::timestamp at time zone 'Asia/Kolkata')),
      'at_risk',case when a.status in ('approved','revoked') and (personal or a.institution_id=campus) then
        array(select jsonb_build_object('starts_at',b.starts_at,'name',br.name,'id',b.id)
          from public.bookings b join public.resources br on b.resource_id=br.id
          where b.requester_user_id=a.user_id and b.ends_at>now() and b.status in ('pending','approved') and
            (b.access_application_id=a.id or (a.kind='student' and b.institution_id=a.institution_id))
            and (not personal or a.status='revoked' or b.ends_at>=(a.valid_until::timestamp at time zone 'Asia/Kolkata'))
          order by b.starts_at limit 10) end
    ) order by a.created_at desc,a.id),'[]') into records
    from permitted a join public.profiles p on p.id=a.user_id left join public.resources r on r.id=a.resource_id;
  end if;
  if personal then
    return jsonb_build_object('applications',records,'email',(select email from auth.users where id=actor),
      'count',(select count(*) from resourcehub_private.access_applications where user_id=actor),
      'drafts',array(select draft||jsonb_build_object('updated_at',updated_at) from resourcehub_private.case_drafts where user_id=actor order by updated_at desc),
      'homes',array(select jsonb_build_object('id',i.id,'name',i.name) from public.institutions i where i.is_active
        and resourcehub_private.enrolled(actor,i.id,today)));
  end if;
  select jsonb_build_object(
    'requests',count(*) filter(where institution_id=campus and (status='endorsed' or status='pending' and kind<>'visit')),
    'visits',count(*) filter(where home_id=campus and status='pending'),
    'grants',count(*) filter(where institution_id=campus and status='approved' and valid_until>=today)
  ) into counts from resourcehub_private.access_applications
    where kind<>'institution' and (institution_id=campus or home_id=campus);
  row_count:=coalesce((counts->>tab)::bigint,0);
  if tab='roster' then select count(*) into row_count from resourcehub_private.campus_roster where institution_id=campus;
  elsif tab='partners' then select count(*) into row_count from resourcehub_private.partnerships where campus in (from_id,to_id);
  elsif tab='history' then select count(*) into row_count from resourcehub_private.access_events where institution_id=campus; end if;
  answer:=jsonb_build_object('applications',records,'counts',counts,'count',row_count,
    'roster',array(select to_jsonb(x)-'institution_id' from resourcehub_private.campus_roster x
      where tab='roster' and x.institution_id=campus order by email limit 15 offset skip_rows),
    'partnerships',array(select to_jsonb(x)-'requested_by' from resourcehub_private.partnerships x
      where tab='partners' and campus in (x.from_id,x.to_id) and (focus is null or focus=x.id)
      order by (x.status='pending') desc,x.id limit 15 offset skip_rows),
    'busy',array(select case when x.from_id=campus then x.to_id else x.from_id end from resourcehub_private.partnerships x
      where tab='partners' and campus in (x.from_id,x.to_id) and x.status in ('pending','active')),
    'events',array(select (to_jsonb(x)-'actor_id')||jsonb_build_object('email',a.email,'actor',p.display_name)
      from resourcehub_private.access_events x left join resourcehub_private.access_applications a on a.id=x.application_id
      left join public.profiles p on p.id=x.actor_id where tab='history' and x.institution_id=campus
      order by x.id desc limit 15 offset skip_rows),
    'totals',array(select jsonb_build_object('kind',coalesce(b.access_kind,'student'),'count',count(*),
      'hours',round(sum(extract(epoch from b.ends_at-b.starts_at))/3600,1)) from public.bookings b
      where b.institution_id=campus and b.status in ('approved','in_use','completed') group by coalesce(b.access_kind,'student')),
    'affected',array(select jsonb_build_object('booking_id',b.id,'resource_id',b.resource_id,'starts_at',b.starts_at,'status',b.status)
      from public.bookings b join public.resources r on r.id=b.resource_id
      where b.institution_id=campus and b.status in ('pending','approved') and b.ends_at>now()
      and not (resourcehub_private.access_quote(r,b.requester_user_id,b.starts_at,b.ends_at)->>'allowed')::boolean order by b.starts_at));
  return answer;
end $$;

create function resourcehub_private.case_workflow(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); campus uuid:=nullif(p_data->>'institution_id','')::uuid;
  k text:=p_data->>'kind'; incoming jsonb:=p_data->'rows'; details jsonb:=p_data->'details';
  count_submitted integer;
begin
  if actor is null then raise exception 'Sign in to continue.'; end if;
  if p_action in ('apply','resubmit','appeal','withdraw','correct') then
    return to_jsonb(resourcehub_private.case_change(p_action,p_data));
  elsif p_action in ('admin','mine') then
    return resourcehub_private.case_page(p_data,p_action='mine');
  elsif p_action='save' then
    if jsonb_typeof(details) is distinct from 'object' or exists(
      select 1 from jsonb_each(details) x where jsonb_typeof(x.value)<>'string'
    ) then raise exception 'Check the draft fields.'; end if;
    insert into resourcehub_private.case_drafts as s(user_id,kind,draft)
      values(actor,k,jsonb_build_object('kind',k,'details',details,'institution_id',campus,
        'resource_id',nullif(p_data->>'resource_id','')::uuid,'home_id',nullif(p_data->>'home_id','')::uuid,
        'valid_from',nullif(p_data->>'valid_from','')::date,'valid_until',nullif(p_data->>'valid_until','')::date))
      on conflict(user_id,kind) do update set draft=excluded.draft,updated_at=now();
    return 'true';
  elsif p_action='discard' then
    delete from resourcehub_private.case_drafts where user_id=actor and kind=k;
    return 'true';
  elsif p_action='directory' then
    return jsonb_build_object('policies',array[]::jsonb[],'institutions',array(
      select jsonb_build_object('id',i.id,'name',i.name,'slug',i.slug,'support_email',i.support_email,'review_days',i.review_days,
        'domain',p.domain,'description',p.description,'city',p.city,'website',p.website,'departments',coalesce(p.departments,'{}'),
        'partners',array(select case when x.from_id=i.id then x.to_id else x.from_id end from resourcehub_private.partnerships x
          where i.id in (x.from_id,x.to_id) and x.status='active')) from public.institutions i
      left join resourcehub_private.campus_profiles p on p.institution_id=i.id where i.is_active order by i.name));
  elsif p_action='owner' then
    -- The selector needs only one page of labels. Fetch policy and usage
    -- summaries for the selected instrument and no individual booking rows.
    return (with owned as materialized (
      select r.id,r.institution_id,r.name,r.location,r.listed,r.hourly_rate,i.name institution
      from public.resources r join public.institutions i on i.id=r.institution_id
      where r.owner_user_id=actor and r.archived_at is null and i.is_active
        and resourcehub_private.has_active_resource_role(i.id,'resource_owner')
        and strpos(lower(r.name||' '||r.location),lower(left(trim(coalesce(p_data->>'q','')),100)))>0
    ), labels as materialized (
      select * from owned order by name,id limit 15
        offset 15*(greatest(1,least(coalesce((p_data->>'page')::integer,1),1000000))-1)
    ), chosen as (
      select * from owned where id=coalesce((p_data->>'resource_id')::uuid,(select id from labels order by name,id limit 1))
    ) select jsonb_build_object(
      'count',(select count(*) from owned),
      'resources',array(select jsonb_build_object('id',r.id,'name',r.name,'location',r.location,'listed',r.listed)
        from labels r order by r.name,r.id),
      'resource',(select jsonb_build_object('id',r.id,'name',r.name,'location',r.location,'listed',r.listed,
        'institutionId',r.institution_id,'institution',r.institution,'hourlyRate',r.hourly_rate) from chosen r),
      'policies',array(select jsonb_build_object('resource_id',r.id,'institution_id',r.institution_id,
        'mode',coalesce(e.mode,'internal'),'department',e.department,'partner_rate',e.partner_rate,'visitor_rate',e.visitor_rate)
        from chosen r left join resourcehub_private.equipment_access e on e.resource_id=r.id),
      'totals',array(select jsonb_build_object('resource_id',b.resource_id,'kind',coalesce(b.access_kind,'student'),
        'count',count(*),'hours',round(sum(extract(epoch from b.ends_at-b.starts_at))/3600,1))
        from public.bookings b join chosen r on r.id=b.resource_id
        where b.status in ('approved','in_use','completed') group by b.resource_id,coalesce(b.access_kind,'student'))
    ));
  elsif p_action='equipment' then
    return to_jsonb(array(
      select jsonb_build_object('id',r.id,'name',r.name) from public.resources r join public.institutions i on i.id=r.institution_id
      join resourcehub_private.equipment_access e on e.resource_id=r.id
      where i.id=campus and i.is_active and r.listed and r.archived_at is null
        and (e.mode='external' or (k='researcher' and e.mode='restricted') or
          (k='visit' and e.mode='partners' and resourcehub_private.partnered((p_data->>'home_id')::uuid,campus)))
        and (strpos(lower(r.name),lower(left(trim(coalesce(p_data->>'q','')),100)))>0 or r.id=(p_data->>'resource_id')::uuid)
      order by (r.id=(p_data->>'resource_id')::uuid) desc nulls last,r.name,r.id
      limit 26 offset 25*(greatest(1,least(coalesce((p_data->>'page')::integer,1),100000))-1)));
  elsif p_action in ('preview','remove') then
    if not resourcehub_private.staff_assured(true) or not resourcehub_private.is_institution_admin(campus)
      then raise exception 'Verified campus administrator required.'; end if;
    if p_action='remove' then
      -- Removal from a roster alone never revokes an existing grant.
      delete from resourcehub_private.campus_roster where institution_id=campus and email=p_data->>'email' and student_id=p_data->>'student_id';
      if not found then raise exception 'Roster entry changed.'; end if;
      insert into resourcehub_private.access_events(institution_id,actor_id,action) values(campus,actor,'remove roster entry');
      return 'true';
    end if;
    count_submitted:=jsonb_array_length(incoming);
    if count_submitted not between 1 and 500 then raise exception 'Preview 1 to 500 entries.'; end if;
    return to_jsonb(array(
      with proposed as (select * from jsonb_to_recordset(incoming) x(email text,student_id text,department text,valid_until date)),
      diff as (select coalesce(n.email,r.email) email,
          case when n.email is null then 'omitted' when r.email is null then 'add'
            when r.department<>n.department then 'transfer' when r.student_id<>n.student_id or r.valid_until<>n.valid_until then 'update' else 'same' end category
        from proposed n full join (select * from resourcehub_private.campus_roster where institution_id=campus) r on r.email=n.email)
      select jsonb_build_object('email',d.email,'category',d.category,'bookings',
        (select count(*) from public.bookings b join auth.users u on u.id=b.requester_user_id
          where b.institution_id=campus and lower(u.email)=d.email and b.status in ('pending','approved') and b.ends_at>now()))
      from diff d where d.category<>'same' order by category,email));
  else raise exception 'Unknown case action.'; end if;
end $$;
revoke all on function resourcehub_private.case_workflow(text,jsonb),resourcehub_private.case_page(jsonb,boolean),
 resourcehub_private.case_change(text,jsonb),resourcehub_private.case_transition() from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.case_workflow(text,jsonb) to authenticated;
create function public.case_workflow(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.case_workflow(p_action,p_data); end;
revoke all on function public.case_workflow(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.case_workflow(text,jsonb) to authenticated;
notify pgrst,'reload schema';
