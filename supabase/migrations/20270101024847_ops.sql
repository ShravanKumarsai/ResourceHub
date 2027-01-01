-- Operational counters contain no user identifiers, file names, request paths or error text.
create table resourcehub_private.ops_counters (
  bucket timestamptz not null,
  event text not null check (event in (
    'worker_complete','worker_failed','worker_partial','scanner_complete',
    'error_render','error_route','error_action','error_proxy'
  )),
  total bigint not null default 1 check (total > 0),
  latest timestamptz not null,
  primary key(bucket,event)
);
alter table resourcehub_private.ops_counters enable row level security;
revoke all on resourcehub_private.ops_counters from public,anon,authenticated,service_role;
create index notification_jobs_unfinished on public.notification_delivery_jobs(status,next_attempt_at,locked_until)
  where status in ('pending','processing');
create index notification_jobs_failed on public.notification_delivery_jobs(created_at)
  where status='failed' or provider_event in ('bounced','complained');

create function resourcehub_private.ops_signal(p_event text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  stamp timestamptz:=clock_timestamp();
begin
  insert into resourcehub_private.ops_counters as c(bucket,event,latest)
    values(date_trunc('hour',stamp,'UTC'),p_event,stamp)
    on conflict(bucket,event) do update set total=c.total+1, latest=greatest(c.latest,excluded.latest);
  delete from resourcehub_private.ops_counters where bucket<date_trunc('hour',stamp,'UTC')-interval '30 days';
  return true;
end $$;
create function public.ops_signal(p_event text)
returns boolean language sql security invoker set search_path=''
begin atomic
  select resourcehub_private.ops_signal(p_event);
end;

create function resourcehub_private.operations_health()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  since timestamptz:=date_trunc('hour',now(),'UTC')-interval '23 hours';
begin
  if resourcehub_private.staff_assured(true) is not true or not exists(
    select from resourcehub_private.pilot_operators o join auth.users u on u.id=o.person
    where o.person=auth.uid() and o.until_at>now() and u.email_confirmed_at is not null
  ) then
    raise exception 'Current operator access and MFA required.' using errcode='42501';
  end if;
  return jsonb_build_object(
    'since',since,
    'scanner',(select max(latest) from resourcehub_private.ops_counters where event='scanner_complete'),
    'lastSuccess',(select max(latest) from resourcehub_private.ops_counters where event='worker_complete'),
    'lastIssue',(select max(latest) from resourcehub_private.ops_counters where event in ('worker_failed','worker_partial')),
    'workerIssues',(select coalesce(sum(total),0) from resourcehub_private.ops_counters
      where event in ('worker_failed','worker_partial') and bucket>=since),
    'errors',(select coalesce(jsonb_object_agg(category,amount),'{}'::jsonb) from
      (select substr(event,7) category,sum(total) amount from resourcehub_private.ops_counters
       where left(event,6)='error_' and bucket>=since group by event) t),
    'queue',(select jsonb_build_object(
      'due',count(*) filter(where status='pending' and next_attempt_at<=now()),
      'late',count(*) filter(where status='pending' and next_attempt_at<now()-interval '26 hours'),
      'expired',count(*) filter(where status='processing' and locked_until<now())
      ) from public.notification_delivery_jobs where status in ('pending','processing')),
    'failed',(select count(*) from public.notification_delivery_jobs where created_at>=since
      and (status='failed' or provider_event in ('bounced','complained')))
  );
end $$;
create function public.operations_health() returns jsonb language sql stable security invoker set search_path='' as $$
  select resourcehub_private.operations_health()
$$;
revoke all on function resourcehub_private.ops_signal(text),public.ops_signal(text),
  resourcehub_private.operations_health(),public.operations_health() from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.ops_signal(text),public.ops_signal(text) to service_role;
grant execute on function resourcehub_private.operations_health(),public.operations_health() to authenticated;
