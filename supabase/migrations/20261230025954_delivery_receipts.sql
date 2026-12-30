-- HTTP acceptance is not a delivery receipt. Keep only the final event and
-- its timestamp. Never persist addresses, message bodies or bounce details.
alter table public.notification_delivery_jobs
  add column provider_event text check(provider_event in ('delivered','bounced','complained')),
  add column provider_event_at timestamptz,
  add constraint receipt_for_sent_email check (
    (provider_event is null and provider_event_at is null) or
    (provider_event is not null and provider_event_at is not null and channel='email'
      and status='sent' and provider_message_id is not null));
create index notification_provider_lookup on public.notification_delivery_jobs(provider_message_id)
  where channel='email' and provider_message_id is not null;

do $$
declare definition text:=pg_get_functiondef('resourcehub_private.institution_observations(uuid,timestamptz,timestamptz)'::regprocedure);
begin
  definition:=replace(definition,'select j.channel, count(*)',$new$select j.channel,
      count(*) filter(where j.provider_event='delivered') as delivered,
      count(*) filter(where j.provider_event='bounced') as bounced,
      count(*) filter(where j.provider_event='complained') as complained, count(*)$new$);
  if strpos(definition,'as complained')=0 then raise exception 'Unexpected reporting definition'; end if;
  execute definition;
end $$;

-- Run with the existing service-only minute scheduler. One alert per offer,
-- even when multiple workers overlap. No student identity in the alert.
create index unread_slot_offers on public.notifications((details->>'entryId'),created_at desc)
  where details->>'type'='slot_offer';
create or replace function public.process_waiting_list_expiry()
returns integer language plpgsql security definer set search_path='' as $$
declare item record; processed integer := 0;
begin
  for item in
    select distinct resource_id from public.waiting_list_entries
    where status = 'offered' and offer_expires_at <= pg_catalog.statement_timestamp()
    order by resource_id limit 100
  loop
    perform resourcehub_private.advance_queue(item.resource_id);
    processed := processed + 1;
  end loop;

  insert into public.notifications(recipient_id,institution_id,title,body,dedupe_key)
  select r.owner_user_id,w.institution_id,'Waiting-list offer at risk',
    format('An offer for %s is still unread. It expires at %s IST. Check offer delivery in Lab operations.',
      r.name,to_char(w.offer_expires_at at time zone 'Asia/Kolkata','DD Mon HH24:MI')),
    'unseen-offer:'||n.id::text
  from public.waiting_list_entries w join public.resources r on r.id=w.resource_id
  join public.institution_memberships m on m.id=r.owner_membership_id and m.user_id=r.owner_user_id
    and m.institution_id=w.institution_id and m.status='active'
  join public.institution_membership_roles mr on mr.membership_id=m.id and mr.role='resource_owner'
  cross join lateral (
    select x.id,x.read_at from public.notifications x
    where x.details->>'type'='slot_offer' and x.details->>'entryId'=w.id::text
      and x.recipient_id=w.requester_user_id and x.institution_id=w.institution_id
    order by x.created_at desc,x.id desc limit 1
  ) n
  where w.status='offered' and n.read_at is null and w.offer_expires_at>statement_timestamp()
    and w.offer_expires_at<=statement_timestamp()+interval '3 minutes'
  on conflict(dedupe_key) where dedupe_key is not null do nothing;
  return processed;
end;
$$;
