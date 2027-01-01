-- A refreshed access token is not proof of a new sign-in. Use the session's original start.
do $$
declare src text:=pg_get_functiondef('resourcehub_private.safety_center(text,jsonb)'::regprocedure);
begin
  if position('if p_action in (''operator'',''resolve'') then' in src)=0 then raise exception 'Unexpected safety center'; end if;
  src:=replace(src,'if p_action in (''operator'',''resolve'') then',$patch$
  if p_action in ('recent','revoke') then
    if not exists(select from auth.sessions s where s.id=current_session and s.user_id=actor_id
      and s.created_at between now()-interval '15 minutes' and now() and (s.not_after is null or s.not_after>now())) then
      if p_action='recent' then return 'false'; end if;
      raise exception 'Please sign in again to manage devices.' using errcode='42501';
    end if;
    if p_action='recent' then return 'true'; end if;
  end if;
  if p_action in ('operator','resolve') then$patch$);
  src:=replace(src,'''device'',case when s.user_agent',$patch$'ends',s.not_after,
        'browser',case when s.user_agent ~* '(Edg|EdgiOS|EdgA)/' then 'Edge'
          when s.user_agent ~* '(Firefox|FxiOS)/' then 'Firefox'
          when s.user_agent ~* '(Chrome|CriOS)/' then 'Chrome'
          when s.user_agent ~* 'Safari/' then 'Safari' end,
        'device',case when s.user_agent$patch$);
  execute src;

  -- Enforce the same limit for authenticated callers using the RPC directly.
  src:=pg_get_functiondef('resourcehub_private.research_hub(text,jsonb)'::regprocedure);
  if position('when ''export'' then' in src)=0 then raise exception 'Unexpected export function'; end if;
  execute replace(src,'when ''export'' then',$patch$when 'export' then
    if resourcehub_private.safety_center('recent','{}'::jsonb) is distinct from 'true'::jsonb then
      raise exception 'Please sign in again to export.' using errcode='42501';
    end if;$patch$);

  src:=pg_get_functiondef('resourcehub_private.campus_review_counts(uuid)'::regprocedure);
  if position('''overdue'',(select count(*)' in src)=0 then raise exception 'Unexpected metrics'; end if;
  execute replace(src,'''overdue'',(select count(*)',$patch$'expiring',(select count(*) from resourcehub_private.access_applications a
      where a.institution_id=p_campus and a.status='approved' and a.kind in ('visit','researcher')
        and a.valid_until between (now() at time zone 'Asia/Kolkata')::date and (now() at time zone 'Asia/Kolkata')::date+14),
    'scheduled',(select count(*) from public.bookings b where b.institution_id=p_campus and b.status='approved'
      and b.starts_at>=now() and b.starts_at<now()+interval '7 days'),
    'turnaround',(select round(avg(extract(epoch from (d.decision-a.created_at)))/86400,1)
      from resourcehub_private.access_applications a cross join lateral
        (select min(h.changed_at) decision from resourcehub_private.case_history h where h.application_id=a.id
          and h.stage in ('approved','rejected')) d
      where a.institution_id=p_campus and d.decision>=now()-interval '30 days'),
    'overdue',(select count(*)$patch$);

  src:=pg_get_functiondef('resourcehub_private.campus_access(text,jsonb)'::regprocedure);
  if position('if p_action in (''directory'',''owner'') then' in src)=0 then raise exception 'Unexpected campus function'; end if;
  execute replace(src,'if p_action in (''directory'',''owner'') then',$patch$
  if p_action='reminder_counts' then
    if actor is null or resourcehub_private.staff_assured(false) is not true then raise exception 'Sign in required.' using errcode='42501'; end if;
    return jsonb_build_object(
      '/access',(select count(*) from resourcehub_private.access_applications a where a.user_id=actor and a.status='correction'),
      '/student/bookings',(select count(*) from public.waiting_list_entries w where w.requester_user_id=actor
        and w.status='offered' and w.offer_expires_at>now()),
      '/training',(select count(*) from public.training_tasks(false)));
  end if;
  if p_action in ('directory','owner') then$patch$);
end $$;

-- Publish only the existing recipient-scoped table on hosts with Realtime enabled.
-- Never broaden read permissions or publish grant, session, or draft tables.
do $$
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables)
     and not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    if not (select relrowsecurity from pg_class where oid='public.notifications'::regclass) then
      raise exception 'Recipient policies must be enabled for notifications';
    end if;
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
