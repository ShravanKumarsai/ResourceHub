alter table resourcehub_private.research_projects
  add column phase text not null default 'active' check(phase in ('draft','active','on hold','completed')),
  add column revision integer not null default 1;
create table resourcehub_private.proposal_history(
  project_id uuid references resourcehub_private.research_projects on delete cascade,
  revision integer not null, proposal text not null, phase text not null, changed_at timestamptz not null default now(),
  primary key(project_id,revision)
);
alter table resourcehub_private.proposal_history enable row level security;
revoke all on table resourcehub_private.proposal_history from public, anon, authenticated;

do $$
declare src text:=pg_get_functiondef('resourcehub_private.research_hub(text,jsonb)'::regprocedure);
begin
  if position('''lead'',x.lead=actor)' in src)=0 or position('when ''budget'' then' in src)=0 or
    position('''lead'',actor=p.lead,' in src)=0 then raise exception 'Unexpected research hub shape'; end if;
  src:=replace(src,'lead,name,proposal,budget,funding)','lead,name,proposal,budget,funding,phase)');
  src:=replace(src,'trim(p_data->>''funding'')) returning','trim(p_data->>''funding''),coalesce(p_data->>''phase'',''active'')) returning');
  src:=replace(src,'''lead'',x.lead=actor) from resourcehub_private.research_projects x',$patch$'lead',x.lead=actor,
      'phase',x.phase,'budget',x.budget,'spent',(totals->>'actual')::numeric+(totals->>'planned')::numeric+(totals->>'adjustments')::numeric,
      'unpriced',totals->'unpriced','due',progress.due,'done',progress.done,'total',progress.total)
      from resourcehub_private.research_projects x
      cross join lateral resourcehub_private.project_statement(x.id) totals
      cross join lateral (select min(e.due) filter(where e.completed_at is null) due,count(e.completed_at) done,count(*) total
        from resourcehub_private.project_entries e where e.project_id=x.id and e.kind='Milestone') progress$patch$);
  src:=replace(src,'''lead'',actor=p.lead,',$patch$'lead',actor=p.lead,
      'history',case when actor=p.lead then array(select to_jsonb(h)-'project_id' from resourcehub_private.proposal_history h
        where h.project_id=p.id order by h.revision desc limit 20) end,
      'suggestions',array(select jsonb_build_object('name',r.name,'id',r.id) from public.resources r
        join public.institutions i on i.id=r.institution_id and i.is_active
        where r.listed and not r.under_repair and r.archived_at is null and r.availability<>'unavailable'
          and exists(select from regexp_split_to_table(lower(r.name||' '||r.category),'[^[:alnum:]]+') term
            where length(term)>=5 and strpos(lower(p.name||' '||p.proposal),term)>0)
        order by r.name,r.id limit 3),$patch$);
  -- This case is after the lead-only check and the project row lock.
  src:=replace(src,'when ''budget'' then',$patch$when 'revise' then
    if p.revision is distinct from (p_data->>'revision')::integer then raise exception 'Another revision was saved. Reload before editing.'; end if;
    if char_length(trim(p_data->>'proposal')) not between 20 and 4000 or p_data->>'proposal' is null then
      raise exception 'Enter a proposal of 20 to 4,000 characters.'; end if;
    insert into resourcehub_private.proposal_history(project_id,revision,proposal,phase) values(p.id,p.revision,p.proposal,p.phase);
    update resourcehub_private.research_projects set proposal=trim(p_data->>'proposal'),phase=p_data->>'phase',revision=revision+1 where id=p.id;
    insert into resourcehub_private.pilot_history(actor,action,target) values(actor,'project revised',p.id);
  when 'budget' then$patch$);
  execute src;
end $$;
