import { createClient } from '@supabase/supabase-js'
import { connection } from 'next/server'
import { CircleCheck, CircleHelp } from 'lucide-react'
import { PageHeader, SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import type { Database } from '@/lib/supabase/database.types'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Service status' }

// Never use a signed-in session for the public checks.
async function checkServices() {
  const config = getOptionalSupabaseConfig()
  if (!config) return null
  const client = createClient<Database>(config.url, config.publishableKey, {
    auth: {persistSession:false, autoRefreshToken:false, detectSessionInUrl:false},
  })
  const deadline = AbortSignal.timeout(4500)
  function equipment() {
    return client.from('resources').select('id,institutions!inner(name)',{head:true,count:'exact'})
      .eq('listed',true).is('archived_at',null).eq('institutions.is_active',true)
  }
  const [listings, open, auth] = await Promise.all([
    equipment().abortSignal(deadline),
    equipment().eq('under_repair',false).neq('availability','unavailable').abortSignal(deadline),
    fetch(config.url+'/auth/v1/health',{signal:deadline,cache:'no-store',headers:{apikey:config.publishableKey}})
      .then(response => response.ok).catch(() => false),
  ])
  return {total:listings.count, open:open.count, auth}
}

export default async function Status() {
  await connection()
  const result = await checkServices().catch(() => null)
  const checks: [string, boolean, string][] = [
    ['Public catalogue', result?.total != null, 'Query published listings at active universities.'],
    ['Request availability', result?.open != null, 'Count listings accepting requests, including limited access.'],
    ['Sign-in service', !!result?.auth, 'Check whether the authentication service responds.'],
  ]
  return <div className="container-page space-y-6 py-10">
    <PageHeader title="Service status" description={'Checked '+formatDateTime(new Date().toISOString())+' · Refresh for a new check.'}
      actions={<a href="/status" className={buttonVariants({variant:'outline'})}>Check again</a>}/>
    <section className="rounded-2xl bg-navy p-6 text-white">
      <h2 className="text-lg font-semibold text-white">Public equipment</h2>
      <p className="my-3 text-2xl font-semibold text-emphasis">
        {result?.total != null && result.open != null ? result.open+' of '+result.total+' listings accepting requests' : 'Availability unknown'}
      </p>
      <p className="text-sm text-white/80">Check the instrument schedule and eligibility before booking.</p>
      <Link className="mt-3 inline-flex min-h-11 items-center underline" href="/explore">Explore resources</Link>
    </section>
    <SectionCard title="Live checks" description="A response does not verify account access, booking confirmations or email delivery.">
      <ul className="divide-y divide-line">
        {checks.map(([title,pass,note]) => {
          const Icon = pass ? CircleCheck : CircleHelp
          return <li key={title} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
            <div><h3 className="font-semibold">{title}</h3><p className="text-ink-muted">{note}</p></div>
            <span className={'inline-flex items-center gap-2 font-medium '+(pass ? 'text-status-approved' : 'text-status-pending')}>
              <Icon size={18} aria-hidden/>{pass ? 'Responding' : 'Could not verify'}
            </span>
          </li>
        })}
      </ul>
    </SectionCard>
    <Link className="inline-flex min-h-11 items-center font-medium text-link underline" href="/support">Report a problem</Link>
  </div>
}
