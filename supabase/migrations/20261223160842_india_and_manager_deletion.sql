-- Keep instants intact. Change only the clock used to calculate local days and slots.
alter table resourcehub_private.institution_accountability_settings alter column timezone set default 'Asia/Kolkata';
alter table public.handover_records alter column timezone set default 'Asia/Kolkata';

create function resourcehub_private.initialise_lab_clock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into resourcehub_private.institution_accountability_settings(institution_id, timezone)
    values(new.id, 'Asia/Kolkata') on conflict(institution_id) do nothing;
  return new;
end;
$$;
revoke all on function resourcehub_private.initialise_lab_clock() from public, anon, authenticated, service_role;
create trigger initialise_lab_clock after insert on public.institutions
  for each row execute function resourcehub_private.initialise_lab_clock();

insert into resourcehub_private.institution_accountability_settings(institution_id, timezone)
  select id, 'Asia/Kolkata' from public.institutions
  on conflict(institution_id) do update set timezone = excluded.timezone;
alter table resourcehub_private.institution_accountability_settings
  add constraint institution_india_time check (timezone = 'Asia/Kolkata');

-- Once the parent has gone, normal Storage ownership policies no longer match.
-- Authorise cleanup of only the exact objects of this listing, for ten minutes.
create table resourcehub_private.retired_uploads (
  object_id uuid primary key,
  actor_id uuid not null,
  expires_at timestamptz not null default (now() + interval '10 minutes')
);
alter table resourcehub_private.retired_uploads enable row level security;
revoke all on resourcehub_private.retired_uploads from public, anon, authenticated, service_role;

create function resourcehub_private.can_clear_upload(p_object uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from resourcehub_private.retired_uploads
    where object_id=p_object and actor_id=auth.uid() and expires_at > now());
$$;
revoke all on function resourcehub_private.can_clear_upload(uuid) from public, anon, authenticated, service_role;
grant execute on function resourcehub_private.can_clear_upload(uuid) to authenticated;
create policy "Inspect retired resource images for cleanup" on storage.objects
  for select to authenticated using (bucket_id='resource-images' and resourcehub_private.can_clear_upload(id));
create policy "Clear retired resource images" on storage.objects
  for delete to authenticated using (bucket_id='resource-images' and resourcehub_private.can_clear_upload(id));

create function resourcehub_private.delete_owned_resource(p_resource_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  target public.resources%rowtype;
  paths text[];
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('resource-retirement:' || p_resource_id::text,0));
  select * into target from public.resources r where r.id=p_resource_id and r.owner_user_id=auth.uid()
    and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner') for update;
  if not found then
    raise exception 'Resource not found or not owned.' using errcode='42501';
  end if;
  if exists(select from public.bookings where resource_id=p_resource_id)
     or exists(select from public.incidents where resource_id=p_resource_id)
     or exists(select from public.waiting_list_entries where resource_id=p_resource_id)
     or exists(select from resourcehub_private.asset_clearance where resource_id=p_resource_id)
     or exists(select from resourcehub_private.asset_log where resource_id=p_resource_id)
     or exists(select from resourcehub_private.maintenance_windows where resource_id=p_resource_id) then
    raise exception 'Resource has protected history.' using errcode='23514';
  end if;

  delete from resourcehub_private.retired_uploads where expires_at <= now();
  with photos as (
    select id, name from storage.objects
    where bucket_id='resource-images' and split_part(name,'/',1)=p_resource_id::text
      and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$'
  ), granted as (
    insert into resourcehub_private.retired_uploads(object_id,actor_id)
    select id, auth.uid() from photos returning object_id
  )
  select coalesce(array_agg(name),array[]::text[]) into paths from photos join granted on id=object_id;

  delete from public.resource_favorites where resource_id=p_resource_id;
  -- Preserve institutional audit records without a dangling resource link.
  update public.activity_events set resource_id=null where resource_id=p_resource_id;
  delete from public.resources where id=p_resource_id;
  return paths;
end;
$$;
create function public.delete_owned_resource(p_resource_id uuid)
returns text[] language sql security invoker set search_path = ''
begin atomic
  select resourcehub_private.delete_owned_resource(p_resource_id);
end;
revoke all on function resourcehub_private.delete_owned_resource(uuid), public.delete_owned_resource(uuid)
  from public, anon, authenticated, service_role;
grant execute on function resourcehub_private.delete_owned_resource(uuid), public.delete_owned_resource(uuid)
  to authenticated;
