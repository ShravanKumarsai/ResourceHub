-- Campus and platform tickets use separate queues. Never expose contact details,
-- account IDs, or message bodies outside the selected conversation.
create table resourcehub_private.help_tickets (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users on delete cascade,
  campus uuid references public.institutions on delete cascade,
  subject text not null check(length(subject) between 4 and 100),
  state text not null default 'waiting' check(state in ('waiting','answered','closed')),
  revision int not null default 1,
  opened timestamptz not null default now(),
  updated timestamptz not null default now()
);
create index help_person on resourcehub_private.help_tickets(requester,updated desc);
create index help_queue on resourcehub_private.help_tickets(campus,state,updated desc);
create table resourcehub_private.help_messages (
  ticket uuid not null references resourcehub_private.help_tickets on delete cascade,
  number int not null,
  author uuid references auth.users on delete set null,
  staff boolean not null,
  body text not null check(length(body) between 1 and 2000),
  sent timestamptz not null default now(),
  primary key(ticket,number)
);
create index help_author on resourcehub_private.help_messages(author) where author is not null;
alter table resourcehub_private.help_tickets enable row level security;
alter table resourcehub_private.help_messages enable row level security;
revoke all on resourcehub_private.help_tickets,resourcehub_private.help_messages from public,anon,authenticated,service_role;

create function resourcehub_private.support_snapshot(p_data jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  person_id uuid:=auth.uid();
  operator_access boolean;
  managed uuid[];
  selected uuid:=nullif(p_data->>'id','')::uuid;
  pilot uuid:=nullif(p_data->>'pilot','')::uuid;
  staff_queue boolean:=coalesce(p_data->>'view'='staff',false);
  state_in text:=coalesce(p_data->>'state','active');
  pg integer:=greatest(1,least(coalesce((p_data->>'page')::integer,1),999999));
  result jsonb;
begin
  if person_id is null or resourcehub_private.staff_assured(false) is not true then
    raise exception 'Sign in required.' using errcode='42501'; end if;
  operator_access:=resourcehub_private.staff_assured(true) and exists(
    select from resourcehub_private.pilot_operators where person=person_id and until_at>now());
  managed:=array(select i.id from public.institution_memberships m
    join public.institutions i on m.institution_id=i.id where m.user_id=person_id and m.status='active' and i.is_active
    and resourcehub_private.staff_assured(true) and resourcehub_private.is_institution_admin(i.id));
  if pilot is not null then
    if not pilot=any(managed) then raise exception 'Campus admin required.' using errcode='42501'; end if;
    return (select jsonb_build_object(
      'sessions',count(*),'borrowers',count(distinct requester_user_id),
      'completed',count(*) filter(where status='completed'),
      'cancelled',count(*) filter(where status='cancelled'),
      'disrupted',count(*) filter(where disrupted_at is not null),
      'waiting',(select count(*) from resourcehub_private.help_tickets where campus=pilot and state='waiting'),
      'oldest',(select min(updated) from resourcehub_private.help_tickets where campus=pilot and state='waiting')
    ) from public.bookings where institution_id=pilot and starts_at>=now()-interval '30 days' and starts_at<now());
  end if;
  with permitted as materialized (
    select t.id,t.subject,t.state,t.updated,t.revision,i.name campus from resourcehub_private.help_tickets t
      left join public.institutions i on i.id=t.campus
    where case when staff_queue then t.requester<>person_id and
      ((operator_access and t.campus is null) or t.campus=any(managed)) else t.requester=person_id end
  ), filtered as (
    select * from permitted where (state='closed')=(state_in='closed')
  ), totals as (
    select count(*) n,greatest(1,least(pg,ceil(count(*)/12.0)::int)) page from filtered
  )
  select jsonb_build_object(
    'campuses',array(select jsonb_build_object('id',i.id,'name',i.name) from public.institutions i
      join public.institution_memberships m on m.institution_id=i.id and m.status='active'
      where i.is_active and m.user_id=person_id order by i.name),
    'staff',operator_access or cardinality(managed)>0,
    'page',page,'total',n,
    'tickets',array(select to_jsonb(f) from filtered f order by (f.state='waiting')=staff_queue desc,
      case when staff_queue and f.state='waiting' then f.updated end asc, f.updated desc,f.id
      limit 12 offset (select (page-1)*12 from totals)),
    'ticket',(select to_jsonb(t)||jsonb_build_object('messages',array(
      select jsonb_build_object('staff',m.staff,'sent',m.sent,'body',m.body)
      from resourcehub_private.help_messages m where m.ticket=t.id order by m.number))
      from permitted t where t.id=selected)
  ) into result from totals;
  return result;
end $$;

create function resourcehub_private.support_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  person_id uuid:=auth.uid();
  campus_id uuid:=nullif(p_data->>'campus','')::uuid;
  msg text:=btrim(p_data->>'body',E' \t\r\n');
  title text:=btrim(p_data->>'subject',E' \t\r\n');
  t resourcehub_private.help_tickets;
  responder boolean:=false;
begin
  if person_id is null or resourcehub_private.staff_assured(false) is not true then
    raise exception 'Sign in required.' using errcode='42501'; end if;
  if p_action is null or p_action not in ('create','reply','close','reopen')
    or jsonb_typeof(p_data) is distinct from 'object'
    or (p_action<>'close' and coalesce(length(msg),0) not between 1 and 2000)
    or (p_action='create' and coalesce(length(title),0) not between 4 and 100) then
    raise exception 'Check your subject and message.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('help:'||person_id::text,0));
  if p_action in ('create','reopen') and (
      (select count(*) from resourcehub_private.help_tickets where requester=person_id and state<>'closed')>=10
      or (select count(*) from resourcehub_private.help_tickets where requester=person_id and opened>now()-interval '24 hours')>=20)
    then raise exception 'Ticket limit reached.' using errcode='54000'; end if;
  if p_action='create' then
    if campus_id is not null and not exists(select from public.institution_memberships m
      join public.institutions i on i.id=m.institution_id where i.id=campus_id and i.is_active
      and m.user_id=person_id and m.status='active') then
      raise exception 'Campus membership required.' using errcode='42501'; end if;
    insert into resourcehub_private.help_tickets(requester,campus,subject) values(person_id,campus_id,title) returning * into t;
  else
    select * into t from resourcehub_private.help_tickets where id=(p_data->>'id')::uuid for update;
    if not found then raise exception 'Ticket unavailable.' using errcode='42501'; end if;
    responder:=t.requester<>person_id;
    if responder and (resourcehub_private.staff_assured(true) is not true or
      (case when t.campus is null then not exists(select from resourcehub_private.pilot_operators
        where person=person_id and until_at>now()) else
        resourcehub_private.is_institution_admin(t.campus) is not true or
        not exists(select from public.institutions where id=t.campus and is_active) end))
      then raise exception 'Ticket unavailable.' using errcode='42501'; end if;
    if responder and p_action='reopen' then raise exception 'Ticket unavailable.' using errcode='42501'; end if;
    if t.revision is distinct from (p_data->>'revision')::int or (p_action='reopen')<>(t.state='closed') then
      raise exception 'Refresh this conversation.' using errcode='40001'; end if;
    if t.revision>=80 and p_action<>'close' then raise exception 'Start a new ticket.' using errcode='54000'; end if;
    update resourcehub_private.help_tickets set revision=revision+1,updated=now(),
      state=case when p_action='close' then 'closed' when responder then 'answered' else 'waiting' end
      where id=t.id returning * into t;
  end if;
  insert into resourcehub_private.help_messages(ticket,number,author,staff,body)
    values(t.id,t.revision,person_id,responder,case when p_action='close' then 'Ticket closed.' else msg end);
  -- Campus inboxes require a real institution. Platform conversations
  -- remain in Support, including when a user has no campus membership.
  if responder and t.campus is not null then
    insert into public.notifications(recipient_id,institution_id,title,body,details)
      values(t.requester,t.campus,'Campus support update','Open Support to review the response to your ticket.',
        jsonb_build_object('type','help_ticket','ticket',t.id));
  end if;
  return jsonb_build_object('id',t.id,'state',t.state);
end $$;

create function public.support_snapshot(p_data jsonb)
returns jsonb language sql stable security invoker set search_path=''
begin atomic select resourcehub_private.support_snapshot(p_data); end;
create function public.support_action(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.support_action(p_action,p_data); end;
revoke all on function public.support_snapshot(jsonb),resourcehub_private.support_snapshot(jsonb),
  public.support_action(text,jsonb),resourcehub_private.support_action(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.support_snapshot(jsonb),resourcehub_private.support_snapshot(jsonb),
  public.support_action(text,jsonb),resourcehub_private.support_action(text,jsonb) to authenticated;
notify pgrst,'reload schema';
