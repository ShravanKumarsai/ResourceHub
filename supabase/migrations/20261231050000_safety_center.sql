create table resourcehub_private.privacy_events(
 id bigint generated always as identity primary key, person uuid not null,
 decision boolean not null, version text not null, recorded timestamptz not null default now()
);
create index privacy_recent on resourcehub_private.privacy_events(person,recorded desc);
create table resourcehub_private.disputes(
 id uuid primary key default gen_random_uuid(), person uuid not null, campus uuid not null references public.institutions,
 concern text not null check(length(trim(concern)) between 12 and 600), created_at timestamptz not null default now(),
 outcome text check(length(trim(outcome)) between 12 and 600), resolved_at timestamptz, reviewer uuid
);
create unique index dispute_open on resourcehub_private.disputes(person,campus) where resolved_at is null;
create index dispute_campus on resourcehub_private.disputes(campus);
alter table resourcehub_private.privacy_events enable row level security;
alter table resourcehub_private.disputes enable row level security;
revoke all on resourcehub_private.privacy_events,resourcehub_private.disputes from public,anon,authenticated,service_role;

-- One timestamp, no files or identities. Only the existing service entry point may write it.
create table resourcehub_private.scanner_status(
 singleton boolean primary key check(singleton), checked_at timestamptz not null
);
alter table resourcehub_private.scanner_status enable row level security;
revoke all on resourcehub_private.scanner_status from public,anon,authenticated,service_role;

-- Keep the existing retention policy but exclude all evidence subject to an open dispute.
alter function resourcehub_private.scan_evidence(text,jsonb) rename to evidence_policy;
revoke all on function resourcehub_private.evidence_policy(text,jsonb) from public,anon,authenticated,service_role;
create function resourcehub_private.scan_evidence(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare candidates jsonb;
begin
 candidates:=resourcehub_private.evidence_policy(p_action,p_data);
 if p_action='pending' then
  insert into resourcehub_private.scanner_status values(true,now())
    on conflict(singleton) do update set checked_at=now()
    where resourcehub_private.scanner_status.checked_at<now()-interval '1 minute';
 end if;
 if p_action<>'retention' then return candidates; end if;
 return to_jsonb(array(select e from jsonb_array_elements(candidates) e where not exists(
   select from storage.objects o join resourcehub_private.disputes d on d.person::text=split_part(o.name,'/',1)
   where o.id=(e->>'id')::uuid and d.resolved_at is null)));
end $$;
create or replace function public.scan_evidence(p_action text,p_data jsonb) returns jsonb language sql set search_path='' begin atomic
 select resourcehub_private.scan_evidence(p_action,p_data);
end;
revoke all on function resourcehub_private.scan_evidence(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.scan_evidence(text,jsonb) to service_role;

create function resourcehub_private.safety_center(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid; target uuid:=(p_data->>'id')::uuid;
 cid uuid:=(p_data->>'campus')::uuid; operator_ok boolean; note text:=trim(p_data->>'note');
begin
 if actor is null or resourcehub_private.staff_assured(false) is not true then raise insufficient_privilege; end if;
 operator_ok:=resourcehub_private.staff_assured(true) is true and exists(select from resourcehub_private.pilot_operators where person=actor and until_at>now());
 if p_action='account' then
  return jsonb_build_object('operator',operator_ok,
    'devices',array(select jsonb_build_object('id',s.id,'current',s.id=sid,'agent',left(coalesce(s.user_agent,'Unknown device'),180),
      'created',s.created_at,'seen',coalesce(s.refreshed_at::timestamptz,s.updated_at,s.created_at))
     from auth.sessions s where s.user_id=actor and (s.not_after is null or s.not_after>now()) order by s.created_at desc limit 100),
    'history',array(select jsonb_build_object('decision',decision,'version',version,'date',recorded) from resourcehub_private.privacy_events
     where person=actor order by id desc limit 50),
    'events',array(select jsonb_build_object('event',payload->>'action','date',created_at) from auth.audit_log_entries
     where payload->>'actor_id'=actor::text and created_at>now()-interval '30 days' order by created_at desc limit 25),
    'campuses',array(select jsonb_build_object('id',i.id,'name',i.name) from public.institutions i where i.id in
      (select institution_id from public.institution_memberships where user_id=actor union select institution_id from resourcehub_private.access_applications where user_id=actor)),
    'disputes',array(select jsonb_build_object('id',id,'note',concern,'date',created_at,'outcome',outcome)
     from resourcehub_private.disputes where person=actor order by created_at desc));
 elsif p_action='revoke' then
  if sid is null or target=sid or not exists(select from auth.sessions where id=sid and user_id=actor) then raise insufficient_privilege; end if;
  delete from auth.sessions where id=target and user_id=actor;
  if not found then raise insufficient_privilege; end if;
 elsif p_action='consent' then
  if coalesce(p_data->>'decision','') not in ('yes','no') then raise insufficient_privilege; end if;
  if exists(select from resourcehub_private.privacy_events where person=actor and recorded>now()-interval '1 hour' offset 9)
   then raise exception 'Please wait before changing your preference again.'; end if;
  insert into resourcehub_private.privacy_events(person,decision,version) values(actor,p_data->>'decision'='yes','research contact v1');
 elsif p_action='dispute' then
  if not exists(select from public.institution_memberships where user_id=actor and institution_id=cid)
    and not exists(select from resourcehub_private.access_applications where user_id=actor and institution_id=cid) then raise insufficient_privilege; end if;
  insert into resourcehub_private.disputes(person,campus,concern) values(actor,cid,note);
 elsif operator_ok and p_action='resolve' then
  if note is null then raise insufficient_privilege; end if;
  update resourcehub_private.disputes set outcome=note,resolved_at=now(),reviewer=actor
    where id=target and person<>actor and resolved_at is null;
  if not found then raise insufficient_privilege; end if;
 elsif operator_ok and p_action='network' then
  return jsonb_build_object(
    'universities',(select count(*) from public.institutions where is_active),
    'listed',(select count(*) from public.resources where listed and archived_at is null),
    'completed',(select count(*) from public.bookings where status='completed'),
    'failed',(select count(*) from auth.audit_log_entries where created_at>now()-interval '24 hours' and payload->>'action' in ('login_failed','failed_login','invalid_login','login_failure')),
    'privileged',array(select jsonb_build_object('event',action,'date',recorded) from resourcehub_private.pilot_history order by recorded desc limit 20),
    'disputes',array(select jsonb_build_object('id',d.id,'name',i.name,'date',d.created_at,'note',d.concern)
     from resourcehub_private.disputes d join public.institutions i on i.id=d.campus where d.resolved_at is null and d.person<>actor order by d.created_at),
    'scanner',(select jsonb_build_object(
        'polled',(select checked_at from resourcehub_private.scanner_status),
        'pending',count(*) filter(where c.clean is null),
        'late',count(*) filter(where c.clean is null and o.updated_at<now()-interval '30 minutes'),
        'blocked',count(*) filter(where c.clean=false),'clean',count(*) filter(where c.clean),
        'latest',max(c.scanned_at)) from storage.objects o left join resourcehub_private.document_checks c
      on c.object_id=o.id and c.generation=coalesce(nullif(o.version,''),extract(epoch from o.updated_at)::text) where o.bucket_id='access-evidence'));
 elsif p_action='find' then
  if coalesce(length(trim(p_data->>'q')),0) not between 2 and 120 then return '[]'; end if;
  return to_jsonb(array(select to_jsonb(hits) from (
    (select 'resource' kind,id,name from public.resources where listed and archived_at is null
     and strpos(lower(name),lower(p_data->>'q'))>0 and institution_id in (select id from public.institutions where is_active) order by name limit 4)
    union all
    (select 'booking',b.id,r.name||' · '||b.status||' · '||to_char(b.starts_at at time zone 'Asia/Kolkata','DD Mon HH24:MI')
     from public.bookings b join public.resources r on r.id=b.resource_id where b.requester_user_id=actor
     and resourcehub_private.has_active_resource_role(b.institution_id,'student')
     and strpos(lower(r.name||' '||b.status||' '||b.id),lower(p_data->>'q'))>0 order by b.starts_at desc limit 4)
    union all
    (select 'application',a.id,i.name||' · '||a.kind||' · '||a.status from resourcehub_private.access_applications a
     join public.institutions i on i.id=a.institution_id where a.user_id=actor and strpos(lower(i.name||' '||a.kind||' '||a.status),lower(p_data->>'q'))>0
     order by a.created_at desc limit 4)
   ) hits));
 else raise insufficient_privilege; end if;
 return 'true';
end $$;
create function public.safety_center(p_action text,p_data jsonb) returns jsonb language sql set search_path='' begin atomic
 select resourcehub_private.safety_center(p_action,p_data);
end;
revoke all on function public.safety_center(text,jsonb),resourcehub_private.safety_center(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.safety_center(text,jsonb),resourcehub_private.safety_center(text,jsonb) to authenticated;
