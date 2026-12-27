-- Run with a trusted database operator account. This report does not grant
-- access or remove any files. Allow two days for interrupted forms and retries.
-- A row means "investigate", never "safe to delete". Check legal holds, active
-- investigations and pending uploads with the retention owner before any action.
begin read only;
set local statement_timeout = '20s';
with candidates as (
  select o.id, o.bucket_id, o.name,
    (to_jsonb(o)->>'created_at')::timestamptz as created_at,
    (to_jsonb(o)->>'updated_at')::timestamptz as updated_at
  from storage.objects o
  where o.bucket_id in ('resource-images','handover-evidence','incident-evidence')
)
select o.bucket_id, o.id as object_id, o.created_at, o.updated_at
from candidates o
where o.created_at < now() - interval '48 hours'
  and coalesce(o.updated_at,o.created_at) < now() - interval '48 hours'
  and not exists (select from public.condition_reports c where c.evidence_paths @> array[o.name])
  and not exists (select from public.incidents i where i.evidence_paths @> array[o.name])
  and not exists (select from public.resources r where r.image_path=o.name)
order by o.created_at,o.id
limit 500;
rollback;
