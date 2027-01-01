// Run after e2e/handover-fixture.mjs in the disposable local stack. Each
// contender creates an isolated student, holds the same slot, makes a real
// booking, verifies it consumed the hold and rolls the transaction back.
// Existing reservation_controls_concurrency.test.sql checks committed winners.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'

const container = process.argv.includes('--rh-pg') ? 'rh-pg' : 'supabase_db_ResourceHub-improved'
const workers = 10
const attempt = () => new Promise((resolve, reject) => {
  const actor = randomUUID()
  const member = randomUUID()
  const process = execFile('docker', [
    'exec', '-i', container, 'psql', '-XAtq', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1',
  ], {timeout: 45_000}, (error, output) => {
    if (error || !output.trim().match(/^ok[|][0-9.]+$/)) {
      reject(new Error('Booking contention failed. Check the local handover fixture and migrations.'))
    } else {
      resolve(Number(output.trim().split('|')[1]))
    }
  })
  process.stdin.end(`
    begin;
    set local statement_timeout='30s';
    select r.id as resource, i.id as campus
    from public.resources r join public.institutions i on i.id=r.institution_id
    where r.name='Alternative microscope' and i.slug='local-lab' and r.listed and r.approval_mode='automatic'
      and exists(select from auth.users where email='student@resourcehub.test') \\gset
    insert into auth.users(id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values ('${actor}', 'authenticated','authenticated','${actor}@example.invalid',now(),'{}','{}',now(),now());
    insert into public.institution_memberships(id,institution_id,user_id,status,verified_at,reviewed_at)
      values ('${member}',:'campus','${actor}','active',now(),now());
    insert into public.institution_membership_roles(membership_id,role) values ('${member}','student');
    set local role authenticated;
    set local request.jwt.claim.sub='${actor}';
    set local request.jwt.claims='{"role":"authenticated","aal":"aal1","sub":"${actor}"}';
    select (current_date+14+time '10:00') at time zone 'Asia/Kolkata' as a,
           (current_date+14+time '11:00') at time zone 'Asia/Kolkata' as z,
           clock_timestamp() as started \\gset
    select jsonb_build_object('resource',:'resource'::uuid,'starts',:'a'::timestamptz,'ends',:'z'::timestamptz) as slot \\gset
    select public.booking_intent('hold',:'slot')->'mine'->>'issued' as issued \\gset
    select public.request_resource_booking(:'resource',:'a',:'z','Concurrent handover test',gen_random_uuid()) as chosen \\gset
    select 'ok',round(extract(epoch from clock_timestamp()-:'started'::timestamptz)*1000)
      where :'issued' is not null
      and public.booking_intent('check',:'slot')->>'mine' is null
      and exists(select from public.bookings where id=:'chosen' and status='approved');
    rollback;
  `)
})

const start = performance.now()
const durations = (await Promise.all(Array.from({length: workers}, attempt))).sort((a,b) => a-b)
console.log(`${workers} concurrent hold and book attempts rolled back in ${Math.round(performance.now()-start)} ms.`)
console.log(`Database duration in ms · median ${durations[workers/2]} · max ${durations.at(-1)}`)
