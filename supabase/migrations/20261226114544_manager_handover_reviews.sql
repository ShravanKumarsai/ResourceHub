-- Manager inspections supplement student reports without changing the
-- booking state, evidence, actual return time, deadline or late flags.
alter table public.handover_records
  add column checkout_verified_at timestamptz,
  add column checkout_verified_by uuid references public.profiles(id),
  add column checkout_rating text,
  add column checkout_notes text,
  add column return_confirmed_at timestamptz,
  add column return_confirmed_by uuid references public.profiles(id),
  add column return_rating text,
  add column return_notes text,
  add constraint checkout_verification_complete check (
    num_nonnulls(checkout_verified_at, checkout_verified_by, checkout_rating, checkout_notes) = 0 or
    (num_nonnulls(checkout_verified_at, checkout_verified_by, checkout_rating, checkout_notes) = 4
     and checkout_verified_at >= checked_out_at and checkout_verified_by <> student_user_id
     and checkout_rating in ('excellent','good','minor_wear','damaged') and length(checkout_notes) <= 2000)
  ),
  add constraint return_confirmation_complete check (
    num_nonnulls(return_confirmed_at, return_confirmed_by, return_rating, return_notes) = 0 or
    (num_nonnulls(return_confirmed_at, return_confirmed_by, return_rating, return_notes) = 4
     and checked_in_at is not null and return_confirmed_at >= checked_in_at and return_confirmed_by <> student_user_id
     and return_rating in ('excellent','good','minor_wear','damaged') and length(return_notes) <= 2000)
  );

create index handover_checkout_reviewer_idx on public.handover_records(checkout_verified_by);
create index handover_return_reviewer_idx on public.handover_records(return_confirmed_by);
create index handover_pending_review_idx on public.handover_records(resource_id, checked_out_at desc)
  where (checked_in_at is null and checkout_verified_at is null)
     or (checked_in_at is not null and return_confirmed_at is null);

-- Existing SELECT RLS scopes both reports. Clients have no direct write
-- grants. Lock against concurrent returns, duplicate reviews and transfers.
create function public.review_resource_handover(
  p_booking_id uuid, p_phase text, p_rating text, p_notes text
) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  h public.handover_records%rowtype;
  observed_at timestamptz;
  student_rating text;
  notes text := btrim(p_notes);
  resource_name text;
begin
  if actor is null then raise exception 'Sign in required.' using errcode = '42501'; end if;
  if p_phase is null or p_phase not in ('checkout','return')
    or p_rating is null or p_rating not in ('excellent','good','minor_wear','damaged')
    or notes is null or length(p_notes) > 2000 then
    raise exception 'Invalid inspection.' using errcode = '22023';
  end if;

  select hr.* into h from public.handover_records hr
    join public.resources r on r.id = hr.resource_id and r.institution_id = hr.institution_id
    where hr.booking_id = p_booking_id and r.owner_user_id = actor and hr.student_user_id <> actor
      and resourcehub_private.has_active_resource_role(hr.institution_id,'resource_owner')
    for update of hr for share of r;
  if not found then
    raise exception 'Only the assigned resource manager may review this handover.' using errcode = '42501';
  end if;
  if (p_phase = 'checkout' and (h.checked_in_at is not null or h.checkout_verified_at is not null))
    or (p_phase = 'return' and (h.checked_in_at is null or h.return_confirmed_at is not null)) then
    raise exception 'This inspection is no longer pending.' using errcode = '55000';
  end if;

  select cr.rating into strict student_rating from public.condition_reports cr
    where cr.id = case when p_phase = 'checkout' then h.check_out_report_id else h.check_in_report_id end
      and cr.booking_id = h.booking_id;
  if (student_rating <> p_rating or p_rating = 'damaged') and length(btrim(regexp_replace(notes, '[[:space:]]+', ' ', 'g'))) < 10 then
    raise exception 'Describe the damage or difference in at least 10 characters.' using errcode = '22023';
  end if;

  observed_at := clock_timestamp();
  if p_phase = 'checkout' then
    update public.handover_records set checkout_verified_at = observed_at,
      checkout_verified_by = actor, checkout_rating = p_rating, checkout_notes = notes, updated_at = observed_at
      where id = h.id;
  else
    update public.handover_records set return_confirmed_at = observed_at,
      return_confirmed_by = actor, return_rating = p_rating, return_notes = notes, updated_at = observed_at
      where id = h.id;
  end if;
  select name into resource_name from public.resources where id = h.resource_id;
  insert into public.notifications(recipient_id, institution_id, title, body, details, dedupe_key)
    values(h.student_user_id, h.institution_id,
      case when p_phase = 'checkout' then 'Checkout verified' else 'Return confirmed' end,
      format('Your manager inspected %s. Condition recorded as %s.', resource_name, replace(p_rating,'_',' ')),
      jsonb_build_object('type','manager_inspection','bookingId',h.booking_id,'url','/student/handover'),
      'manager_inspection:' || p_phase || ':' || h.booking_id);
  return observed_at;
end $$;
revoke all on function public.review_resource_handover(uuid,text,text,text) from public, anon, service_role;
grant execute on function public.review_resource_handover(uuid,text,text,text) to authenticated;

create function resourcehub_private.request_checkout_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications(recipient_id, institution_id, title, body, details, dedupe_key)
    select r.owner_user_id, new.institution_id, 'Checkout ready to verify',
      format('Verify collection and inspect the condition of %s.', r.name),
      jsonb_build_object('type','checkout_request','bookingId',new.booking_id,
        'url','/owner/handover?bookingId=' || new.booking_id),
      'checkout_request:' || new.booking_id
    from public.resources r
    join public.institution_memberships m on m.id = r.owner_membership_id
      and m.user_id = r.owner_user_id and m.institution_id = new.institution_id and m.status = 'active'
    join public.institution_membership_roles mr on mr.membership_id = m.id and mr.role = 'resource_owner'
    where r.id = new.resource_id and r.owner_user_id <> new.student_user_id;
  return new;
end $$;
revoke all on function resourcehub_private.request_checkout_verification() from public,anon,authenticated,service_role;
create trigger request_checkout_verification after insert on public.handover_records
  for each row execute function resourcehub_private.request_checkout_verification();

-- Distinguish the existing return summaries from manager confirmation.
create function resourcehub_private.label_return_report()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.dedupe_key = 'handover_student:' || (new.details->>'bookingId') then
    new.title := 'Return reported';
    new.details := jsonb_set(new.details,'{url}','"/student/handover"'::jsonb);
  elsif new.dedupe_key = 'handover:' || (new.details->>'bookingId') then
    new.title := 'Return ready to confirm';
  end if;
  return new;
end $$;
revoke all on function resourcehub_private.label_return_report() from public,anon,authenticated,service_role;
create trigger label_return_report before insert on public.notifications
  for each row when (new.details->>'type' = 'handover_summary')
  execute function resourcehub_private.label_return_report();
