-- Reuse the directory's public listing boundary. No booking times or learner data here.
do $$
declare src text;
begin
  src:=pg_get_functiondef('resourcehub_private.campus_access(text,jsonb)'::regprocedure);
  if position('''review_days'',i.review_days' in src)=0 then raise exception 'Unexpected directory shape'; end if;
  execute replace(src,'''review_days'',i.review_days',$patch$'mark',c.mark,'review_days',i.review_days,
          'available',(select count(*) from public.resources r where r.institution_id=i.id and r.listed
            and r.archived_at is null and not r.under_repair and r.availability='available'),
          'subjects',array(select distinct r.category from public.resources r
            where r.institution_id=i.id and r.listed and r.archived_at is null order by r.category)$patch$);
  src:=pg_get_functiondef('resourcehub_private.today_agenda()'::regprocedure);
  execute replace(src,'''until'',w.offer_expires_at','''id'',w.id,''until'',w.offer_expires_at');
end $$;

-- A receipt can only be checked by the learner or the responsible manager.
-- Rotate it on every decision or expiry change, including revocation and reissue.
alter table resourcehub_private.asset_clearance add column receipt uuid not null default gen_random_uuid();
create or replace function resourcehub_private.rotate_clearance_receipt() returns trigger
language plpgsql set search_path='' as $$
begin
  new.receipt:=gen_random_uuid();
  return new;
end $$;
revoke all on function resourcehub_private.rotate_clearance_receipt() from public,anon,authenticated;
create trigger refresh_receipt before update of decision,valid_until,reviewer
  on resourcehub_private.asset_clearance for each row execute function resourcehub_private.rotate_clearance_receipt();

do $$
declare src text:=pg_get_functiondef('resourcehub_private.safety_desk(text,jsonb)'::regprocedure);
begin
  if position('''campus'',i.name' in src)=0 or position('''decision'',c.decision,''until'',c.valid_until' in src)=0
    or position('if actor is null or p_action is null then' in src)=0
    then raise exception 'Unexpected safety desk shape'; end if;
  src:=replace(src,'if actor is null or p_action is null then',
    'if actor is null or p_action is null or resourcehub_private.staff_assured(false) is not true then');
  src:=replace(src,'''campus'',i.name',$patch$'campus',i.name,
      'required',resourcehub_private.asset_review_required(r),
      'next',(select min(b.starts_at) from public.bookings b where b.resource_id=r.id
        and b.requester_user_id=actor and b.status='approved' and b.starts_at>=now()),
      'pending',case when r.owner_user_id=actor and resourcehub_private.has_active_resource_role(i.id,'resource_owner')
        then (select count(*) from resourcehub_private.asset_clearance v join public.institution_memberships vm
          on vm.id=v.member_id and vm.status='active' and vm.institution_id=i.id
          where v.resource_id=r.id and v.decision='pending') end$patch$);
  src:=replace(src,'''decision'',c.decision,''until'',c.valid_until',$patch$'decision',c.decision,'until',c.valid_until,
          'receipt',case when c.decision='verified' and c.valid_until>now() and c.reviewer is not null then c.receipt end$patch$);
  src:=replace(src,'''name'',unit.name,''manager'',manager',$patch$'name',unit.name,'manager',manager,
      'campus',(select name from public.institutions where id=unit.institution_id),'member',member,
      'certificates',case when manager and p_data->>'verify' is not null then array(select jsonb_build_object('receipt',v.receipt,'until',v.valid_until,
        'name',u.display_name,'member',vm.id) from resourcehub_private.asset_clearance v
        join public.institution_memberships vm on vm.id=v.member_id and vm.status='active' and vm.institution_id=unit.institution_id
        join public.profiles u on u.id=vm.user_id
        where v.receipt=(p_data->>'verify')::uuid and v.resource_id=unit.id and v.decision='verified' and v.valid_until>now() and v.reviewer is not null
          and (course.version is null or exists(select from resourcehub_private.safety_attempts a
            where a.member_id=vm.id and a.resource_id=unit.id and a.version=course.version and a.passed))) end$patch$);
  execute src;
end $$;
-- Check validity through the end of every upcoming booking. The first
-- uncovered session can be later than the learner's next booking.
do $$
declare src text:=pg_get_functiondef('resourcehub_private.safety_desk(text,jsonb)'::regprocedure);
begin
  if position('''next'',(select min(b.starts_at)' in src)=0 then raise exception 'Missing passport timings'; end if;
  execute replace(src,'''next'',(select min(b.starts_at)',$patch$'risk',(select min(b.starts_at)
        from public.bookings b where b.resource_id=r.id and b.requester_user_id=actor and b.status='approved'
          and b.starts_at>=now() and not resourcehub_private.has_clearance(r,b.requester_membership_id,actor,b.ends_at)),
      'next',(select min(b.starts_at)$patch$);
end $$;
