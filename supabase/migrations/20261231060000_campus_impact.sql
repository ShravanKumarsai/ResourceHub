-- IST reporting windows start at local midnight and stop at the current instant.
create function resourcehub_private.campus_impact(p_campus uuid, p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  range_start timestamptz;
  range_end timestamptz:=now();
  result jsonb;
begin
  if auth.uid() is null or resourcehub_private.staff_assured(false) is not true then
    raise exception 'Sign in to open reports.' using errcode='42501';
  end if;
  if p_days is null or p_days not in (7,30,90) then raise exception 'Choose a reporting window.'; end if;
  range_start:=(((range_end at time zone 'Asia/Kolkata')::date-(p_days-1))::timestamp at time zone 'Asia/Kolkata');
  if p_campus is null then
    if resourcehub_private.staff_assured(true) is not true or not exists(
      select from resourcehub_private.pilot_operators where person=auth.uid() and until_at>range_end
    ) then raise exception 'Current operator grant and MFA required.' using errcode='42501'; end if;
    return jsonb_build_object(
      'active',(select count(*) from public.institutions where is_active),
      'verified',(select count(*) from public.institutions i join resourcehub_private.campus_profiles c
                  on c.institution_id=i.id where i.is_active and c.domain is not null),
      'listed',(select count(*) from public.resources r join public.institutions i on i.id=r.institution_id
                where i.is_active and r.listed and r.archived_at is null),
      'repair',(select count(*) from public.resources where under_repair and archived_at is null),
      'borrowing',(select count(distinct institution_id) from public.bookings where starts_at>=range_start and starts_at<range_end
                   and status in ('approved','in_use','completed')),
      'completed',(select count(*) from public.handover_records where return_confirmed_at>=range_start and return_confirmed_at<range_end),
      'waiting',(select count(*) from public.waiting_list_entries where status='waiting'),
      'finance',(select count(*) from resourcehub_private.project_invoices where state in ('submitted','approved')),
      'projects',(select count(*) from resourcehub_private.research_projects where created_at>=range_start and created_at<range_end)
    );
  end if;
  if resourcehub_private.is_institution_admin(p_campus) is not true then
    raise exception 'Campus administrator required.' using errcode='42501';
  end if;
  with loans as (
    select b.id, b.booked_rate, r.hourly_rate, pb.project_id,
      greatest(h.checked_out_at,range_start) as began,
      least(coalesce(h.checked_in_at,range_end),range_end) as ended
    from public.handover_records h join public.bookings b on b.id=h.booking_id
    join public.resources r on r.id=b.resource_id and r.institution_id=p_campus
    left join resourcehub_private.project_bookings pb on pb.booking_id=b.id
    where h.institution_id=p_campus and b.institution_id=p_campus and h.checked_out_at<range_end
      and coalesce(h.checked_in_at,range_end)>range_start
  ), hours as (
    select *, extract(epoch from ended-began)/3600 as use_hours from loans where ended>began
  ), slots as (
    select extract(isodow from tick at time zone 'Asia/Kolkata')::int as weekday,
      extract(hour from tick at time zone 'Asia/Kolkata')::int as hour_of_day,
      round(sum(extract(epoch from least(ended,tick+interval '1 hour')-greatest(began,tick))/3600),2) as usage
    from hours cross join lateral generate_series(
      date_trunc('hour',began at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata',
      ended-interval '1 microsecond', interval '1 hour'
    ) as hourly(tick) group by 1,2
  ), demand as (
    select r.id,r.name, count(*) as requests, count(distinct w.requester_user_id) as people,
      round(count(*)*30.0/p_days,1) as projected
    from public.waiting_list_entries w join public.resources r on r.id=w.resource_id
    where w.institution_id=p_campus and r.institution_id=p_campus and w.created_at>=range_start
      and w.created_at<range_end and w.status in ('waiting','expired') and w.watch_booking_id is null
    group by r.id,r.name
  ), awards as (
    select requester_user_id,count(*) as sessions from public.bookings
    where institution_id=p_campus and starts_at>=range_start and starts_at<range_end
      and status in ('approved','in_use','completed') group by requester_user_id
  ), service as (
    select count(*) filter(where s.status='accepted' and s.accepted_at>=range_start and s.accepted_at<range_end) as jobs,
      coalesce(sum(s.cost_inr) filter(where s.status='accepted' and s.accepted_at>=range_start and s.accepted_at<range_end),0) as cost,
      coalesce(round(sum(extract(epoch from least(coalesce(s.accepted_at,range_end),range_end)-greatest(s.opened_at,range_start))/3600),2),0) as downtime
    from resourcehub_private.service_orders s join public.resources r on r.id=s.resource_id
    where r.institution_id=p_campus and s.opened_at<range_end and coalesce(s.accepted_at,range_end)>range_start
  )
  select jsonb_build_object(
    'hours',coalesce(round(sum(use_hours),2),0),
    'savings',coalesce(round(sum(greatest(hourly_rate-booked_rate,0)*use_hours) filter(where booked_rate is not null),2),0),
    'unpriced',count(*) filter(where booked_rate is null),
    'projects',count(distinct project_id),
    'projectHours',coalesce(round(sum(use_hours) filter(where project_id is not null),2),0),
    'outputs',(select count(*) from resourcehub_private.research_events e join public.bookings b on b.id=e.booking_id
      where b.institution_id=p_campus and e.kind in ('Publication','Outcome') and
        e.event_date between (range_start at time zone 'Asia/Kolkata')::date and (range_end at time zone 'Asia/Kolkata')::date),
    'heatmap',array(select to_jsonb(slots) from slots order by weekday,hour_of_day),
    'demand',array(select to_jsonb(demand)-'id' from demand order by projected desc,people desc,name,id limit 20),
    'awards',(select jsonb_build_object('people',count(*),'sessions',coalesce(sum(sessions),0),
      'largestShare',round(100.0*max(sessions)/nullif(sum(sessions),0),1)) from awards),
    'missed',(select count(*) from resourcehub_private.lab_absences a join public.bookings b on b.id=a.booking_id
      where b.institution_id=p_campus and a.created_at>=range_start and a.created_at<range_end),
    'service',(select to_jsonb(service) from service))
  into result from hours;
  return result;
end $$;
create function public.campus_impact(p_campus uuid,p_days integer)
returns jsonb language sql stable security invoker set search_path='' as $$
  select resourcehub_private.campus_impact(p_campus,p_days)
$$;
revoke all on function public.campus_impact(uuid,integer),resourcehub_private.campus_impact(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.campus_impact(uuid,integer),resourcehub_private.campus_impact(uuid,integer)
  to authenticated;
