// Rehearse a scoped restore on the disposable local CI stack only. The dump
// contains a synthetic equipment record and file manifest, never campus rows.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const started = performance.now()
const api = 'http://127.0.0.1:25421'
const container = 'supabase_db_ResourceHub-improved'
const token = randomUUID().replaceAll('-', '')
const schema = 'drill_' + token
const restored = 'restore_' + token
const bucket = 'restore-' + token
const institution = randomUUID()
const resource = randomUUID()
const file = resource + '/inspection.bin'
const original = randomBytes(32 * 1024)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function run(command, args, input) {
  try {
    return execFileSync(command, args, {
      input, stdio: ['pipe', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 8 * 1024 * 1024,
    })
  } catch (error) {
    // Never include CLI status output, which contains credentials.
    const detail = command === 'docker' ? error.stderr?.toString().slice(-400) : ''
    throw Error('Local ' + command + ' step failed. ' + (detail || 'Check the CI stack.'))
  }
}

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) {
  throw Error('Use the disposable GitHub Actions runner with its local Docker socket.')
}

const local = JSON.parse(run('supabase', ['status', '-o', 'json']).toString())
if (local.API_URL !== api || !local.SERVICE_ROLE_KEY || !local.ANON_KEY ||
    !local.DB_URL || new URL(local.DB_URL).host !== '127.0.0.1:25422') {
  throw Error('Expected the local ResourceHub CLI stack.')
}

function db(args, input) {
  return run('docker', ['--host', 'unix:///var/run/docker.sock', 'exec', '-i', container, ...args], input)
}
function query(sql, database = 'postgres') {
  return db(['psql', '-X', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', '-d', database], sql).toString().trim()
}

function storage(key) {
  return createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (url, init) => {
        if (new URL(url).origin !== api) throw Error('Unexpected Storage origin')
        return fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) })
      },
    },
  }).storage
}

const admin = storage(local.SERVICE_ROLE_KEY)
const anon = storage(local.ANON_KEY)
const objects = admin.from(bucket)
async function check(result, step) {
  const { data, error } = await result
  if (error) throw Error(step + ' failed (' + (error.statusCode ?? 'unknown') + ')')
  return data
}
async function download(path) {
  const blob = await check(objects.download(path), 'Read private object')
  return Buffer.from(await blob.arrayBuffer())
}
async function denyAnonymous(path) {
  const { data, error } = await anon.from(bucket).download(path)
  if (data || !error || ![400,401,403,404].includes(Number(error.statusCode ?? error.status))) {
    throw Error('Could not establish anonymous denial.')
  }
}

const cleanup = []
try {
  await check(admin.createBucket(bucket, { public: false }), 'Create private bucket')
  cleanup.push(() => check(admin.deleteBucket(bucket), 'Remove empty bucket'))
  cleanup.push(() => check(objects.remove([file]), 'Remove synthetic object'))
  await check(objects.upload(file, original, { contentType: 'application/octet-stream' }), 'Upload synthetic object')
  const backup = await download(file)
  assert.equal(digest(backup), digest(original))
  await denyAnonymous(file)

  // Use the application's actual column types without reading existing rows.
  // Capture indexes, a relationship, RLS and a byte-integrity manifest.
  query(`
    begin;
    create schema ${schema};
    create table ${schema}.institutions as select id,name from public.institutions with no data;
    create table ${schema}.resources as select id,institution_id,name,listed from public.resources with no data;
    alter table ${schema}.institutions add primary key(id);
    alter table ${schema}.resources add primary key(id),
      add foreign key(institution_id) references ${schema}.institutions(id),
      add column object_path text not null, add column sha256 text not null;
    alter table ${schema}.institutions enable row level security;
    alter table ${schema}.resources enable row level security;
    insert into ${schema}.institutions values ('${institution}','Synthetic campus');
    insert into ${schema}.resources values ('${resource}','${institution}','Test instrument',false,'${file}','${digest(backup)}');
    commit;
  `)
  cleanup.push(() => query('drop schema if exists ' + schema + ' cascade;'))
  const dump = db(['pg_dump', '-U', 'postgres', '-Fc', '--schema', schema, '-d', 'postgres'])
  assert.equal(dump.subarray(0,5).toString(), 'PGDMP')
  db(['createdb', '-U', 'postgres', '--template=template0', restored])
  cleanup.push(() => db(['dropdb', '-U', 'postgres', restored]))
  db(['pg_restore', '-U', 'postgres', '--no-owner', '--no-privileges', '--single-transaction',
    '--exit-on-error', '-d', restored], dump)
  const manifest = JSON.parse(query(`
    select row_to_json(x) from (
      select r.id, r.name, i.name as campus, r.object_path, r.sha256, r.listed
      from ${schema}.resources r join ${schema}.institutions i on i.id=r.institution_id
      where i.id='${institution}'
    ) x;
  `, restored))
  assert.deepEqual(manifest, {
    id: resource, name: 'Test instrument', campus: 'Synthetic campus', object_path: file,
    sha256: digest(original), listed: false,
  })
  assert.equal(query(`
    grant usage on schema ${schema} to anon;
    grant select on ${schema}.resources to anon;
    set role anon;
    select count(*) from ${schema}.resources;
  `, restored), '0', 'Restored RLS must block anonymous reads')

  await check(objects.remove([file]), 'Delete source object')
  const { error, data } = await objects.download(file)
  if (data || !error || ![400,404].includes(Number(error.statusCode ?? error.status))) {
    throw Error('Source object deletion could not be verified.')
  }
  await check(objects.upload(manifest.object_path, backup, { contentType: 'application/octet-stream' }), 'Restore object')
  assert.equal(digest(await download(file)), manifest.sha256)
  await denyAnonymous(file)
} finally {
  const errors = []
  for (const task of cleanup.reverse()) {
    try { await task() } catch (error) { errors.push(error) }
  }
  if (errors.length) throw new AggregateError(errors, 'Isolated recovery cleanup failed.')
}
console.log('Restored synthetic SQL records and 32 KiB of private Storage, verified isolation and cleaned up in ' +
  ((performance.now() - started)/1000).toFixed(1) + ' s.')
