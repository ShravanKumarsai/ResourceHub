-- All or nothing. Recheck each row inside the same transaction, in resource order.
-- Existing booking approval and its triggers still enforce the individual rules and audit.
do $$
declare src text:=pg_get_functiondef('resourcehub_private.campus_access(text,jsonb)'::regprocedure);
begin
  if position('if p_action=''reminder_counts'' then' in src)=0 then raise exception 'Unknown campus actions'; end if;
  execute replace(src,'if p_action=''reminder_counts'' then',$part$
  if p_action='approve_group' then
    declare choice record; request public.bookings; total integer:=0;
    begin
      if actor is null or resourcehub_private.staff_assured(false) is not true
        or jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items') not between 2 and 5
        then raise exception 'Select two to five eligible requests.' using errcode='42501'; end if;
      for choice in
        select x.id,x.version,b.resource_id from jsonb_to_recordset(p_data->'items') as x(id uuid,version timestamptz)
        join public.bookings b on x.id=b.id join public.resources r on r.id=b.resource_id
        where r.owner_user_id=actor and resourcehub_private.has_active_resource_role(r.institution_id,'resource_owner')
        order by b.resource_id,b.id
      loop
        perform pg_advisory_xact_lock(hashtextextended('resource-booking:'||choice.resource_id::text,0));
        -- A simultaneous single review may already hold the booking row.
        -- Return the whole selection for retry instead of waiting on that reviewer.
        select * into strict request from public.bookings b where b.id=choice.id for update nowait;
        select * into strict item from public.resources r where r.id=request.resource_id for share nowait;
        if request.status<>'pending' or request.updated_at is distinct from choice.version or request.requester_user_id=actor
          or request.starts_at<=clock_timestamp() or request.access_kind is distinct from 'student'
          or request.replaces_booking_id is not null or request.disrupted_at is not null
          or item.owner_user_id is distinct from actor or not item.listed or item.under_repair or item.archived_at is not null
          or item.availability<>'available' or coalesce(request.booked_rate,item.hourly_rate,-1)<>0
          or resourcehub_private.asset_review_required(item) or resourcehub_private.uncovered(request)
          or exists(select from public.bookings b where b.resource_id=item.id and b.id<>request.id
            and b.status in ('approved','pending','in_use') and b.starts_at<request.ends_at and b.ends_at>request.starts_at)
          then raise exception 'Refresh and review these requests individually.' using errcode='40001'; end if;
        perform public.review_resource_booking(request.id,'approved',null);
        total:=total+1;
      end loop;
      if total<>jsonb_array_length(p_data->'items') then raise exception 'Selection unavailable.' using errcode='42501'; end if;
      return to_jsonb(total);
    end;
  end if;
  if p_action='reminder_counts' then$part$);
  src:=pg_get_functiondef('public.booking_workspace(boolean,text,text,text,jsonb)'::regprocedure);
  if position('''cleared'',case when p_manager' in src)=0 then raise exception 'Unexpected booking workspace'; end if;
  execute replace(src,'''cleared'',case when p_manager',$part$'simple',case when p_manager and b.status='pending' then
      b.access_kind='student' and b.replaces_booking_id is null and b.disrupted_at is null
      and r.listed and r.archived_at is null and r.availability='available' and not r.under_repair
      and coalesce(b.booked_rate,r.hourly_rate,-1)=0 and not resourcehub_private.asset_review_required(r) end,
    'cleared',case when p_manager$part$);
end $$;
