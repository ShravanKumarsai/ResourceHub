-- A reserved key keeps clients that know only "kind" isolated from new drafts.
alter table resourcehub_private.case_drafts
  add column draft_id uuid not null default '00000000-0000-4000-8000-000000000000',
  drop constraint case_drafts_pkey,
  add primary key(user_id,kind,draft_id);
create index draft_recency on resourcehub_private.case_drafts(user_id,updated_at desc);
alter table resourcehub_private.access_applications add column submission_id uuid;
create unique index one_submission_per_draft on resourcehub_private.access_applications(user_id,submission_id)
  where submission_id is not null;

-- Keep all existing case validation, staff assurance and ownership checks. Fail
-- rather than install a partial update if the baseline functions have changed.
do $migration$
declare src text;
begin
  src:=pg_get_functiondef('resourcehub_private.case_workflow(text,jsonb)'::regprocedure);
  if position('on conflict(user_id,kind)' in src)=0 or position('where user_id=actor and kind=k;' in src)=0
    or position('if actor is null then raise exception ''Sign in to continue.''; end if;' in src)=0 then
    raise exception 'Unexpected case workflow version';
  end if;
  src:=replace(src,'if actor is null then raise exception ''Sign in to continue.''; end if;',$part$
    if actor is null or resourcehub_private.staff_assured(false) is not true then
      raise exception 'Sign in to continue.' using errcode='42501';
    end if;$part$);
  src:=replace(src,'on conflict(user_id,kind)','on conflict(user_id,kind,draft_id)');
  src:=replace(src,'where user_id=actor and kind=k;', $part$where user_id=actor and kind=k
    and draft_id=coalesce((p_data->>'draft_id')::uuid,'00000000-0000-4000-8000-000000000000')
    and (not (p_data ? 'version') or updated_at=(p_data->>'version')::timestamptz);
    if not found and p_data ? 'version' then raise exception 'Reload this draft.' using errcode='40001'; end if;$part$);
  execute src;
  src:=pg_get_functiondef('resourcehub_private.case_change(text,jsonb)'::regprocedure);
  if position('submitted:=resourcehub_private.submit_access(d);' in src)=0 or position('delete from resourcehub_private.case_drafts where user_id=actor and kind=d->>''kind'';' in src)=0 then
    raise exception 'Unexpected case submission version';
  end if;
  src:=replace(src,'submitted:=resourcehub_private.submit_access(d);',$part$
    if d->>'draft_id' is not null then
      perform pg_advisory_xact_lock(hashtextextended(actor::text||(d->>'draft_id')::uuid::text,0));
      select id into submitted from resourcehub_private.access_applications
        where user_id=actor and submission_id=(d->>'draft_id')::uuid and kind=d->>'kind';
      if found then return submitted; end if;
      if (select updated_at from resourcehub_private.case_drafts where user_id=actor and kind=d->>'kind'
        and draft_id=(d->>'draft_id')::uuid for update) is distinct from (d->>'version')::timestamptz then
        raise exception 'This draft changed. Reload before submitting.' using errcode='40001';
      end if;
    end if;
    submitted:=resourcehub_private.submit_access(d-'version'-'draft_id');
    if d->>'draft_id' is not null and (d->>'draft_id')::uuid <> '00000000-0000-4000-8000-000000000000' then
      update resourcehub_private.access_applications set submission_id=(d->>'draft_id')::uuid
        where id=submitted and user_id=actor;
    end if;$part$);
  src:=replace(src,'delete from resourcehub_private.case_drafts where user_id=actor and kind=d->>''kind'';',
    $part$delete from resourcehub_private.case_drafts where user_id=actor and kind=d->>'kind'
      and draft_id=coalesce((d->>'draft_id')::uuid,'00000000-0000-4000-8000-000000000000');$part$);
  execute src;
  src:=pg_get_functiondef('resourcehub_private.case_page(jsonb,boolean)'::regprocedure);
  if position('draft||jsonb_build_object(''updated_at'',updated_at)' in src)=0 then raise exception 'Unexpected case page'; end if;
  execute replace(src,'draft||jsonb_build_object(''updated_at'',updated_at)',
    'draft||jsonb_build_object(''draft_id'',draft_id,''updated_at'',updated_at)');
  src:=pg_get_functiondef('resourcehub_private.today_agenda()'::regprocedure);
  execute replace(src,$part$'drafts',array(select d.kind$part$,$part$
    'draft_items',array(select jsonb_build_object('kind',d.kind,'id',d.draft_id,'name',coalesce(d.draft#>>'{details,project}',i.name,d.draft#>>'{details,name}'))
      from resourcehub_private.case_drafts d left join public.institutions i on i.id=(d.draft->>'institution_id')::uuid
      where d.user_id=actor_id order by d.updated_at desc),
    'drafts',array(select d.kind$part$);
end $migration$;

create or replace function resourcehub_private.save_personal_draft(p_data jsonb,p_version timestamptz)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); category text:=p_data->>'kind'; details jsonb:=p_data->'details';
  key_id uuid:=coalesce((p_data->>'draft_id')::uuid,'00000000-0000-4000-8000-000000000000');
  observed timestamptz;
begin
  if actor is null or resourcehub_private.staff_assured(false) is not true then
    raise exception 'Please sign in again.' using errcode='42501';
  end if;
  if jsonb_typeof(details) is distinct from 'object' or exists(
    select from jsonb_each(details) e where jsonb_typeof(e.value)<>'string' or e.key not in
      ('name','domain','website','city','description','student_id','department','year',
       'project','proposal','funding','project_id','affiliation','orcid','experience')
  ) then raise exception 'Invalid draft fields.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||key_id::text,0));
  select updated_at into observed from resourcehub_private.case_drafts
    where user_id=actor and kind=category and draft_id=key_id for update;
  if observed is distinct from p_version or exists(select from resourcehub_private.access_applications
      where user_id=actor and submission_id=key_id) then
    raise exception 'Draft changed or removed.' using errcode='40001';
  end if;
  insert into resourcehub_private.case_drafts(user_id,kind,draft_id,draft,updated_at)
    values(actor,category,key_id,jsonb_build_object('kind',category,'details',details,
      'institution_id',nullif(p_data->>'institution_id','')::uuid,'resource_id',nullif(p_data->>'resource_id','')::uuid,
      'home_id',nullif(p_data->>'home_id','')::uuid,'valid_from',nullif(p_data->>'valid_from','')::date,
      'valid_until',nullif(p_data->>'valid_until','')::date),clock_timestamp())
    on conflict(user_id,kind,draft_id) do update set draft=excluded.draft,updated_at=clock_timestamp()
    returning updated_at into observed;
  return observed;
end $$;
