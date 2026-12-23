begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('00000000-0000-4000-8000-000000009851','authenticated','authenticated',
 'catalogue@example.invalid','',now(),'{}','{}',now(),now());

insert into public.institutions (id,name,slug) values
('00000000-0000-4000-8000-000000009852','Catalogue Test Institute','catalogue-9852');
insert into public.institution_memberships (id, institution_id, user_id, status, reviewed_at, verified_at)
values ('00000000-0000-4000-8000-000000009853','00000000-0000-4000-8000-000000009852',
 '00000000-0000-4000-8000-000000009851','active',now(),now());
insert into public.institution_membership_roles (membership_id,role)
values ('00000000-0000-4000-8000-000000009853','resource_owner');

insert into public.resources (
 institution_id, owner_membership_id, owner_user_id, name, category,
 location, description, listed, hourly_rate, use_cases
)
select
 '00000000-0000-4000-8000-000000009852','00000000-0000-4000-8000-000000009853',
 '00000000-0000-4000-8000-000000009851',
 case when n = 1 then 'Sapphire' when n = 14 then 'Confidential' else 'CNC tool '||n end,
 case when n = 1 then 'Microscopy' else 'Fabrication' end,
 'Café 9852', 'Inspecting sapphire samples at the test lab.', n <= 13, n - 1, array['Milling plastics']
from generate_series(1,14) n;

set local role anon;
select is(public.search_resource_catalogue('{"q":"cafe 9852"}')->>'total','13','Search matches accented locations and excludes unlisted resources');
select is(public.search_resource_catalogue('{"q":"sapphire 9852"}')->>'total','13','Terms can span different listing fields');
select is(public.search_resource_catalogue('{"q":"sapphire","institutions":["Catalogue Test Institute"]}')#>>'{rows,0,name}',
 'Sapphire','Exact title ranks ahead of description matches');
select is(public.search_resource_catalogue('{"q":"mill plastic 9852"}')->>'total','13','Search matches inflected use cases');
select is(public.search_resource_catalogue('{"q":"9852","cost":"paid"}')->>'total','12','Paid filter is enforced');
select is(public.search_resource_catalogue('{"q":"9852","categories":["Microscopy"]}')#>>'{categories,0,1}',
 '12','Sibling category count remains visible');
select is(jsonb_array_length(public.search_resource_catalogue('{"q":"9852"}')->'rows'),12,'Page size is capped');
select is(jsonb_array_length(public.search_resource_catalogue('{"q":"9852","page":999}')->'rows'),1,'Requests beyond the last page are clamped');
select ok(not ((public.search_resource_catalogue('{"q":"9852"}')#>'{rows,0}') ? 'owner_user_id'), 'No private resource fields');
select is(public.search_resource_catalogue('{"q":"9852","availability":["unavailable"]}')->>'total','0','Status filter is respected');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000009851',true);
select is(public.search_resource_catalogue('{"q":"confidential 9852"}')->>'total','0','An owner sees only listed equipment in search');
reset role;
update public.institutions set is_active = false where slug='catalogue-9852';
set local role anon;
select is(public.search_resource_catalogue('{"q":"9852"}')->>'total','0','Deactivated institutions disappear from search');
reset role;
select * from finish();
rollback;
