// Seed the local CLI stack only. Never use a linked project or deployment secrets.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const local = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' }))
const url = 'http://127.0.0.1:54321'
if (local.API_URL !== url || !process.env.GITHUB_ENV) throw Error('Requires disposable local CI stack')
const admin = createClient(url, local.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const env = {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.ANON_KEY,
  RH_TEST_HANDOVER_BOOKING: randomUUID(),
  RH_TEST_DISRUPTED: randomUUID(),
  RH_TEST_PREFERRED: randomUUID(),
  RH_TEST_PRIORITY: randomUUID(),
}
const ids = {}
for (const role of ['STUDENT', 'OWNER', 'ADMIN', 'APPLICANT', 'WEST_ADMIN']) {
  const email = role.toLowerCase() + '@resourcehub.test'
  const password = randomUUID() + 'Test!'
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  ids[role] = data.user.id
  console.log('::add-mask::' + password)
  if (role === 'WEST_ADMIN') continue
  env['RH_TEST_' + role + '_EMAIL'] = email
  env['RH_TEST_' + role + '_PASSWORD'] = password
}
const westCampus = randomUUID(), westAdmin = randomUUID()
const institution = randomUUID(), resource = randomUUID(), student = randomUUID(), owner = randomUUID(), administrator = randomUUID()
execFileSync('docker', ['exec','-i','supabase_db_ResourceHub-improved','psql','-U','postgres','-v','ON_ERROR_STOP=1'], {
  input: `
    begin;
    insert into public.institutions (id,name,slug) values ('${institution}','Local lab','local-lab'),
      ('${westCampus}','West campus','west-campus');
    insert into public.institution_memberships (id,institution_id,user_id,status,reviewed_at,verified_at) values
      ('${westAdmin}','${westCampus}','${ids.WEST_ADMIN}','active',now(),now()),
      ('${administrator}','${institution}','${ids.ADMIN}','active',now(),now()),
      ('${student}','${institution}','${ids.STUDENT}','active',now(),now()),
      ('${owner}','${institution}','${ids.OWNER}','active',now(),now());
    insert into public.institution_membership_roles (membership_id,role) values
      ('${westAdmin}','institution_admin'), ('${administrator}','institution_admin'), ('${student}','student'), ('${owner}','resource_owner');
    insert into public.resources (id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,approval_mode,listed)
      values ('${resource}','${institution}','${owner}','${ids.OWNER}','Test microscope','Equipment','Lab 1','Test microscope for the local handover test.','owner',true);
    insert into public.bookings (id,institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
      values ('${env.RH_TEST_HANDOVER_BOOKING}','${institution}','${resource}','${student}','${ids.STUDENT}',now()-interval '10 minutes',now()+interval '40 minutes','Local handover check','approved');
    insert into public.resources (id,institution_id,owner_membership_id,owner_user_id,name,category,location,description,approval_mode,listed)
      values ('${randomUUID()}','${institution}','${owner}','${ids.OWNER}','Alternative microscope','Equipment','Lab 2','Second microscope for maintenance transfers.','automatic',true);
    insert into public.bookings (id,institution_id,resource_id,requester_membership_id,requester_user_id,starts_at,ends_at,purpose,status)
      select id::uuid,'${institution}','${resource}','${student}','${ids.STUDENT}',
        (current_date+d+time '10:00') at time zone 'Asia/Kolkata',(current_date+d+time '11:00') at time zone 'Asia/Kolkata',
        'Original microscope session','approved'
      from (values ('${env.RH_TEST_DISRUPTED}',4),('${env.RH_TEST_PREFERRED}',7),('${env.RH_TEST_PRIORITY}',11)) v(id,d);
    commit;
  `,
})
env.RH_TEST_HANDOVER_RESOURCE = resource
for (const [name, value] of Object.entries(env)) {
  if (!value) throw Error('Missing local setting ' + name)
  appendFileSync(process.env.GITHUB_ENV, name + '=' + value + '\n')
}
