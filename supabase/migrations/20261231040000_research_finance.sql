-- Project planning is separate from campus-approved, reconciled charges.
create table resourcehub_private.lab_journal (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references resourcehub_private.research_projects,
 entry_kind text not null check(entry_kind in ('experiment','publication','outcome')),
 summary text not null check(length(trim(summary)) between 3 and 600),
 entry_date date not null, booking uuid references public.bookings,
 author uuid not null, recorded timestamptz not null default now()
);
create index journal_timeline on resourcehub_private.lab_journal(project_id,entry_date);
create index journal_session on resourcehub_private.lab_journal(booking);
create table resourcehub_private.funds (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references resourcehub_private.research_projects,
 centre text not null check(length(trim(centre)) between 2 and 80),
 allocation numeric(12,2) not null check(allocation>0 and allocation<'Infinity'), unique(project_id,centre)
);
create table resourcehub_private.invoices (
 id uuid primary key default gen_random_uuid(), booking uuid not null unique references public.bookings,
 campus uuid not null references public.institutions, fund uuid not null references resourcehub_private.funds,
 amount numeric(12,2) not null check(amount>0 and amount<'Infinity'),
 state text not null default 'submitted' check(state in ('submitted','approved','settled','declined')),
 requester uuid not null, reviewer uuid, reconciled_by uuid, receipt text,
 created_at timestamptz not null default now(), reviewed_at timestamptz, settled_at timestamptz,
 unique(campus,receipt)
);
create index invoice_campus on resourcehub_private.invoices(campus,state);
create index invoice_fund on resourcehub_private.invoices(fund);
alter table resourcehub_private.lab_journal enable row level security;
alter table resourcehub_private.funds enable row level security;
alter table resourcehub_private.invoices enable row level security;
revoke all on resourcehub_private.lab_journal,resourcehub_private.funds,resourcehub_private.invoices from public,anon,authenticated,service_role;

create function resourcehub_private.project_ledger(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); pid uuid:=(p_data->>'project')::uuid; cid uuid:=(p_data->>'campus')::uuid;
 bid uuid:=nullif(p_data->>'booking','')::uuid; leader uuid; f resourcehub_private.funds;
 charge numeric; ref text:=upper(trim(p_data->>'receipt'));
begin
 if actor is null or resourcehub_private.staff_assured(false) is not true then raise insufficient_privilege; end if;
 if p_action='supervise' then
  if resourcehub_private.staff_assured(true) is not true or not exists(
    select from public.institution_memberships m join public.institution_membership_roles g on g.membership_id=m.id
    join public.institutions i on i.id=m.institution_id where m.user_id=actor and m.status='active' and i.is_active
      and g.role in ('resource_owner','institution_admin')) then raise insufficient_privilege; end if;
  return to_jsonb(array(select jsonb_build_object('id',p.id,'name',p.name,'budget',p.budget,'usage',s->'actual',
    'sessions',jsonb_array_length(s->'sessions'),'next', (select min(entry_date) from resourcehub_private.lab_journal
      where project_id=p.id and entry_kind='experiment' and entry_date>=(now() at time zone 'Asia/Kolkata')::date))
    from resourcehub_private.research_projects p join resourcehub_private.project_people pp on pp.project_id=p.id
    cross join lateral resourcehub_private.project_statement(p.id) s
    where pp.person=actor and pp.capacity='supervisor' and pp.decision='accepted' order by p.name));
 elsif p_action in ('finance','approve','decline','settle') then
  if resourcehub_private.staff_assured(true) is not true or resourcehub_private.is_institution_admin(cid) is not true then raise insufficient_privilege; end if;
  if p_action='finance' then
   return to_jsonb(array(select jsonb_build_object('id',i.id,'amount',i.amount,'centre',g.centre,'name',r.name,
     'starts',b.starts_at,'state',i.state,'receipt',i.receipt,'booking',b.id)
     from resourcehub_private.invoices i join resourcehub_private.funds g on g.id=i.fund join public.bookings b on b.id=i.booking
     join public.resources r on r.id=b.resource_id where i.campus=cid order by i.created_at desc));
  elsif p_action='settle' then
   if coalesce(ref,'') !~ '^[A-Z0-9_-]{6,64}$' then raise exception 'Enter the bank or cost-centre receipt reference.'; end if;
   update resourcehub_private.invoices set state='settled',receipt=ref,settled_at=now(),reconciled_by=actor
    where campus=cid and id=(p_data->>'id')::uuid and state='approved' and requester<>actor;
  else
   update resourcehub_private.invoices set state=case when p_action='approve' then 'approved' else 'declined' end,
    reviewer=actor,reviewed_at=now() where campus=cid and id=(p_data->>'id')::uuid and state='submitted' and requester<>actor;
  end if;
  if not found then raise exception 'Check the invoice status. You cannot review your own expenses.'; end if;
  insert into resourcehub_private.pilot_history(actor,action,target,campus)
    values(actor,'invoice '||p_action,(p_data->>'id')::uuid,cid);
  return 'true';
 end if;
 -- Serialize budget commitments across all grants in this project.
 select lead into leader from resourcehub_private.research_projects where id=pid for update;
 if leader is null or (leader<>actor and not exists(select from resourcehub_private.project_people where project_id=pid
    and person=actor and decision='accepted')) then raise insufficient_privilege; end if;
 if p_action='read' then
  return jsonb_build_object(
   'timeline',array(select jsonb_build_object('id',j.id,'kind',j.entry_kind,'summary',j.summary,'date',j.entry_date,'booking',j.booking)
    from resourcehub_private.lab_journal j where j.project_id=pid order by j.entry_date desc,j.recorded desc),
   'funds',array(select jsonb_build_object('id',g.id,'centre',g.centre,'allocation',g.allocation,
     'committed',coalesce(sum(i.amount) filter(where i.state in ('submitted','approved')),0),
     'spent',coalesce(sum(i.amount) filter(where i.state='settled'),0))
     from resourcehub_private.funds g left join resourcehub_private.invoices i on i.fund=g.id where g.project_id=pid group by g.id order by g.centre),
   'invoices',array(select jsonb_build_object('id',i.id,'campus',i.campus,'name',u.name,'booking',i.booking,'centre',g.centre,'amount',i.amount,'state',i.state)
     from resourcehub_private.invoices i join resourcehub_private.funds g on g.id=i.fund join public.institutions u on u.id=i.campus
     where g.project_id=pid order by i.created_at desc));
 end if;
 if bid is not null and not exists(select from resourcehub_private.project_bookings where project_id=pid and booking_id=bid)
    then raise insufficient_privilege; end if;
 if p_action='entry' then
  if bid is null and p_data->>'kind'<>'experiment' then raise exception 'Link the equipment session for this result.'; end if;
  insert into resourcehub_private.lab_journal(project_id,entry_kind,summary,entry_date,booking,author)
    values(pid,p_data->>'kind',trim(p_data->>'summary'),(p_data->>'date')::date,bid,actor);
 elsif actor<>leader then raise insufficient_privilege;
 elsif p_action='fund' then
  insert into resourcehub_private.funds(project_id,centre,allocation) values(pid,trim(p_data->>'centre'),(p_data->>'allocation')::numeric);
 elsif p_action='submit' then
  select * into strict f from resourcehub_private.funds where project_id=pid and id=(p_data->>'fund')::uuid for update;
  select b.institution_id,round(b.booked_rate*extract(epoch from h.checked_in_at-h.checked_out_at)/3600,2)
   into cid,charge from public.bookings b join public.handover_records h on h.booking_id=b.id
   where b.id=bid and b.status='completed' and h.return_confirmed_at is not null and h.checked_in_at>h.checked_out_at;
  if charge is null or charge<=0 then raise exception 'Choose a completed, priced session with a verified return.'; end if;
  if charge+(select coalesce(sum(amount),0) from resourcehub_private.invoices where fund=f.id and state<>'declined')>f.allocation
    then raise exception 'Insufficient grant balance.'; end if;
  insert into resourcehub_private.invoices(booking,campus,fund,amount,requester) values(bid,cid,f.id,charge,actor);
 else raise insufficient_privilege; end if;
 return 'true';
end $$;
create function public.project_ledger(p_action text,p_data jsonb) returns jsonb language sql set search_path='' begin atomic
 select resourcehub_private.project_ledger(p_action,p_data);
end;
revoke all on function public.project_ledger(text,jsonb),resourcehub_private.project_ledger(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.project_ledger(text,jsonb),resourcehub_private.project_ledger(text,jsonb) to authenticated;
