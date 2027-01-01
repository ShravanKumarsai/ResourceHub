-- Store an event, never another copy of an evidence file or its storage path.
alter table resourcehub_private.case_history add column document_changed boolean not null default false;
do $$
declare src text; criteria text:=$filter$case d->>'filter'
    when 'action' then a.status='correction'
    when 'review' then a.status in ('pending','endorsed')
    when 'approved' then a.status='approved' and (a.kind='institution' or a.valid_until>=today)
    when 'closed' then a.status in ('withdrawn','rejected','revoked') or
      (a.kind<>'institution' and a.status='approved' and a.valid_until<today)
    else true end$filter$;
begin
  src:=pg_get_functiondef('resourcehub_private.case_page(jsonb,boolean)'::regprocedure);
  if position('when personal then true' in src)=0 or position('access_applications where user_id=actor)' in src)=0 then
    raise exception 'Unexpected case pagination';
  end if;
  src:=replace(src,'when personal then true','when personal then '||criteria);
  src:=replace(src,'access_applications where user_id=actor)','access_applications a where a.user_id=actor and '||criteria||')');
  src:=replace(src,'''previous_details'',h.previous_details','''document_changed'',h.document_changed,''previous_details'',h.previous_details');
  src:=replace(src,'order by a.created_at desc,a.id','order by (personal and a.status=''correction'') desc,a.created_at desc,a.id');
  execute src;
  select pg_get_functiondef(tgfoid) into src from pg_trigger
    where tgname='record_case_transition' and tgrelid='resourcehub_private.access_applications'::regclass;
  if position('previous,stage,note,previous_details' in src)=0 then raise exception 'Unexpected history trigger'; end if;
  src:=replace(src,'previous,stage,note,previous_details','previous,stage,note,document_changed,previous_details');
  src:=replace(src,'old.status,new.status,new.note,','old.status,new.status,new.note,old.document_path is distinct from new.document_path,');
  execute src;
end $$;
