-- A seven-day planning view. The daily picker remains authoritative for
-- bookable intervals. Keep the privileged read of other members' reservations
-- private and project only times and states, never booking or borrower IDs.
create function resourcehub_private.resource_week_schedule(p_resource_id uuid, p_start date)
returns table(day date, today date, zone text, periods jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text;
  v_today date;
  v_start date;
  v_available boolean;
begin
  select coalesce(s.timezone,'UTC'), r.availability <> 'unavailable'
  into v_zone, v_available
  from public.resources r
  join public.institutions i on i.id = r.institution_id and i.is_active
  left join resourcehub_private.institution_accountability_settings s on s.institution_id = i.id
  where r.id = p_resource_id and r.listed and r.archived_at is null
    and auth.uid() is not null and resourcehub_private.has_active_resource_role(i.id,'student');
  if not found then
    raise exception 'Schedule unavailable.' using errcode = '42501';
  end if;
  v_today := (statement_timestamp() at time zone v_zone)::date;
  v_start := coalesce(p_start,v_today);
  if v_start < v_today or v_start > v_today + 3650 then
    raise exception 'Date outside the booking calendar.' using errcode = '22023';
  end if;

  return query
  with days as (
    select v_start + n as d,
           (v_start + n)::timestamp at time zone v_zone as lo,
           (v_start + n + 1)::timestamp at time zone v_zone as hi
    from generate_series(0,least(6,v_today + 3650 - v_start)) n
  ), windows as (
    -- Merge adjacent picker slots of the same kind. Keep adjacent bookings
    -- separate and preserve exact times, including outside current lab hours.
    select d.d, s.state, unnest(range_agg(tstzrange(s.starts_at,s.ends_at,'[)'))) as span
    from (select * from days where v_available) d
    cross join lateral public.resource_day_slots(p_resource_id,d.d) s
    where s.state not in ('Past','Reserved')
    group by d.d, s.state
    union all
    select d.d, 'Confirmed', tstzrange(greatest(b.starts_at,d.lo),least(b.ends_at,d.hi),'[)')
    from days d join public.bookings b on b.resource_id = p_resource_id
      and b.status in ('approved','in_use') and b.starts_at < d.hi and b.ends_at > d.lo
  )
  select d.d, v_today, v_zone, coalesce(
    jsonb_agg(jsonb_build_object('state',w.state,'start',lower(w.span),'end',upper(w.span))
              order by lower(w.span),upper(w.span),w.state) filter (where w.span is not null),
    '[]'::jsonb)
  from days d left join windows w on w.d = d.d group by d.d order by d.d;
end;
$$;
revoke all on function resourcehub_private.resource_week_schedule(uuid,date)
  from public, anon, authenticated, service_role;
grant execute on function resourcehub_private.resource_week_schedule(uuid,date) to authenticated;

-- Bind the private function at definition time without granting schema usage.
create function public.resource_week_schedule(p_resource_id uuid, p_start date default null)
returns table(day date, today date, zone text, periods jsonb)
language sql stable security invoker set search_path = ''
begin atomic
  select * from resourcehub_private.resource_week_schedule(p_resource_id,p_start);
end;
revoke all on function public.resource_week_schedule(uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.resource_week_schedule(uuid,date) to authenticated;
