-- Keep catalogue queries under the caller's row policies and column grants.
-- A page and its facet counts come from the same snapshot.
create function public.search_resource_catalogue(filters jsonb)
returns jsonb
language plpgsql stable security invoker
set search_path = ''
as $$
declare
  words text;
  terms tsquery;
  requested integer;
  result jsonb;
begin
  if jsonb_typeof(filters) is distinct from 'object' or octet_length(filters::text) > 32768 then
    raise exception 'Invalid catalogue request' using errcode = '22023';
  end if;
  words := lower(btrim(left(filters->>'q',160)));
  words := coalesce(regexp_replace(normalize(words, NFKD), U&'[\0300-\036F]', '', 'g'), '');
  terms := case when words <> '' then plainto_tsquery('english', words) end;
  requested := case when filters->>'page' ~ '^[1-9][0-9]{0,7}$' then (filters->>'page')::int else 1 end;

  with inventory as (
    select r.id, r.name, r.availability, r.created_at, r.hourly_rate, i.name as campus,
      btrim(regexp_replace(r.category, '\s+', ' ', 'g')) as category,
      lower(regexp_replace(normalize(r.name, NFKD), U&'[\0300-\036F]', '', 'g')) as title,
      lower(regexp_replace(normalize(concat_ws(' ', r.name, r.category, i.name, r.location, r.description,
        array_to_string(r.highlights,' '), r.specifications::text, array_to_string(r.use_cases,' ')), NFKD),
        U&'[\0300-\036F]', '', 'g')) as body
    from public.resources r join public.institutions i on i.id = r.institution_id
    where r.listed and r.archived_at is null and i.is_active
      and case filters->>'cost' when 'free' then r.hourly_rate = 0 when 'paid' then r.hourly_rate > 0 else true end
  ), matches as materialized (
    select id, name, category, campus, availability, created_at, hourly_rate,
      case when words = '' then 0 when title = words then 5
           when starts_with(title,words) then 4 when strpos(title, words) > 0 then 3
           when to_tsvector('english', title) @@ terms then 2
           when strpos(lower(category), words) > 0 then 1 else 0 end as score,
      coalesce(filters->'categories','[]') = '[]' or (filters->'categories') ? category as cat_ok,
      coalesce(filters->'institutions','[]') = '[]' or (filters->'institutions') ? campus as campus_ok,
      coalesce(filters->'availability','[]') = '[]' or (filters->'availability') ? availability as status_ok
    from inventory
    where words = '' or to_tsvector('english',body) @@ terms
       or not exists (select from unnest(regexp_split_to_array(words,'\s+')) t where strpos(body,t) = 0)
  ), chosen as (
    select * from matches where cat_ok and campus_ok and status_ok
  ), summary as (
    select count(*) as total, least(requested,greatest(1,(count(*)+11)/12)) as page from chosen
  ), ranked as (
    select id, row_number() over (order by
      case when filters->>'sort' = 'price' then hourly_rate end,
      case when filters->>'sort' = 'name' then lower(name) end,
      case when filters->>'sort' = 'availability' then availability end,
      case when coalesce(filters->>'sort','relevance') = 'relevance' then score end desc,
      created_at desc, id) as pos
    from chosen order by pos
    limit 12 offset (select (page - 1) * 12 from summary)
  ), entries as (
    select ranked.pos, r.id, r.institution_id, r.name, r.category, r.location,
      r.image_path, r.specifications, r.highlights, r.availability, r.hourly_rate, r.max_duration_hours,
      r.approval_mode, r.training, r.eligibility, r.safety, r.listed,
      jsonb_build_object('name',i.name) as institutions
    from ranked join public.resources r on r.id = ranked.id
    join public.institutions i on i.id = r.institution_id
  )
  select jsonb_build_object(
    'total', summary.total, 'page', summary.page,
    'rows', coalesce((select jsonb_agg(to_jsonb(e)-'pos' order by e.pos) from entries e),'[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_array(category,n) order by category)
       from (select category,count(*) filter(where campus_ok and status_ok) n from matches group by category) c),'[]'),
    'institutions', coalesce((select jsonb_agg(jsonb_build_array(campus,n) order by campus)
       from (select campus,count(*) filter(where cat_ok and status_ok) n from matches group by campus) i),'[]'),
    'availability', coalesce((select jsonb_agg(jsonb_build_array(availability,n))
       from (select availability,count(*) filter(where cat_ok and campus_ok) n from matches group by availability) a),'[]')
  ) into result from summary;
  return result;
end;
$$;

revoke all on function public.search_resource_catalogue(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.search_resource_catalogue(jsonb) to anon, authenticated;
