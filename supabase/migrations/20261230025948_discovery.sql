-- Public facts and only the caller's eligibility. Opening hints never confer
-- access and always originate in the invoker's existing campus schedule.
create function resourcehub_private.catalogue_fit(p_resource uuid,p_day date,p_slot jsonb,p_minutes integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  r public.resources;
  q jsonb;
  start_at timestamptz;
  end_at timestamptz;
  member uuid;
  ready boolean:=false;
  cleared boolean:=false;
begin
  select item.* into r from public.resources item join public.institutions i on i.id=item.institution_id
    where item.id=p_resource and item.listed and item.archived_at is null and i.is_active;
  if not found then return null; end if;
  if p_minutes not between 15 and 1440 or p_minutes%15<>0 then return null; end if;
  start_at:=(p_day+coalesce((p_slot->>'start')::time,'00:00'::time)) at time zone 'Asia/Kolkata';
  end_at:=start_at+make_interval(mins=>p_minutes);
  q:=resourcehub_private.access_quote(r,auth.uid(),start_at,end_at);
  if (q->>'allowed')::boolean and p_slot->>'kind' in ('match','nearby')
    and p_minutes<=r.max_duration_hours*60 and not r.under_repair and r.availability<>'unavailable' then
    select id into member from public.institution_memberships where institution_id=r.institution_id
      and user_id=auth.uid() and status='active';
    cleared:=resourcehub_private.has_clearance(r,member,auth.uid(),end_at);
    ready:=cleared and not resourcehub_private.in_maintenance(r.id,start_at,end_at)
      and resourcehub_private.in_booking_hours(r.institution_id,start_at,end_at);
  end if;
  return jsonb_build_object('researchers',q->>'mode' in ('external','restricted'),
    'partner',q->>'mode' in ('external','partners'),
    'training',resourcehub_private.asset_review_required(r) or coalesce(cardinality(r.training),0)>0,
    'mine',ready and p_slot->>'kind'='match','slot',case when ready then p_slot end,
    'allowed',q->'allowed','cleared',cleared,'day',p_day,
    'rate',case when (q->>'allowed')::boolean then q->'hourly_rate' end,
    'setup',coalesce((select turnaround from resourcehub_private.lab_units where resource_id=r.id),0),
    'days',(select review_days from public.institutions where id=r.institution_id),
    'prep',(select line from unnest(r.instructions) line where line ~* '^sample prep(aration)?:' limit 1));
end $$;
create function public.catalogue_fit(p_resource uuid,p_day date,p_from time,p_until time,p_minutes integer)
returns jsonb language sql stable security invoker set search_path=''
begin atomic
  select resourcehub_private.catalogue_fit(p_resource,coalesce(p_day,(now() at time zone 'Asia/Kolkata')::date),
    public.catalogue_window(p_resource,coalesce(p_day,(now() at time zone 'Asia/Kolkata')::date),p_from,p_until,p_minutes),p_minutes);
end;
revoke all on function public.catalogue_fit(uuid,date,time,time,integer),resourcehub_private.catalogue_fit(uuid,date,jsonb,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.catalogue_fit(uuid,date,time,time,integer),resourcehub_private.catalogue_fit(uuid,date,jsonb,integer)
  to anon,authenticated;

-- Keep facets and pagination consistent by applying access before ranking.
-- Staff curate aliases through each listing's use_cases and preparation notes.
do $$
declare src text:=pg_get_functiondef('public.search_resource_catalogue(jsonb)'::regprocedure);
begin
  src:=replace(src,$find$array_to_string(r.use_cases,' ')$find$,$new$array_to_string(r.use_cases,' '),
      array_to_string(r.instructions,' '),
      case when concat_ws(' ',r.name,r.category,r.description) ~* '\m(sem|afm|scanning electron|atomic force)\M'
        then 'surface imaging surface morphology topography' end,
      case when concat_ws(' ',r.name,r.category) ~* '\m(ftir|raman|spectrometer)\M'
        then 'chemical identification molecular spectroscopy' end,
      case when r.name ~* '\m(3d printer|additive manufacturing)\M' then 'rapid prototyping print prototype' end$new$);
  -- Without a date the personal filter still honors the time and duration for today.
  src:=replace(src,'  words := lower(', $new$  if auth.uid() is not null and visit is null and (filters->'access') ? 'mine' then
    visit:=(now() at time zone 'Asia/Kolkata')::date;
    if filters->>'minutes' ~ '^[0-9]{1,4}$' then minutes:=(filters->>'minutes')::integer; end if;
    if filters->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then earliest:=(filters->>'start')::time; end if;
    if filters->>'until' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then latest:=(filters->>'until')::time; end if;
  end if;
  words := lower($new$);
  src:=replace(src,'  ), chosen as materialized (',$new$  ), eligible as materialized (
    select * from matches m where case when coalesce(filters->'access','[]')='[]' then true
      else public.catalogue_fit(m.id,visit,earliest,latest,coalesce(minutes,60)) @>
        (select jsonb_object_agg(tag,true) from jsonb_array_elements_text(filters->'access') tag)
      end
  ), chosen as materialized ($new$);
  src:=replace(src,'from matches where','from eligible where');
  src:=replace(src,'from matches group by','from eligible group by');
  if strpos(src,'surface imaging')=0 or strpos(src,'from eligible where')=0 then raise exception 'Unexpected catalogue definition'; end if;
  execute src;
end $$;

-- Aggregate only. The underlying case queue remains MFA-gated and campus-scoped.
create function resourcehub_private.campus_review_counts(p_campus uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare target_days integer;
begin
  if resourcehub_private.staff_assured(true) is not true or resourcehub_private.is_institution_admin(p_campus) is not true
    then raise exception 'Verified administrator required.' using errcode='42501'; end if;
  select coalesce(review_days,5) into strict target_days from public.institutions where id=p_campus and is_active;
  return jsonb_build_object(
    'overdue',(select count(*) from resourcehub_private.access_applications a
      where a.institution_id=p_campus and (a.status='endorsed' or a.status='pending' and a.kind not in ('visit','institution'))
        and a.created_at < now()-make_interval(days=>target_days)),
    'endorsements',(select count(*) from resourcehub_private.access_applications a
      where a.home_id=p_campus and a.status='pending' and a.created_at < now()-make_interval(days=>target_days)),
    'conflicts',(select count(*) from public.bookings b where b.institution_id=p_campus
      and b.status in ('pending','approved') and b.ends_at>now() and resourcehub_private.uncovered(b)));
end $$;
create function public.campus_review_counts(p_campus uuid)
returns jsonb language sql stable security invoker set search_path=''
begin atomic select resourcehub_private.campus_review_counts(p_campus); end;
revoke all on function public.campus_review_counts(uuid),resourcehub_private.campus_review_counts(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.campus_review_counts(uuid),resourcehub_private.campus_review_counts(uuid) to authenticated;
