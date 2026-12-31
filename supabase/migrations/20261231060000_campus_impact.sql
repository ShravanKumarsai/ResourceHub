-- Aggregate-only campus reports. Local clock hours, half-open intervals.
create function resourcehub_private.campus_impact(p_campus uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare since_at timestamptz; result jsonb;
begin
 if resourcehub_private.is_institution_admin(p_campus) is not true or p_days is null or p_days not in (7,30,90) then raise insufficient_privilege; end if;
 since_at:=((now() at time zone 'Asia/Kolkata')::date-p_days+1)::timestamp at time zone 'Asia/Kolkata';
 with loans as (
  select h.booking_id, greatest(h.checked_out_at,since_at) a,least(h.checked_in_at,now()) z,b.booked_rate,
   r.hourly_rate,b.requester_user_id,pb.project_id
  from public.handover_records h join public.bookings b on b.id=h.booking_id join public.resources r on r.id=b.resource_id
   left join resourcehub_private.project_bookings pb on pb.booking_id=h.booking_id
  where h.institution_id=p_campus and h.checked_out_at<now() and coalesce(h.checked_in_at,now())>since_at
 ), bins as (
  select extract(isodow from t at time zone 'Asia/Kolkata') d,extract(hour from t at time zone 'Asia/Kolkata') hr,
   round(sum(extract(epoch from least(t+interval '1 hour',z)-greatest(t,a)))/3600,2) used
  from loans cross join lateral generate_series(date_trunc('hour',a,'Asia/Kolkata'),z-interval '1 microsecond',interval '1 hour') t
  group by 1,2
 ), demand as (
  select r.id,r.name,count(*) n,count(distinct w.requester_user_id) people
  from public.waiting_list_entries w join public.resources r on r.id=w.resource_id
  where w.institution_id=p_campus and w.created_at>=since_at and w.status in ('waiting','expired') and r.listed and r.archived_at is null
  group by r.id,r.name
 ), distribution as (
  select b.requester_user_id,count(*) filter(where b.status in ('approved','in_use','completed')) awarded,count(l.booking_id) misses
  from public.bookings b left join resourcehub_private.lab_absences l on l.booking_id=b.id
  where b.institution_id=p_campus and b.starts_at>=since_at and b.starts_at<now() group by b.requester_user_id
 )
 select jsonb_build_object(
   'heat',array(select to_jsonb(x) from bins x),
   'projects',count(distinct project_id),'hours',coalesce(round(sum(extract(epoch from z-a))/3600,1),0),
   'savings',round(sum(greatest(0,hourly_rate-booked_rate)*extract(epoch from z-a)/3600) filter(where booked_rate is not null and hourly_rate is not null),2),
   'demand',array(select to_jsonb(x) from demand x order by n desc limit 10),
   'fairness',(select jsonb_build_object('repeat',count(*) filter(where misses>=2),'share',round(100.0*max(awarded)/nullif(sum(awarded),0),1),'people',count(*) filter(where awarded>0)) from distribution),
   'service',(select jsonb_build_object('orders',count(*),'cost',coalesce(sum(s.amount),0))
    from resourcehub_private.service_orders s join public.resources r on r.id=s.resource_id
    where r.institution_id=p_campus and s.cleared and s.reviewed_at>=since_at)
 ) into result from loans;
 return result;
end $$;
create function public.campus_impact(p_campus uuid,p_days integer) returns jsonb language sql stable set search_path='' begin atomic
 select resourcehub_private.campus_impact(p_campus,p_days);
end;
revoke all on function public.campus_impact(uuid,integer),resourcehub_private.campus_impact(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.campus_impact(uuid,integer),resourcehub_private.campus_impact(uuid,integer) to authenticated;
