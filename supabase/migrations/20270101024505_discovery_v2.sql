-- Search public facts in bounded pages, retaining up to four comparison rows.
-- pg_trgm may already be installed in a non-default schema on hosted projects.
create extension if not exists pg_trgm with schema extensions;
create function resourcehub_private.discovery_terms(title text, category text, description text, location text,
  uses text[], instructions text[], specs jsonb)
returns text language sql immutable security invoker set search_path='' as $$
  select lower(concat_ws(' ', title,category,description,location,array_to_string(uses,' '),
    (select string_agg(line,' ') from unnest(instructions) line where line ~* '^sample prep(aration)?:'),
    (select string_agg(concat_ws(' ',item->>'label',item->>'value'),' ')
      from jsonb_array_elements(case when jsonb_typeof(specs)='array' then specs else '[]' end) item)))
$$;
revoke all on function resourcehub_private.discovery_terms(text,text,text,text,text[],text[],jsonb) from public,anon;
grant execute on function resourcehub_private.discovery_terms(text,text,text,text,text[],text[],jsonb) to authenticated,service_role;

do $$
declare ext_schema name;
begin
  select n.nspname into strict ext_schema from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pg_trgm';
  execute format('create index discovery_listing_terms on public.resources using gin
    (resourcehub_private.discovery_terms(name,category,description,location,use_cases,instructions,specifications) %I.gin_trgm_ops)
    where listed and archived_at is null',ext_schema);
  execute format($sql$create index discovery_lab_terms on resourcehub_private.campus_labs using gin
    (lower(methods||' '||samples||' '||precision_note||' '||department||' '||lab) %I.gin_trgm_ops)$sql$,ext_schema);
end $$;

create table resourcehub_private.discovery_saved (
  id uuid primary key default gen_random_uuid(), person uuid not null references auth.users on delete cascade,
  label text not null check(length(label) between 1 and 70),
  filters text not null check(length(filters)<=3500),
  unique(person,label)
);
create table resourcehub_private.discovery_requests (
  id uuid primary key default gen_random_uuid(), person uuid not null references auth.users on delete cascade,
  campus uuid not null references public.institutions on delete cascade,
  item text not null check(length(item) between 3 and 140),
  created_at timestamptz not null default now(),
  unique(person,campus,item)
);
create index discovery_request_campus on resourcehub_private.discovery_requests(campus,created_at desc);
create table resourcehub_private.discovery_ratings (
  person uuid references auth.users on delete cascade,
  equipment uuid references public.resources on delete cascade,
  stars smallint not null check(stars between 1 and 5),
  primary key(equipment,person)
);
alter table resourcehub_private.discovery_saved enable row level security;
alter table resourcehub_private.discovery_requests enable row level security;
alter table resourcehub_private.discovery_ratings enable row level security;
revoke all on resourcehub_private.discovery_saved,resourcehub_private.discovery_requests,
  resourcehub_private.discovery_ratings from public,anon,authenticated,service_role;

create function resourcehub_private.discovery_community(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  id_in uuid:=(p_data->>'id')::uuid;
  label_in text:=btrim(p_data->>'label');
begin
  if actor is null or resourcehub_private.staff_assured(false) is not true
     or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000 then
    raise exception 'Sign in to continue.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('discovery:'||actor::text,0));
  case p_action
    when 'rate' then
      if not exists(select from public.bookings b join public.resources r on r.id=b.resource_id
        join public.institutions i on i.id=r.institution_id and i.is_active
        where r.id=id_in and b.requester_user_id=actor and b.status='completed'
          and r.listed and r.archived_at is null and r.owner_user_id<>actor) then
        raise exception 'A completed session is required.' using errcode='42501';
      end if;
      insert into resourcehub_private.discovery_ratings(person,equipment,stars) values(actor,id_in,(p_data->>'stars')::smallint)
        on conflict(equipment,person) do update set stars=excluded.stars;
    when 'save' then
      if (select count(*) from resourcehub_private.discovery_saved where person=actor)>=20 then
        raise exception 'Remove a saved search first.' using errcode='54000'; end if;
      insert into resourcehub_private.discovery_saved(person,label,filters) values(actor,label_in,p_data->>'filters');
    when 'remove' then
      delete from resourcehub_private.discovery_saved where person=actor and id=id_in;
    when 'request' then
      if not exists(select from public.institution_memberships m join public.institutions i on i.id=m.institution_id
        where m.user_id=actor and i.id=id_in and i.is_active and m.status='active') then
        raise exception 'An active campus membership is required.' using errcode='42501'; end if;
      if (select count(*) from resourcehub_private.discovery_requests where person=actor)>=12 then
        raise exception 'Withdraw a request first.' using errcode='54000'; end if;
      insert into resourcehub_private.discovery_requests(person,campus,item) values(actor,id_in,label_in);
    when 'withdraw' then
      delete from resourcehub_private.discovery_requests where person=actor and id=id_in;
    else raise exception 'Unknown discovery action.' using errcode='22023';
  end case;
  return 'true';
end $$;

create function public.discovery_community(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic select resourcehub_private.discovery_community(p_action,p_data); end;
revoke all on function public.discovery_community(text,jsonb),resourcehub_private.discovery_community(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.discovery_community(text,jsonb),resourcehub_private.discovery_community(text,jsonb)
  to authenticated;

create function resourcehub_private.discovery_page(p_data jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=case when resourcehub_private.staff_assured(false) then auth.uid() end;
  origin uuid:=nullif(p_data->>'from','')::uuid;
  audience text:=p_data->>'audience';
  method text:=coalesce(lower(p_data->>'method'),'');
  sample text:=coalesce(lower(p_data->>'sample'),'');
  precision_in text:=coalesce(lower(p_data->>'precision'),'');
  city_in text:=coalesce(lower(p_data->>'city'),'');
  ceiling_in numeric:=nullif(p_data->>'max','')::numeric;
  pg integer:=greatest(1,least(coalesce((p_data->>'page')::int,1),99999999));
  minutes int:=coalesce((p_data->>'minutes')::int,60);
  ids uuid[];
  terms text[];
  needle text;
  result jsonb;
begin
  if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>12000
    or minutes not between 15 and 1440 or minutes%15<>0
    or length(p_data->>'q')>160 or length(method)>140 or length(sample)>140 or length(precision_in)>140
    or length(city_in)>120 or coalesce(jsonb_array_length(p_data->'ids'),0)>4 then
    raise exception 'Invalid discovery filters.' using errcode='22023';
  end if;
  ids:=array(select id::uuid from jsonb_array_elements_text(p_data->'ids') id);
  terms:=array(select distinct word from regexp_split_to_table(lower(coalesce(p_data->>'q','')),'[[:space:]]+') word
    where word<>'' and word not in ('the','a','an','to','for','with','my','i','need','want','find','me','of'));
  -- Select a literal candidate term only when it cannot be an experiment alias.
  select word into needle from unnest(terms||array[sample,precision_in]) word
    where length(word)>=3 and strpos('surface imaging morphology topography microscopy chemical identification molecular spectroscopy crystal structure diffraction phase analysis rapid prototyping prototype fabrication compound separation chromatography microscope',word)=0
    order by length(word) desc limit 1;
  if needle is not null then
    needle:='%'||replace(replace(replace(needle,chr(92),chr(92)||chr(92)),'%',chr(92)||'%'),'_',chr(92)||'_')||'%';
  end if;
  with campuses as materialized (
    select i.id,i.name,c.domain,c.city,c.departments,
      case when c.domain is not null then c.latitude::float8 end lat,
      case when c.domain is not null then c.longitude::float8 end lon
    from public.institutions i left join resourcehub_private.campus_profiles c on c.institution_id=i.id where i.is_active
  ), candidates as (
    select r.id from public.resources r where r.listed and r.archived_at is null and
      resourcehub_private.discovery_terms(r.name,r.category,r.description,r.location,r.use_cases,r.instructions,r.specifications) like needle
    union select l.resource_id from resourcehub_private.campus_labs l
      where lower(l.methods||' '||l.samples||' '||l.precision_note||' '||l.department||' '||l.lab) like needle
    union select r.id from campuses c join public.resources r on r.institution_id=c.id
      where lower(concat_ws(' ',c.name,c.city)) like needle and r.listed and r.archived_at is null
  ), facts as (
    select r.id,r.name,r.category,r.availability,r.under_repair,r.image_path,r.hourly_rate,r.max_duration_hours,
      c.id campus_id,c.name campus_name,c.domain,c.city,l.lab,l.department,
      coalesce(e.mode,'internal') access_mode,e.department access_department,e.partner_rate,e.visitor_rate,
      concat_ws(' · ',nullif(l.methods,''),nullif(array_to_string(r.use_cases,' · '),'')) uses,
      concat_ws(' · ',nullif(l.samples,''),(select string_agg(line,' · ') from unnest(r.instructions) line where line ~* '^sample prep(aration)?:')) samples,
      concat_ws(' · ',nullif(l.precision_note,''),(select string_agg(concat_ws(' ',item->>'label',item->>'value'),' · ')
        from jsonb_array_elements(case when jsonb_typeof(r.specifications)='array' then r.specifications else '[]' end) item
        where item->>'label' ~* 'precision|resolution|accuracy|tolerance|sensitivity')) accuracy,
      concat_ws(' ',resourcehub_private.discovery_terms(r.name,r.category,r.description,r.location,r.use_cases,r.instructions,r.specifications),
        lower(c.name),lower(c.city),lower(l.lab),lower(l.department)) overview,
      case when h.lat is not null and c.lat is not null then 12742*asin(sqrt(least(1,
        sin(radians(c.lat-h.lat)/2)^2+cos(radians(h.lat))*cos(radians(c.lat))*sin(radians(c.lon-h.lon)/2)^2))) end distance
    from public.resources r join campuses c on c.id=r.institution_id
      left join campuses h on h.id=origin
      left join resourcehub_private.equipment_access e on e.resource_id=r.id
      left join resourcehub_private.campus_labs l on l.resource_id=r.id and l.institution_id=c.id
        and c.domain is not null and l.department=any(c.departments)
    where r.listed and r.archived_at is null and (needle is null or r.id in (select id from candidates) or r.id=any(ids))
  ), expanded as (
    select f.*,lower(f.name||' '||uses) method_text,lower(concat_ws(' ',overview,uses,samples,accuracy)) literal from facts f
  ), classified as materialized (
    select f.*,concat_ws(' ',
      case when method_text ~ '\m(sem|afm|scanning electron|atomic force)\M' then 'surface imaging morphology topography microscopy' end,
      case when method_text ~ '\m(ftir|raman|spectrometers?|spectroscopy)\M' then 'chemical identification molecular spectroscopy' end,
      case when method_text ~ '\m(xrd|x-ray diffraction)\M' then 'crystal structure diffraction phase analysis' end,
      case when method_text ~ '\m(3d print[[:alnum:]]*|additive manufacturing)\M' then 'rapid prototyping prototype fabrication' end,
      case when method_text ~ '\m(hplc|gc-ms|chromatography)\M' then 'compound separation chromatography' end,
      case when method_text ~ '\m(microscopes?|microscopy)\M' then 'microscope microscopy imaging' end) aliases
    from expanded f
  ), ranked as materialized (
    select f.id,f.name,f.distance,score.points,
      case when score.related or (method<>'' and strpos(method_text,method)=0) then 'Related method'
        when score.named then 'Instrument name' when method<>'' then 'Published methods'
        when cardinality(terms)>0 then 'Listing details' else '' end reason
    from classified f cross join lateral (
      select coalesce(sum(case when strpos(lower(f.name),word)>0 then 5 when strpos(lower(f.uses),word)>0 then 3
        when strpos(f.literal,word)>0 then 2 else 1 end),0) points,
        bool_and(strpos(f.literal,word)>0 or strpos(f.aliases,word)>0) matches,
        bool_or(strpos(f.literal,word)=0) related,bool_or(strpos(lower(f.name),word)>0) named
      from unnest(terms) word
    ) score
    where coalesce(score.matches,true) and strpos(lower(samples),sample)>0 and strpos(lower(accuracy),precision_in)>0
      and (strpos(method_text,method)>0 or strpos(aliases,method)>0)
      and strpos(lower(concat_ws(' ',campus_name,city)),city_in)>0
      and (p_data->>'verified' is distinct from 'true' or domain is not null)
      and (p_data->>'open' is distinct from 'true' or (not under_repair and availability<>'unavailable' and max_duration_hours*60>=minutes))
      and case audience when 'researcher' then access_mode in ('external','restricted')
        when 'visit' then access_mode='external' or (access_mode='partners' and (origin is null or resourcehub_private.partnered(origin,campus_id)))
        else true end
      and (ceiling_in is null or (case when audience='visit' then coalesce(partner_rate,visitor_rate,hourly_rate)
        when audience='researcher' or access_mode='restricted' then coalesce(visitor_rate,hourly_rate)
        else hourly_rate end)<=ceiling_in)
  ), totals as (
    select count(*) n,greatest(1,least(pg,ceil(count(*)/12.0)::int)) current_page from ranked
  ), page_rows as (
    select * from ranked order by case when p_data->>'sort'='distance' then distance end nulls last,
      points desc,distance nulls last,name,id limit 12 offset (select (current_page-1)*12 from totals)
  ), payload as materialized (
    select f.id,jsonb_build_object(
      'resource',jsonb_build_object('id',f.id,'name',f.name,'category',f.category,'availability',f.availability,
        'underRepair',f.under_repair,'imagePath',f.image_path,'hourlyRate',f.hourly_rate,'maxDurationHours',f.max_duration_hours),
      'campus',jsonb_build_object('id',f.campus_id,'name',f.campus_name,'domain',f.domain),
      'lab',case when f.lab is not null then jsonb_build_object('lab',f.lab,'department',f.department) end,
      'policy',jsonb_build_object('mode',f.access_mode,'department',f.access_department,'visitor_rate',f.visitor_rate,'partner_rate',f.partner_rate),
      'distance',f.distance,'reason',p.reason,'listing',jsonb_build_object('methods',f.uses,'samples',f.samples,'precision',f.accuracy),
      'rating',(select jsonb_build_object('average',round(avg(stars),1),'count',count(*)) from resourcehub_private.discovery_ratings d where d.equipment=f.id having count(*)>=3),
      'canRate',actor is not null and exists(select from public.bookings b where b.resource_id=f.id and b.requester_user_id=actor and b.status='completed'),
      'canWatch',actor is not null and resourcehub_private.has_active_resource_role(f.campus_id,'student')
    ) item
    from classified f left join page_rows p on p.id=f.id where p.id is not null or f.id=any(ids)
  )
  select jsonb_build_object(
    'authenticated',actor is not null,'total',n,'page',current_page,
    'inventory',exists(select from public.resources r join campuses c on c.id=r.institution_id where r.listed and r.archived_at is null),
    'institutions',array(select jsonb_build_object('id',c.id,'name',c.name,'latitude',c.lat,'longitude',c.lon,'city',c.city,
      'member',actor is not null and exists(select from public.institution_memberships m where m.institution_id=c.id and m.user_id=actor and m.status='active'))
      from campuses c order by c.name,c.id),
    'selected',array(select item from payload where id=any(ids) order by array_position(ids,id)),
    'rows',array(select item from page_rows p join payload using(id)
      order by case when p_data->>'sort'='distance' then distance end nulls last,points desc,distance nulls last,name,id),
    'saved',array(select jsonb_build_object('id',s.id,'label',s.label,'filters',s.filters) from resourcehub_private.discovery_saved s where s.person=actor order by s.label),
    'requested',array(select jsonb_build_object('id',d.id,'label',d.item,'campus',c.name) from resourcehub_private.discovery_requests d join campuses c on c.id=d.campus where d.person=actor order by d.created_at desc),
    'demand',array(select jsonb_build_object('campus',c.name,'label',d.item,'count',count(*))
      from resourcehub_private.discovery_requests d join campuses c on c.id=d.campus
      where actor is not null and resourcehub_private.staff_assured(true) and resourcehub_private.is_institution_admin(c.id)
      group by c.name,d.item order by count(*) desc,d.item limit 40)
  ) into result from totals;
  return result;
end $$;

-- Availability uses the invoker's role and only the selected page of IDs.
-- Calling catalogue_window under a security definer would hide all openings.
create function public.discovery_page(p_data jsonb)
returns jsonb language sql stable security invoker set search_path=''
begin atomic
  with result as materialized (select resourcehub_private.discovery_page(p_data) val),
  shown as (select distinct item->'resource' r from result,
    jsonb_array_elements((val->'selected')||case when p_data->>'showOpenings'='true' then val->'rows' else '[]' end) item)
  select val || jsonb_build_object('openings',coalesce((select jsonb_object_agg(r->>'id',
    case when (r->>'underRepair')::boolean or r->>'availability'='unavailable'
      or (r->>'maxDurationHours')::int*60 < coalesce((p_data->>'minutes')::int,60) then '{"kind":"none"}'::jsonb
    when auth.uid() is not null then public.catalogue_window((r->>'id')::uuid,(p_data->>'day')::date,
      nullif(p_data->>'start','')::time,nullif(p_data->>'until','')::time,coalesce((p_data->>'minutes')::int,60)) end)
    from shown),'{}')) from result;
end;
revoke all on function public.discovery_page(jsonb),resourcehub_private.discovery_page(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.discovery_page(jsonb),resourcehub_private.discovery_page(jsonb) to anon,authenticated;
notify pgrst,'reload schema';
