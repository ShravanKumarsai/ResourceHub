import type { Metadata } from 'next'
import { ArrowLeft, BadgeCheck, BookOpenCheck, Inbox, Send } from 'lucide-react'
import { AccountSecurity } from '@/components/auth/account-security'
import { OperationsSummary } from '@/components/dashboard/operations-summary'
import { ApplicationReview, kindLabels } from '@/components/institution/application-review'
import { CampusProfile, Partnerships, RosterManagement } from '@/components/institution/campus-management'
import { institutionDateTime } from '@/components/institution/ist'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { getDirectory } from '@/lib/resources/campus-queries'
import { indiaDate } from '@/lib/format'
import { accessContext, adminData } from './context'
import { selectCampus } from './actions'
import { NativeSelect } from '@/components/ui/native-select'
import { reviewStage } from './model'

export const metadata: Metadata = { title: 'Institution access' }

const sections = {
  requests: 'Applications', visits: 'Endorsements', grants: 'Granted access',
  roster: 'Roster', partners: 'Partners', profile: 'Profile', history: 'History',
}
type View = keyof typeof sections
const size = 15
function path(view: View, page = 1) {
  return '/institution/access?view=' + view + (page > 1 ? '&page=' + page : '')
}

export default async function AccessPage({ searchParams }: {
  searchParams: Promise<{ view?: string; page?: string }>
}) {
  const context = await accessContext()
  const back = <Link href="/institution/dashboard" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-link">
    <ArrowLeft aria-hidden size={16} /> Dashboard
  </Link>
  if (!context) return <div className="max-w-xl space-y-4">{back}
    <h1 className="text-2xl font-semibold">Protect student records</h1>
    <p className="text-sm leading-6 text-ink-muted">Connect an authenticator to view applications, private documents and enrollment records.
      You’ll use a code each time you sign in. Confirm your campus recovery contact before continuing.</p>
    <AccountSecurity canEnroll factors={[]} destination="/institution/access" />
  </div>

  const [data, directory, query] = await Promise.all([adminData(context), getDirectory().catch(() => null), searchParams])
  const id = context.institution.id
  const campus = directory?.institutions.find(i => i.id === id)
  if (!data || !directory || !campus) return <div className="space-y-4">{back}
    <h1 className="text-2xl font-semibold">Institution access</h1>
    <p role="alert">Access records are unavailable. Check your staff session and try again.</p>
    <Link href="/institution/access" className={buttonVariants({ variant: 'outline' })}>Try again</Link>
  </div>

  const names = new Map(directory.institutions.map(i => [i.id, i.name]))
  const view = typeof query.view === 'string' && Object.hasOwn(sections, query.view) ? query.view as View : 'requests'
  const today = indiaDate()
  const requests = data.applications.filter(a => reviewStage(a, id) === 'approve')
  const visits = data.applications.filter(a => reviewStage(a, id) === 'endorse')
  const grants = data.applications.filter(a => reviewStage(a, id) === 'revoke' && a.valid_until && a.valid_until >= today)
  const queue = view === 'requests' ? requests : view === 'visits' ? visits : view === 'grants' ? grants : null
  const count = queue?.length ?? (view === 'roster' ? data.roster.length : view === 'history' ? data.events.length : 0)
  const pages = Math.ceil(count / size)
  const page = Math.max(1, Math.min(pages, Number.isSafeInteger(Number(query.page)) ? Number(query.page) : 1))
  const start = (page - 1) * size
  const bookingCount = data.totals.reduce((sum, t) => sum + Number(t.count), 0)

  return <div className="min-w-0 space-y-5 wrap-anywhere">
    {back}
    <header>
      <p className="eyebrow">{campus.name}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Institution access</h1>
    </header>
    {context.campuses.length > 1 && <form action={selectCampus} className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 gap-1 text-sm font-medium">Administer university
        <NativeSelect name="campus" defaultValue={id} className="h-11">
          {context.campuses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
      </label>
      <button type="submit" className={buttonVariants({ variant: 'outline' })}>Switch university</button>
    </form>}
    <OperationsSummary label="Access at a glance" items={[
      { icon: Inbox, label: 'Applications', detail: 'Ready for review', value: requests.length, href: path('requests') },
      { icon: Send, label: 'Endorsements', detail: 'Outgoing visits', value: visits.length, href: path('visits') },
      { icon: BadgeCheck, label: 'Grants', detail: 'Current and upcoming', value: grants.length, href: path('grants') },
      { icon: BookOpenCheck, label: 'Bookings', detail: 'Usage by group', value: bookingCount, href: path('history') },
    ]} />
    {data.affected.length > 0 && <details className="rounded-xl border border-status-pending/30 bg-status-pending-bg p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-status-pending">Bookings requiring review ({data.affected.length})</summary>
      <p className="my-2 leading-6">Access has changed. Coordinate with equipment managers before these visits.</p>
      <ul className="max-h-60 divide-y divide-line overflow-y-auto">
        {data.affected.map(b => <li key={b.booking_id} className="py-2">
          {institutionDateTime(b.starts_at)} · {b.status} · Booking {b.booking_id}
        </li>)}
      </ul>
    </details>}
    <nav aria-label="Access management" className="flex flex-wrap gap-1 rounded-xl bg-surface p-1">
      {(Object.keys(sections) as View[]).map(key => <Link key={key} href={path(key)} aria-current={view === key ? 'page' : undefined}
        className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors hover:bg-teal-soft aria-[current=page]:bg-navy aria-[current=page]:text-white">
        {sections[key]}
      </Link>)}
    </nav>
    {queue && <>
      <section>
        <h2 className="text-xl font-semibold">{sections[view]} ({queue.length})</h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
          {view === 'visits' ? 'Verify each student’s current enrollment before sending their request to the host university.' :
            view === 'grants' ? 'Review approved enrollment and equipment access. Revoking a grant may affect future bookings.' :
              'Verify campus enrollment or review a project for specific equipment. Visiting students appear here once their college endorses them.'}
        </p>
      </section>
      {!queue.length ? <p className="surface-panel p-5 text-sm text-ink-muted">
        {view === 'grants' ? 'No current or upcoming grants.' : 'No requests waiting for review.'}
      </p> : <div className="space-y-3">{queue.slice(start, start + size).map(app =>
        <ApplicationReview key={app.id + app.status} app={app} campus={id} names={names} self={context.user.id} />)}
      </div>}
    </>}
    {view === 'roster' && <RosterManagement campus={campus} rows={data.roster.slice(start, start + size)} />}
    {view === 'partners' && <Partnerships campus={id} names={names} partnerships={data.partnerships} />}
    {view === 'profile' && <CampusProfile campus={campus} />}
    {view === 'history' && <>
      <section className="surface-panel space-y-3 p-4 text-sm">
        <h2 className="text-lg font-semibold">Bookings by applicant group</h2>
        {!data.totals.length && <p className="text-ink-muted">No usage recorded yet.</p>}
        {data.totals.map(t => <p key={t.kind}>{kindLabels[t.kind] ?? t.kind} · {t.count} bookings · {Number(t.hours).toFixed(1)} hours</p>)}
      </section>
      <section className="surface-panel p-4">
        <h2 className="text-lg font-semibold">Access history</h2>
        {!data.events.length && <p className="mt-2 text-sm text-ink-muted">No access changes yet.</p>}
        <ol className="mt-2 divide-y divide-line text-sm">
          {data.events.slice(start, start + size).map((event, i) => {
            const app = data.applications.find(a => a.id === event.application_id)
            return <li key={i} className="space-y-1 py-3">
              <p className="font-semibold capitalize">{event.action.replaceAll('_', ' ')}</p>
              <p className="text-ink-muted">{institutionDateTime(event.created_at)}{app && ' · ' + app.email}</p>
              {event.note && <p>{event.note}</p>}
            </li>
          })}
        </ol>
      </section>
    </>}
    {pages > 1 && <nav aria-label="Pages" className="flex flex-wrap items-center gap-3 text-sm">
      {page > 1 && <Link className={buttonVariants({ variant: 'outline' })} href={path(view, page - 1)}>Previous</Link>}
      <span>Page {page} of {pages}</span>
      {page < pages && <Link className={buttonVariants({ variant: 'outline' })} href={path(view, page + 1)}>Next</Link>}
    </nav>}
  </div>
}
