// Disposable local CLI stack only. No URL or credential environment overrides.
// Keep the dump and object bytes in process memory. Never publish either.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

if (process.env.GITHUB_ACTIONS !== 'true' || !process.env.GITHUB_STEP_SUMMARY) {
  throw Error('Requires the disposable CI runner')
}
const local = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' }))
const api = 'http://127.0.0.1:54321'
assert.equal(local.API_URL, api)
assert.ok(local.SERVICE_ROLE_KEY && local.ANON_KEY)
const container = 'supabase_db_ResourceHub-improved'
const source = 'postgres'
const dbUser = 'supabase_admin'
const nonce = randomUUID().replaceAll('-', '')
const restore = 'drill_' + nonce
const bucket = 'drill-' + nonce
const target = 'recovered-' + nonce
const object = 'inspection.bin'
const slug = 'drill-' + nonce
const campus = randomUUID()
const bytes = randomBytes(32768)
const digest = data => createHash('sha256').update(data).digest('hex')
// Synchronous database restores may outlast the gateway keep-alive window.
// Each readback uses a fresh connection to avoid reusing an expired socket.
const options = { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Connection: 'close' } } }
const client = createClient(api, local.SERVICE_ROLE_KEY, options)
const anonymous = createClient(api, local.ANON_KEY, options)
function db(command, args, input) {
  return execFileSync('docker', ['exec', '-i', container, command, '-U', dbUser, ...args],
    { input, maxBuffer: 64 * 1024 * 1024, timeout: 120000, stdio: ['pipe', 'pipe', 'inherit'] })
}
function query(database, sql) {
  return db('psql', ['-X', '-Atq', '-v', 'ON_ERROR_STOP=1', '-d', database], sql).toString().trim()
}
async function checked(request) {
  const { data, error } = await request
  if (error) throw new Error('Local storage drill failed: ' + error.message)
  return data
}
async function download(name) {
  const blob = await checked(client.storage.from(name).download(object))
  return Buffer.from(await blob.arrayBuffer())
}
const buckets = []
let created = false
let seeded = false
try {
  // This job runs before fixtures. Reject an existing application database.
  assert.equal(query(source, 'select count(*) from public.institutions'), '0')
  assert.equal(query(source, 'select count(*) from auth.users'), '0')
  for (const name of [bucket, target]) {
    await checked(client.storage.createBucket(name, { public: false }))
    buckets.push(name)
  }
  await checked(client.storage.from(bucket).upload(object, bytes, { contentType: 'application/octet-stream' }))
  const backup = await download(bucket)
  assert.equal(digest(backup), digest(bytes))
  // The inactive institution tests real table constraints, triggers, and row
  // visibility. Its support mailbox intentionally records the file checksum.
  query(source, `insert into public.institutions(id,slug,name,is_active,support_email)
    values ('${campus}','${slug}','Recovery fixture',false,'${digest(bytes)}@example.test')`)
  seeded = true
  const archive = db('pg_dump', ['-Fc', '--no-publications', '--no-subscriptions',
    '-n', 'public', '-n', 'resourcehub_private', '-n', 'auth', '-n', 'storage', '-d', source])
  const started = performance.now()
  db('createdb', ['-T', 'template0', restore])
  created = true
  query(restore, `create schema if not exists extensions;
    create extension if not exists "uuid-ossp" with schema extensions;
    create extension if not exists pgcrypto with schema extensions;
    create extension if not exists btree_gist with schema extensions;`)
  db('pg_restore', ['--exit-on-error', '--single-transaction', '--clean', '--if-exists', '-d', restore], archive)
  // template0 restores can omit the stock public schema USAGE grant.
  for (const role of ["anon", "authenticated", "service_role"]) {
    assert.equal(query(source, "select has_schema_privilege('" + role + "','public','usage')"), "t")
    query(restore, "grant usage on schema public to " + role)
  }
  // Verify actual RLS, generated companion rows, and an application RPC.
  assert.equal(query(restore, `select count(*) from public.institutions i
    join resourcehub_private.institution_accountability_settings s on s.institution_id=i.id
    where i.id='${campus}' and i.slug='${slug}' and s.timezone='Asia/Kolkata'`), '1')
  assert.equal(query(restore, `set role anon; select count(*) from public.institutions where id='${campus}'`), '0')
  assert.equal(query(restore, "select has_function_privilege('anon','public.booking_pilot(text,jsonb)','EXECUTE')"), 'f')
  assert.equal(query(restore, `select count(*) from storage.objects where bucket_id='${bucket}' and name='${object}'`), '1')
  await checked(client.storage.from(target).upload(object, backup, { contentType: 'application/octet-stream' }))
  const file = await download(target)
  assert.equal(file.length, bytes.length)
  assert.equal(query(restore, `select split_part(support_email,'@',1) from public.institutions where id='${campus}'`), digest(file))
  const forbidden = await anonymous.storage.from(target).download(object)
  assert.ok(forbidden.error && !forbidden.data && [400,401,403,404].includes(Number(forbidden.error.status)), 'Restored bucket must remain private')
  const elapsed = Math.round(performance.now() - started)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `## Disposable recovery drill\n\nRestored application, auth and storage schemas and verified a private 32 KiB object in ${elapsed} ms. Synthetic data only. Row policies, role restrictions, trigger-generated settings, file digest and anonymous access checks passed.\n`)
} finally {
  if (created) db('dropdb', [restore])
  if (seeded) query(source, `delete from public.institutions where id='${campus}' and slug='${slug}' and not is_active`)
  for (const name of buckets) {
    await checked(client.storage.from(name).remove([object]))
    await checked(client.storage.deleteBucket(name))
  }
}
