-- Save only the allowlisted application fields, never a file. Match the server
-- revision before each background write, including concurrent first edits.
create function resourcehub_private.save_personal_draft(p_data jsonb,p_version timestamptz)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  category text:=p_data->>'kind';
  observed timestamptz;
begin
  if actor_id is null or resourcehub_private.staff_assured(false) is not true then
    raise exception 'Please sign in again.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('case draft:'||actor_id::text||category,0));
  select updated_at into observed from resourcehub_private.case_drafts
    where user_id=actor_id and kind=category for update;
  if observed is distinct from p_version then
    raise exception 'A newer draft exists or the draft was removed.' using errcode='40001';
  end if;
  perform resourcehub_private.case_workflow('save',p_data);
  return (select updated_at from resourcehub_private.case_drafts where user_id=actor_id and kind=category);
end $$;
create function public.save_personal_draft(p_data jsonb,p_version timestamptz)
returns timestamptz language sql security invoker set search_path='' as $$
 select resourcehub_private.save_personal_draft(p_data,p_version)
$$;

create function resourcehub_private.today_agenda()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if actor_id is null or resourcehub_private.staff_assured(false) is not true then
    raise exception 'Please sign in again.' using errcode='42501';
  end if;
  return jsonb_build_object(
    'offers',array(select jsonb_build_object('name',r.name,'until',w.offer_expires_at)
      from public.waiting_list_entries w join public.resources r on r.id=w.resource_id
      where w.requester_user_id=actor_id and w.status='offered' and w.offer_expires_at>now()
      order by w.offer_expires_at limit 5),
    'applications',array(select jsonb_build_object('id',a.id,'kind',a.kind,'status',a.status,'until',a.valid_until,
      'name',coalesce(i.name,a.details->>'name')) from resourcehub_private.access_applications a
      left join public.institutions i on i.id=a.institution_id
      where a.user_id=actor_id and (a.status='correction' or
       (a.status='approved' and a.kind<>'institution' and a.valid_until between today and today+14))
      order by (a.status='correction') desc,a.valid_until limit 5),
    'drafts',array(select d.kind from resourcehub_private.case_drafts d where d.user_id=actor_id order by d.updated_at desc),
    'milestones',resourcehub_private.project_notebook('due','{}'));
end $$;
create function public.today_agenda() returns jsonb language sql stable security invoker set search_path='' as $$
 select resourcehub_private.today_agenda()
$$;
revoke all on function resourcehub_private.save_personal_draft(jsonb,timestamptz),public.save_personal_draft(jsonb,timestamptz),
 resourcehub_private.today_agenda(),public.today_agenda() from public,anon,authenticated,service_role;
grant execute on function resourcehub_private.save_personal_draft(jsonb,timestamptz),public.save_personal_draft(jsonb,timestamptz),
 resourcehub_private.today_agenda(),public.today_agenda() to authenticated;
