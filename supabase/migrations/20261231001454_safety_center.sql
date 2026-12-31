create table resourcehub_private.research_consent (
  id bigint generated always as identity primary key,
  person uuid not null references public.profiles on delete cascade,
  revision integer not null check(revision>0),
  allowed boolean not null,
  decided_at timestamptz not null default clock_timestamp()
);
create index consent_by_person on resourcehub_private.research_consent(person,id desc);
create table resourcehub_private.safety_disputes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references resourcehub_private.access_applications,
  applicant uuid not null,
  summary text not null check(length(trim(summary)) between 12 and 1200),
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  reviewer uuid check(reviewer<>applicant),
  resolution text check(length(trim(resolution)) between 12 and 1200),
  check((resolved_at is null)=(reviewer is null) and (resolved_at is null)=(resolution is null))
);
create unique index dispute_open on resourcehub_private.safety_disputes(application_id) where resolved_at is null;
create index disputes_by_applicant on resourcehub_private.safety_disputes(applicant,opened_at desc);
create table resourcehub_private.scanner_health (
  singleton boolean primary key check(singleton),
  polled_at timestamptz not null
);
alter table resourcehub_private.research_consent enable row level security;
alter table resourcehub_private.safety_disputes enable row level security;
alter table resourcehub_private.scanner_health enable row level security;
revoke all on resourcehub_private.research_consent,resourcehub_private.safety_disputes,
  resourcehub_private.scanner_health from public,anon,authenticated,service_role;

-- Retention only inventories candidates. Include past, replaced and unattached
-- evidence under the applicant's prefix in the hold while a dispute is pending.
create or replace function resourcehub_private.scan_evidence(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_action='pending' then
    insert into resourcehub_private.scanner_health(singleton,polled_at) values(true,clock_timestamp())
      on conflict(singleton) do update set polled_at=greatest(excluded.polled_at,resourcehub_private.scanner_health.polled_at);
    return to_jsonb(array(select jsonb_build_object('id',o.id,'path',o.name,'generation',coalesce(nullif(o.version,''),extract(epoch from o.updated_at)::text))
      from storage.objects o where bucket_id='access-evidence' and not exists(select from resourcehub_private.document_checks c
        where c.object_id=o.id and c.generation=coalesce(nullif(o.version,''),extract(epoch from o.updated_at)::text)) order by created_at limit 25));
  elsif p_action='verdict' and jsonb_typeof(p_data->'clean')='boolean' then
    insert into resourcehub_private.document_checks as prior(object_id,generation,clean)
      select o.id,p_data->>'generation',(p_data->>'clean')::boolean from storage.objects o
      where bucket_id='access-evidence' and o.id=(p_data->>'id')::uuid and coalesce(nullif(o.version,''),extract(epoch from o.updated_at)::text)=p_data->>'generation'
      for share of o
      on conflict(object_id) do update set generation=excluded.generation,clean=excluded.clean,scanned_at=now()
        where prior.generation is distinct from excluded.generation;
    return to_jsonb(found);
  elsif p_action='retention' then
    -- Dry-run inventory only. Never remove evidence without the institution's authorization.
    return to_jsonb(array(select jsonb_build_object('id',o.id,'orphan',a.id is null,'created',o.created_at,'campus',a.institution_id)
      from storage.objects o left join resourcehub_private.access_applications a on a.document_path=o.name
      left join resourcehub_private.document_checks c on c.object_id=o.id
      where o.bucket_id='access-evidence' and not coalesce(c.held,false)
        and not exists(select from resourcehub_private.safety_disputes d
          where d.resolved_at is null and (d.applicant::text=split_part(o.name,'/',1) or d.application_id=a.id))
        and
       ((a.id is null and o.created_at<now()-interval '7 days') or
        (a.status in ('rejected','withdrawn','revoked','approved') and greatest(a.created_at::date,a.valid_until)<current_date-365
          and not exists(select from resourcehub_private.case_history h where h.application_id=a.id and h.changed_at>now()-interval '365 days')))
      order by o.created_at));
  end if;
  raise exception 'Invalid scanner operation.';
end $$;


create function resourcehub_private.safety_center(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  target_id uuid:=nullif(p_data->>'id','')::uuid;
  current_session uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
  sessions jsonb;
  history jsonb;
  failures bigint;
  health jsonb;
  dispute resourcehub_private.safety_disputes;
  decision boolean;
begin
  if actor_id is null or resourcehub_private.staff_assured(false) is not true or
    not exists(select from auth.users where id=actor_id and email_confirmed_at is not null) then
    raise exception 'Verified session required.' using errcode='42501';
  end if;
  if p_action in ('operator','resolve') then
    if resourcehub_private.staff_assured(true) is not true or not exists(
      select from resourcehub_private.pilot_operators where person=actor_id and until_at>now()) then
      raise exception 'Current operator access and MFA required.' using errcode='42501';
    end if;
    if p_action='resolve' then
      select * into dispute from resourcehub_private.safety_disputes d where d.id=target_id and d.resolved_at is null for update;
      if dispute.id is null or dispute.applicant=actor_id or exists(
        select from resourcehub_private.case_history h where h.application_id=dispute.application_id
          and h.actor_id=auth.uid()) or exists(
        select from resourcehub_private.pilot_history h where h.target=dispute.application_id and h.actor=actor_id
          and h.action in ('verify','reject')) then
        raise exception 'An independent reviewer must close this dispute.' using errcode='42501';
      end if;
      update resourcehub_private.safety_disputes set reviewer=actor_id,resolution=trim(p_data->>'note'),resolved_at=now()
        where id=target_id;
      insert into resourcehub_private.pilot_history(actor,action,target) values(actor_id,'dispute resolved',target_id);
      return 'true';
    end if;
    select jsonb_build_object(
      'polled',(select polled_at from resourcehub_private.scanner_health),
      'pending',count(*) filter(where c.object_id is null),
      'overdue',count(*) filter(where c.object_id is null and coalesce(o.updated_at,o.created_at)<now()-interval '30 minutes'),
      'blocked',count(*) filter(where not c.clean),
      'clean',count(*) filter(where c.clean)
    ) into health
    from storage.objects o left join resourcehub_private.document_checks c on c.object_id=o.id
      and c.generation=coalesce(nullif(o.version,''),extract(epoch from o.updated_at)::text)
    where o.bucket_id='access-evidence';
    return jsonb_build_object('scanner',health,
      'disputes',array(select jsonb_build_object('id',d.id,'application',d.application_id,'opened',d.opened_at,
        'summary',d.summary,'campus',i.name,'stage',a.status,'kind',a.kind,
        'conflict',d.applicant=actor_id or exists(select from resourcehub_private.case_history h
          where h.application_id=d.application_id and h.actor_id=auth.uid()) or exists(
            select from resourcehub_private.pilot_history ph where ph.target=d.application_id
              and ph.actor=actor_id and ph.action in ('verify','reject')))
        from resourcehub_private.safety_disputes d join resourcehub_private.access_applications a on a.id=d.application_id
          left join public.institutions i on i.id=a.institution_id
        where d.resolved_at is null order by d.opened_at),
      'activity',array(select jsonb_build_object('action',h.action,'at',h.recorded,'campus',i.name)
        from resourcehub_private.pilot_history h left join public.institutions i on i.id=h.campus
        where h.action not in ('privacy export','statement export') order by h.id desc limit 30));
  elsif p_action='dispute' then
    perform 1 from resourcehub_private.access_applications where id=target_id and user_id=actor_id for share;
    if not found then raise exception 'Application unavailable.' using errcode='42501'; end if;
    insert into resourcehub_private.safety_disputes(application_id,applicant,summary)
      values(target_id,actor_id,trim(p_data->>'note'));
    return 'true';
  elsif p_action='consent' then
    if jsonb_typeof(p_data->'allowed') is distinct from 'boolean' then raise exception 'Choose a preference.'; end if;
    decision:=(p_data->>'allowed')::boolean;
    perform 1 from public.profiles where id=actor_id for update;
    if (select allowed from resourcehub_private.research_consent where person=actor_id and revision=1 order by id desc limit 1)
        is distinct from decision then
      insert into resourcehub_private.research_consent(person,revision,allowed) values(actor_id,1,decision);
    end if;
    return 'true';
  elsif p_action='revoke' then
    if current_session is null or current_session=target_id or not exists(
      select from auth.sessions s where s.user_id=actor_id and s.id=current_session
        and (s.not_after is null or s.not_after>now())) then
      raise exception 'Use a current session to revoke another device.' using errcode='42501';
    end if;
    delete from auth.sessions s where s.id=target_id and s.user_id=actor_id;
    if not found then raise exception 'Session unavailable.' using errcode='42501'; end if;
    insert into resourcehub_private.pilot_history(actor,action) values(actor_id,'session revoked');
    return 'true';
  elsif p_action='mine' then
    begin
      select to_jsonb(array(select jsonb_build_object('id',s.id,'current',s.id=current_session,
        'device',case when s.user_agent ilike '%android%' then 'Android'
          when s.user_agent ilike '%iphone%' then 'iPhone' when s.user_agent ilike '%ipad%' then 'iPad'
          when s.user_agent ilike '%windows%' then 'Windows' when s.user_agent ilike '%macintosh%' then 'Mac'
          when s.user_agent ilike '%linux%' then 'Linux' else 'Browser' end,
        'started',s.created_at,'updated',coalesce(s.updated_at,s.created_at))
        from auth.sessions s where s.user_id=actor_id and (s.not_after is null or s.not_after>now())
        order by (s.id=current_session) desc,coalesce(s.updated_at,s.created_at) desc limit 100)) into sessions;
    exception when insufficient_privilege or undefined_table or undefined_column then
      sessions:=null;
    end;
    begin
      with recent as (
        select e.payload->>'action' as event,e.created_at as happened from auth.audit_log_entries e
        where e.payload->>'actor_id'=actor_id::text and e.created_at>=now()-interval '30 days'
          and e.payload->>'action' in ('login','logout','login_failed','failed_login','user_recovery_requested',
            'user_modified','mfa_factor_verified','mfa_factor_deleted','mfa_factor_enrolled')
      )
      select to_jsonb(array(select to_jsonb(r) from recent r order by happened desc limit 20)),
        count(*) filter(where event in ('login_failed','failed_login')) into history,failures from recent;
    exception when insufficient_privilege or undefined_table or undefined_column then
      history:=null;
      failures:=null;
    end;
    return jsonb_build_object('sessions',sessions,'events',history,'failures',failures,
      'preferences',array(select jsonb_build_object('revision',revision,'allowed',allowed,'at',decided_at)
        from resourcehub_private.research_consent where person=actor_id order by id desc limit 30),
      'applications',array(select jsonb_build_object('id',a.id,'name',i.name,'kind',a.kind,'at',a.created_at)
        from resourcehub_private.access_applications a left join public.institutions i on i.id=a.institution_id
        where a.user_id=actor_id and not exists(select from resourcehub_private.safety_disputes d
          where d.application_id=a.id and d.resolved_at is null) order by a.created_at desc),
      'disputes',array(select jsonb_build_object('id',d.id,'application',d.application_id,'opened',d.opened_at,
        'summary',d.summary,'resolved',d.resolved_at,'resolution',d.resolution)
        from resourcehub_private.safety_disputes d where d.applicant=actor_id order by d.opened_at desc));
  end if;
  raise exception 'Unknown security action.';
end $$;
create function public.safety_center(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select resourcehub_private.safety_center(p_action,p_data)
$$;
revoke all on function public.safety_center(text,jsonb),resourcehub_private.safety_center(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.safety_center(text,jsonb),resourcehub_private.safety_center(text,jsonb)
  to authenticated;
