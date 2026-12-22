-- Keep role checks consistent across workspace RLS and administrator RPCs.
-- An institution can be deactivated while memberships are still marked active.
create or replace function resourcehub_private.is_institution_admin(p_institution_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select resourcehub_private.has_active_resource_role(p_institution_id, 'institution_admin');
$$;

revoke all on function resourcehub_private.is_institution_admin(uuid)
  from public, anon, service_role;
grant execute on function resourcehub_private.is_institution_admin(uuid) to authenticated;

alter table resourcehub_private.notification_scheduled_events enable row level security;

-- A public image URL remains public. Only list linked images from visible
-- listings, plus the owner's unlinked uploads so they can manage drafts.
alter policy "Resource images are publicly readable" on storage.objects
using (
  bucket_id = 'resource-images'
  and exists (
    select 1 from public.resources as resource
    where resource.listed and resource.archived_at is null
      and resource.image_path = storage.objects.name
  )
);
create policy "Owners can inspect their own resource uploads"
on storage.objects for select to authenticated
using (
  bucket_id = 'resource-images'
  and exists (
    select 1 from public.resources as resource
    where resource.id::text = split_part(storage.objects.name, '/', 1)
      and resource.owner_user_id = (select auth.uid())
      and resourcehub_private.has_active_resource_role(resource.institution_id, 'resource_owner')
  )
);

-- A manager may read only attachments actually submitted with the report.
-- Resolve the exact object key against stored paths. The old join's unqualified
-- "name" resolved to resources.name instead of storage.objects.name.
-- Admins can inspect submitted evidence without broadening condition-report RLS.
create function resourcehub_private.can_inspect_handover_evidence(p_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.condition_reports as report
    join public.bookings as booking on booking.id = report.booking_id
    join public.resources as resource on resource.id = booking.resource_id
    where report.evidence_paths @> array[p_path]
      and (
        resourcehub_private.is_institution_admin(booking.institution_id)
        or (
          resource.owner_user_id = auth.uid()
          and resourcehub_private.has_active_resource_role(booking.institution_id, 'resource_owner')
        )
      )
  );
$$;
revoke all on function resourcehub_private.can_inspect_handover_evidence(text)
  from public, anon, service_role;
grant execute on function resourcehub_private.can_inspect_handover_evidence(text)
  to authenticated;

create index condition_reports_evidence_paths_idx on public.condition_reports using gin (evidence_paths);
create index incidents_evidence_paths_idx on public.incidents using gin (evidence_paths);

-- Uploaders retain access to their own staged files for retries/cleanup.
-- Existing INSERT policies bind the fourth path segment to auth.uid().
alter policy "Students and managers can view handover evidence" on storage.objects
using (
  bucket_id = 'handover-evidence'
  and (
    split_part(storage.objects.name, '/', 4) = (select auth.uid())::text
    or resourcehub_private.can_inspect_handover_evidence(storage.objects.name)
  )
);

alter policy "Incident participants and managers can view evidence" on storage.objects
using (
  bucket_id = 'incident-evidence'
  and (
    split_part(storage.objects.name, '/', 4) = (select auth.uid())::text
    or exists (
      select 1 from public.incidents as incident
      where incident.evidence_paths @> array[storage.objects.name]
    )
  )
);
