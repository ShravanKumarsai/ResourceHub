-- The notebook follows existing project membership. It never grants campus or equipment access.
create table resourcehub_private.project_entries (
  id uuid primary key,
  project_id uuid not null references resourcehub_private.research_projects on delete cascade,
  author uuid references public.profiles on delete set null,
  kind text not null check(kind in ('Protocol','Milestone','Feedback','Publication')),
  content text not null check(length(trim(content)) between 3 and 4000),
  due date check(due between '1900-01-01' and '2200-12-31'),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  publication uuid references resourcehub_private.research_events on delete cascade,
  doi text check(length(doi)<=250 and doi ~ '^10\.[0-9]{4,9}/[A-Za-z0-9._;()/:+-]+$'),
  check((kind='Milestone')=(due is not null)),
  check((kind='Publication')=(doi is not null) and (kind='Publication')=(publication is not null)),
  check(completed_at is null or kind='Milestone')
);
create unique index project_doi on resourcehub_private.project_entries(project_id,lower(doi)) where doi is not null;
create index project_entry_order on resourcehub_private.project_entries(project_id,created_at desc);
create index project_milestones on resourcehub_private.project_entries(project_id,due) where completed_at is null and due is not null;
create index project_entry_author on resourcehub_private.project_entries(author);
create index project_publication on resourcehub_private.project_entries(publication);
alter table resourcehub_private.project_entries enable row level security;
revoke all on resourcehub_private.project_entries from public,anon,authenticated,service_role;

create function resourcehub_private.project_notebook(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  target uuid:=(p_data->>'project')::uuid;
  entry uuid:=(p_data->>'entry')::uuid;
  lead_id uuid;
  supervisor boolean;
  category text:=p_data->>'kind';
  body text:=trim(p_data->>'content');
  session_id uuid:=nullif(p_data->>'session','')::uuid;
  publication_id uuid;
begin
  if actor is null or resourcehub_private.staff_assured(false) is not true or
     not exists(select from auth.users where id=actor and email_confirmed_at is not null) then
    raise exception 'Verification required.' using errcode='42501';
  end if;
  if p_action='due' then
    return to_jsonb(array(select jsonb_build_object('id',p.id,'name',p.name,'due',e.due,'content',left(e.content,100))
      from resourcehub_private.research_projects p join resourcehub_private.project_entries e on p.id=e.project_id
      where e.completed_at is null and e.due <= (now() at time zone 'Asia/Kolkata')::date+7
        and (p.lead=actor or exists(select from resourcehub_private.project_people pp where pp.project_id=p.id
          and pp.person=actor and pp.decision='accepted'))
      order by e.due,e.id limit 5));
  end if;
  select lead into lead_id from resourcehub_private.research_projects where id=target for share;
  if lead_id is null then raise exception 'Project unavailable.' using errcode='42501'; end if;
  if actor<>lead_id then
    select pp.capacity='supervisor' into supervisor from resourcehub_private.project_people pp
      where pp.project_id=target and pp.person=actor and pp.decision='accepted' order by pp.capacity desc limit 1 for share;
    if not found then raise exception 'Project unavailable.' using errcode='42501'; end if;
  end if;
  supervisor:=coalesce(supervisor,false) and resourcehub_private.staff_assured(true) is true and exists(
    select from public.institution_memberships m
    join public.institution_membership_roles r on r.membership_id=m.id
    join public.institutions i on i.id=m.institution_id
    where m.user_id=actor and m.status='active' and i.is_active and r.role in ('resource_owner','institution_admin'));
  if p_action='list' then
    return jsonb_build_object('supervisor',supervisor,
      'equipment',array(select jsonb_build_object('id',b.id,'name',r.name,'campus',i.name,'used',b.starts_at)
        from resourcehub_private.project_bookings pb join public.bookings b on b.id=pb.booking_id
        join public.resources r on r.id=b.resource_id join public.institutions i on i.id=b.institution_id
        where pb.project_id=target and b.status='completed' order by b.starts_at desc),
      'entries',array(
      select jsonb_build_object('id',e.id,'kind',e.kind,'content',e.content,'created',e.created_at,'due',e.due,
        'completed',e.completed_at,'doi',e.doi,'name',coalesce(u.display_name,'Project member'),
        'session',ev.booking_id,'canComplete',auth.uid()=lead_id or auth.uid()=e.author)
      from resourcehub_private.project_entries e left join public.profiles u on u.id=e.author
        left join resourcehub_private.research_events ev on ev.id=e.publication
      where e.project_id=target order by e.completed_at nulls first,e.due nulls last,e.created_at desc,e.id
      limit 51 offset (greatest(0,least(10000,coalesce((p_data->>'page')::integer,1)-1))*50)));
  elsif p_action='complete' then
    update resourcehub_private.project_entries set completed_at=now()
      where id=entry and project_id=target and kind='Milestone' and completed_at is null and (actor=lead_id or actor=author);
    if not found then raise exception 'Only the author or lead can close an open milestone.'; end if;
  elsif p_action='add' then
    if category='Feedback' and not supervisor then raise exception 'Supervisor clearance required.' using errcode='42501'; end if;
    if category='Publication' then
      if length(body)>1600 or not exists(select from resourcehub_private.project_bookings pb
          join public.bookings b on b.id=pb.booking_id where pb.project_id=target and pb.booking_id=session_id and b.status='completed')
        then raise exception 'Select a completed project session and use up to 1600 characters.'; end if;
      publication_id:=gen_random_uuid();
      insert into resourcehub_private.research_events(id,project_id,actor,event_date,kind,description,booking_id)
        values(publication_id,target,actor,(p_data->>'published')::date,'Publication',body,session_id);
    end if;
    insert into resourcehub_private.project_entries(id,project_id,author,kind,content,due,doi,publication)
      values(entry,target,actor,category,body,case when category='Milestone' then (p_data->>'due')::date end,
        case when category='Publication' then trim(p_data->>'doi') end,publication_id);
  else raise exception 'Unknown notebook operation.'; end if;
  return 'true';
end $$;
create function public.project_notebook(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select resourcehub_private.project_notebook(p_action,p_data)
$$;
revoke all on function resourcehub_private.project_notebook(text,jsonb),public.project_notebook(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.project_notebook(text,jsonb),public.project_notebook(text,jsonb) to authenticated;
