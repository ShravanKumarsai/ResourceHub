import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { getDirectory } from '@/lib/resources/campus-queries'
import { formatDateTime, indiaDate } from '@/lib/format'
import { accessContext } from '../access/context'
import { RosterReview, type DepartmentRule } from './roster-review'

export const metadata = { title: 'Semester access' }
type Semester = {
  sso: boolean
  policies: DepartmentRule[]
  history: { action: string; at: string; note: string }[]
}

export default async function SemesterPage() {
  const context = await accessContext()
  if (!context) return <section className="surface-panel space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Semester access</h1>
    <Link className="text-link underline" href="/institution/access">Set up two-step verification to review enrollment</Link>
  </section>
  const { institution, supabase } = context
  const [directory, response] = await Promise.all([
    getDirectory(), supabase.rpc('semester', { p_action: 'read', p_data: { institution_id: institution.id } }),
  ])
  const campus = directory.institutions.find(item => item.id === institution.id)
  const data = response.data as Semester | null
  if (!campus?.domain || response.error || !data) return <section className="surface-panel space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Semester access</h1>
    <p role="alert">{campus && !campus.domain ? 'Verify your university domain before managing semester access.' :
      'Unable to load enrollment settings. Check your staff session and try again.'}</p>
    <Link className="text-link underline" href="/institution/onboarding">Review university setup</Link>
  </section>
  return <div className="mx-auto max-w-4xl space-y-5 wrap-anywhere">
    <header>
      <Link className="inline-flex min-h-11 items-center text-sm font-medium text-link underline" href="/institution/onboarding#enrollment">Back to university setup</Link>
      <h1 className="text-3xl font-semibold tracking-tight">Semester access</h1>
      <p className="mt-2 text-sm text-ink-muted">{campus.name} · All dates follow IST</p>
    </header>
    <section className="surface-panel space-y-2 p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="size-5 text-link" aria-hidden/>University sign-in</h2>
      <p className="text-sm">{campus.domain} · {!data.sso ? 'Ask your platform administrator to configure the SAML provider in Supabase.' :
        process.env.NEXT_PUBLIC_CAMPUS_SSO === 'true' ? 'Provider configured. The sign-in option is enabled.' :
          'Provider configured. The sign-in option is disabled on this site.'}</p>
      <p className="text-sm text-ink-muted">Students still need a separate enrollment approval before they can book.</p>
    </section>
    {campus.departments.length
      ? <RosterReview key={campus.id} campus={campus.id} departments={campus.departments} policies={data.policies} today={indiaDate()}/>
      : <Link className="inline-flex min-h-11 items-center text-link underline" href="/institution/onboarding#profile">Add a department to start reviewing enrollments</Link>}
    <section className="surface-panel space-y-3 p-5">
      <h2 className="text-lg font-semibold">Recent changes</h2>
      {!data.history.length ? <p className="text-sm text-ink-muted">No changes recorded.</p> :
        <ul className="divide-y divide-line text-sm">
          {data.history.map((event, index) => <li key={index} className="space-y-1 py-3">
            <p className="font-medium">{event.action} · {formatDateTime(event.at)}</p>
            <p className="text-ink-muted">{event.note}</p>
          </li>)}
        </ul>}
    </section>
  </div>
}
