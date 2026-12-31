-- Grant allocations are internal commitments. Bank settlement is recorded separately.
create table resourcehub_private.project_allocations (
  project_id uuid primary key references resourcehub_private.research_projects on delete cascade,
  centre text not null check (length(trim(centre)) between 1 and 100),
  allocation numeric(12,2) not null check (allocation >= 0 and allocation < 'Infinity')
);
create table resourcehub_private.research_events (
  id uuid primary key,
  project_id uuid not null references resourcehub_private.research_projects on delete cascade,
  actor uuid not null,
  event_date date not null check(event_date between '1900-01-01' and '2200-12-31'),
  kind text not null check(kind in ('Experiment','Publication','Outcome')),
  description text not null check(length(trim(description)) between 3 and 1600),
  booking_id uuid references public.bookings on delete cascade,
  check(kind='Experiment' or booking_id is not null)
);
create index project_calendar on resourcehub_private.research_events(project_id,event_date);
create index event_session on resourcehub_private.research_events(booking_id);
create table resourcehub_private.project_invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references resourcehub_private.project_allocations,
  booking_id uuid not null unique references public.bookings,
  campus_id uuid not null references public.institutions,
  submitted_by uuid not null,
  submitted_at timestamptz not null default now(),
  charge numeric(12,2) not null check(charge>0 and charge<'Infinity'),
  state text not null default 'submitted' check(state in ('submitted','approved','declined','settled')),
  reviewed_by uuid check(reviewed_by<>submitted_by),
  reviewed_at timestamptz,
  settled_by uuid check(settled_by<>submitted_by),
  settled_at timestamptz,
  receipt text check(receipt ~ '^[A-Z0-9][A-Z0-9./_-]{3,79}$'),
  check((state='settled')=(receipt is not null)),
  unique(campus_id,receipt)
);
create index invoice_projects on resourcehub_private.project_invoices(project_id,state);
create index invoice_review on resourcehub_private.project_invoices(campus_id,state,submitted_at);
alter table resourcehub_private.project_allocations enable row level security;
alter table resourcehub_private.research_events enable row level security;
alter table resourcehub_private.project_invoices enable row level security;
revoke all on resourcehub_private.project_allocations,resourcehub_private.research_events,
  resourcehub_private.project_invoices from public,anon,authenticated,service_role;

create function resourcehub_private.project_finance(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  target_id uuid:=nullif(p_data->>'id','')::uuid;
  campus uuid:=nullif(p_data->>'campus','')::uuid;
  session_id uuid:=nullif(p_data->>'booking','')::uuid;
  project resourcehub_private.research_projects;
  allocation_row resourcehub_private.project_allocations;
  bill resourcehub_private.project_invoices;
  amount numeric(12,2);
  reserved numeric;
  paid numeric;
  cost_centre text:=trim(p_data->>'centre');
  is_lead boolean;
begin
  if actor_id is null or resourcehub_private.staff_assured(false) is not true or
    not exists(select from auth.users where id=actor_id and email_confirmed_at is not null) then
    raise exception 'Sign in with a verified account.' using errcode='42501';
  end if;
  if p_action='supervision' then
    if resourcehub_private.staff_assured(true) is not true or not exists(
      select from public.institution_memberships m
      join public.institution_membership_roles mr on mr.membership_id=m.id
      join public.institutions i on i.id=m.institution_id
      where m.user_id=actor_id and m.status='active' and i.is_active
        and mr.role in ('institution_admin','resource_owner')) then
      raise exception 'Faculty access requires two-step verification.' using errcode='42501';
    end if;
    return to_jsonb(array(
      select jsonb_build_object('id',p.id,'name',p.name,'budget',p.budget,
        'usage',resourcehub_private.project_statement(p.id)->'actual',
        'outputs',(select count(*) from resourcehub_private.research_events e where e.project_id=p.id and e.kind<>'Experiment'),
        'next',(select min(e.event_date) from resourcehub_private.research_events e
          where e.project_id=p.id and e.kind='Experiment' and e.event_date>=(now() at time zone 'Asia/Kolkata')::date))
      from resourcehub_private.research_projects p
      where exists(select from resourcehub_private.project_people pp where pp.project_id=p.id
        and pp.person=actor_id and pp.decision='accepted' and pp.capacity='supervisor')
      order by p.created_at desc));
  end if;
  if p_action in ('review','approve','decline','settle') then
    if resourcehub_private.staff_assured(true) is not true or
      resourcehub_private.is_institution_admin(campus) is not true then
      raise exception 'Campus finance requires two-step verification.' using errcode='42501';
    end if;
    if p_action='review' then
      return to_jsonb(array(
        select jsonb_build_object('id',i.id,'state',i.state,'amount',i.charge,'date',i.submitted_at,
          'own',i.submitted_by=actor_id,'name',p.name,'instrument',r.name,'session',b.starts_at,
          'centre',a.centre,'receipt',i.receipt)
        from resourcehub_private.project_invoices i
        join resourcehub_private.project_allocations a on a.project_id=i.project_id
        join resourcehub_private.research_projects p on p.id=i.project_id
        join public.bookings b on b.id=i.booking_id join public.resources r on r.id=b.resource_id
        where i.campus_id=campus order by i.state in ('submitted','approved') desc,i.submitted_at desc));
    end if;
    select * into bill from resourcehub_private.project_invoices i where i.id=target_id and i.campus_id=campus for update;
    if bill.id is null or bill.submitted_by=actor_id then
      raise exception 'An independent campus administrator must review this invoice.' using errcode='42501';
    end if;
    if p_action in ('approve','decline') and bill.state='submitted' then
      update resourcehub_private.project_invoices set state=case when p_action='approve' then 'approved' else 'declined' end,
        reviewed_by=actor_id,reviewed_at=now() where id=bill.id;
    elsif p_action='settle' and bill.state='approved' and nullif(trim(p_data->>'receipt'),'') is not null then
      update resourcehub_private.project_invoices set state='settled',receipt=upper(trim(p_data->>'receipt')),
        settled_at=now(),settled_by=actor_id where id=bill.id;
    else
      raise exception 'Check the invoice status and receipt, then reload the queue.';
    end if;
    insert into resourcehub_private.pilot_history(actor,action,target,campus)
      values(actor_id,'invoice '||p_action,bill.id,bill.campus_id);
    return 'true';
  end if;

  -- One lock serializes the allocation check and all commitments for a project.
  select * into project from resourcehub_private.research_projects where id=target_id for update;
  is_lead:=project.lead=actor_id;
  if project.id is null or (not is_lead and not exists(
      select from resourcehub_private.project_people pp where pp.project_id=target_id
        and pp.person=actor_id and pp.decision='accepted')) then
    raise exception 'Project unavailable.' using errcode='42501';
  end if;
  if p_action='event' then
    if session_id is not null and not exists(select from resourcehub_private.project_bookings pb
      where pb.project_id=target_id and pb.booking_id=session_id) then
      raise exception 'Link this session to the project first.';
    end if;
    if session_id is null and p_data->>'kind'<>'Experiment' then
      raise exception 'Select a linked session for this output.';
    end if;
    insert into resourcehub_private.research_events(id,project_id,actor,event_date,kind,description,booking_id)
      values((p_data->>'key')::uuid,target_id,actor_id,(p_data->>'date')::date,p_data->>'kind',trim(p_data->>'description'),session_id);
    return 'true';
  end if;
  select * into allocation_row from resourcehub_private.project_allocations where project_id=target_id;
  select coalesce(sum(charge) filter(where state in ('submitted','approved')),0),
         coalesce(sum(charge) filter(where state='settled'),0)
    into reserved,paid from resourcehub_private.project_invoices where project_id=target_id;
  if p_action='ledger' then
    return jsonb_build_object('centre',allocation_row.centre,'allocation',allocation_row.allocation,
      'reserved',reserved,'paid',paid,'available',allocation_row.allocation-reserved-paid,
      'events',array(select to_jsonb(e)-array['actor','project_id'] from resourcehub_private.research_events e
        where e.project_id=target_id order by e.event_date desc,e.id),
      'invoices',array(select jsonb_build_object('id',i.id,'amount',i.charge,'state',i.state,
        'booking',i.booking_id,'campus',i.campus_id,'beneficiary',c.name,'receipt',case when is_lead then i.receipt end)
        from resourcehub_private.project_invoices i join public.institutions c on c.id=i.campus_id
        where i.project_id=target_id order by i.submitted_at desc),
      'eligible',array(select b.id from resourcehub_private.project_bookings pb join public.bookings b on b.id=pb.booking_id
        join public.handover_records h on h.booking_id=b.id
        where pb.project_id=target_id and is_lead and b.status='completed' and h.return_confirmed_at is not null
          and h.checked_in_at>h.checked_out_at and b.booked_rate>0
          and not exists(select from resourcehub_private.project_invoices i where i.booking_id=b.id)));
  end if;
  if not is_lead then raise exception 'Only the lead can commit funds.' using errcode='42501'; end if;
  if p_action='allocate' then
    amount:=(p_data->>'amount')::numeric;
    if amount<reserved+paid then raise exception 'Allocation must cover committed and settled invoices.'; end if;
    if allocation_row.centre is distinct from cost_centre and exists(
      select from resourcehub_private.project_invoices where project_id=target_id) then
      raise exception 'The cost centre is fixed after the first invoice.';
    end if;
    insert into resourcehub_private.project_allocations values(target_id,cost_centre,amount)
      on conflict(project_id) do update set allocation=excluded.allocation,centre=excluded.centre;
    insert into resourcehub_private.pilot_history(actor,action,target,result)
      values(actor_id,'grant allocation',target_id,jsonb_build_object('amount',amount));
    return 'true';
  elsif p_action='submit' then
    select round(b.booked_rate*extract(epoch from h.checked_in_at-h.checked_out_at)/3600,2),b.institution_id
      into amount,campus from resourcehub_private.project_bookings pb join public.bookings b on b.id=pb.booking_id
      join public.handover_records h on h.booking_id=b.id
      where pb.project_id=target_id and b.id=session_id and b.status='completed'
        and h.return_confirmed_at is not null and h.checked_in_at>h.checked_out_at for share of b,h;
    if amount is null or amount<=0 then raise exception 'Choose a priced session with a confirmed return.'; end if;
    if allocation_row.allocation is null or amount+reserved+paid>allocation_row.allocation then
      raise exception 'The grant cannot cover this invoice.';
    end if;
    insert into resourcehub_private.project_invoices(project_id,booking_id,campus_id,charge,submitted_by)
      values(target_id,session_id,campus,amount,actor_id) returning * into bill;
    insert into resourcehub_private.pilot_history(actor,action,target,campus)
      values(actor_id,'invoice submitted',bill.id,bill.campus_id);
    return 'true';
  end if;
  raise exception 'Unknown finance action.';
end $$;
revoke all on function resourcehub_private.project_finance(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.project_finance(text,jsonb) to authenticated;
create function public.project_finance(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select resourcehub_private.project_finance(p_action,p_data)
$$;
revoke all on function public.project_finance(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.project_finance(text,jsonb) to authenticated;
