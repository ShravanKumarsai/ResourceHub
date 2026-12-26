import { handoverAction } from '@/app/bookings/schedule'
import { AvailabilityBadge } from '@/components/status-badge'
import type { Availability } from '@/lib/types'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowRight, CalendarCheck, Clock, FlaskConical, Search, ShieldAlert } from 'lucide-react'
import { indiaTime } from '@/lib/format'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { DashboardQueryError } from '@/components/dashboard/dashboard-state'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { logSupabaseError } from '@/lib/supabase/dev-error'

function formatDateOnly(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
  }).format(date)
}

export async function StudentDashboard() {
  const { supabase, user } = await requireWorkspaceRole('student')

  const [profileResult, bookingsResult, incidentsResult, resourcesResult] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    supabase
      .from('bookings')
      .select('id, status, starts_at, ends_at, resources(name, location, under_repair)')
      .eq('requester_user_id', user.id)
      .in('status', ['approved', 'pending', 'in_use'])
      .order('starts_at', { ascending: true }),
    supabase
      .from('incidents')
      .select('id', { count: 'exact', head: true })
      .eq('reporter_user_id', user.id)
      .neq('status', 'resolved'),
    supabase
      .from('resources')
      .select('id, name, category, location, availability, under_repair, listed')
      .eq('listed', true)
      .order('created_at', { ascending: false })
      .limit(3),
  ])

  if (profileResult.error) logSupabaseError('Loading student dashboard profile failed', profileResult.error)
  if (bookingsResult.error) logSupabaseError('Loading student dashboard bookings failed', bookingsResult.error)
  if (incidentsResult.error) logSupabaseError('Loading student dashboard incidents failed', incidentsResult.error)
  if (resourcesResult.error) logSupabaseError('Loading student dashboard resources failed', resourcesResult.error)

  const profileName = profileResult.data?.display_name?.trim() || user.email?.split('@')[0] || 'Student'
  const bookings = bookingsResult.data ?? []
  const now = new Date()
  const upcoming = bookings
    .filter((booking) => booking.status === "in_use" || new Date(booking.ends_at) > now)
    .filter((booking) => ['approved', 'pending', 'in_use'].includes(booking.status))
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
  const nextSession = upcoming.find(b => b.status === "in_use") ?? upcoming.find((booking) => booking.status === 'approved' || booking.status === 'in_use')
  const paused = nextSession?.status === 'approved' && (nextSession.resources as { under_repair?: boolean } | null)?.under_repair
  const action = nextSession && !paused && handoverAction(nextSession.status, nextSession.starts_at, nextSession.ends_at, now.getTime())
  const pendingCount = bookings.filter((booking) => booking.status === 'pending').length
  const activeCount = bookings.filter((booking) => booking.status === 'in_use').length
  const openIncidents = incidentsResult.count ?? 0

  const statCards = [
    { label: 'Upcoming sessions', value: bookingsResult.error ? '—' : upcoming.length, detail: bookingsResult.error ? 'Booking data is unavailable.' : 'Approved and pending', tone: 'bg-navy text-white' },
    { label: 'Awaiting approval', value: bookingsResult.error ? '—' : pendingCount, detail: bookingsResult.error ? 'Booking data is unavailable.' : 'Owner decisions pending', tone: 'bg-status-pending-bg text-status-pending' },
    { label: 'Currently in use', value: bookingsResult.error ? '—' : activeCount, detail: bookingsResult.error ? 'Booking data is unavailable.' : 'Checked out to you', tone: 'bg-status-approved-bg text-status-approved' },
    { label: 'Open incidents', value: incidentsResult.error ? '—' : openIncidents, detail: incidentsResult.error ? 'Incident data is unavailable.' : 'Reported by you', tone: 'bg-surface text-navy' },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${profileName}`}
        description="Check your next session, review requests or find equipment."
        actions={<Link href="/student/explore" className={buttonVariants()}><Search aria-hidden /> Explore resources</Link>}
      />

      {profileResult.error ? (
        <DashboardQueryError title="Your profile could not be loaded" />
      ) : null}
      {bookingsResult.error ? (
        <DashboardQueryError title="Your bookings could not be loaded" />
      ) : null}
      {incidentsResult.error ? (
        <DashboardQueryError title="Your incident summary could not be loaded" />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <article key={card.label} className="surface-panel p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-ink-muted text-[11px] font-semibold uppercase tracking-[0.08em]">{card.label}</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">{card.value}</p>
              </div>
              <span className={`flex size-10 items-center justify-center rounded-xl ${card.tone}`}>
                {card.label.includes('Upcoming') ? <CalendarCheck className="size-4" /> : card.label.includes('approval') ? <Clock className="size-4" /> : card.label.includes('in use') ? <ShieldAlert className="size-4" /> : <FlaskConical className="size-4" />}
              </span>
            </div>
            <p className="text-ink-muted mt-2 text-xs">{card.detail}</p>
          </article>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <SectionCard title="Upcoming bookings" actions={<Link href="/student/bookings" className="text-teal text-[13px] font-medium hover:underline">View all</Link>}>
          {bookingsResult.error ? (
            <p className="text-ink-muted text-sm">Upcoming bookings are unavailable until the query succeeds.</p>
          ) : upcoming.length ? (
            <ul className="space-y-3">
              {upcoming.slice(0, 5).map((booking) => {
                const resource = booking.resources as { name?: string; location?: string } | null
                return (
                  <li key={booking.id} className="border-line-muted flex items-start justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0">
                    <div>
                      <p className="font-medium">{resource?.name ?? 'Resource'}</p>
                      <p className="text-ink-muted text-sm">{resource?.location ?? 'Location unavailable'}</p>
                    </div>
                    <div className="text-right text-sm">
                      <p>{formatDateOnly(booking.starts_at)}</p>
                      <p className="text-ink-muted">{indiaTime(booking.starts_at)}–{indiaTime(booking.ends_at)} IST</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <EmptyState icon={CalendarCheck} title="No upcoming bookings" description="Your booked sessions will appear here when they are submitted and approved." action={<Link href="/student/explore" className={buttonVariants()}>Explore resources</Link>} />
          )}
        </SectionCard>

        <div className="space-y-6">
          {nextSession ? (
            <section className="rounded-xl bg-navy p-5 text-white">
              <p className="text-xs font-semibold tracking-[0.08em] text-white/70 uppercase">{nextSession.status === 'in_use' ? 'In use' : 'Next session'}</p>
              <h2 className="mt-2 text-lg font-semibold text-white">{(nextSession.resources as { name?: string } | null)?.name ?? 'Resource'}</h2>
              <p className="mt-1 text-sm text-white/80">{formatDateOnly(nextSession.starts_at)}, {indiaTime(nextSession.starts_at)}–{indiaTime(nextSession.ends_at)} IST</p>
              {paused && <p className="mt-2 text-sm text-white">Under maintenance · Checkout paused</p>}
              <Link href={action === 'return' || action === 'checkout' ? `/student/handover#booking-${nextSession.id}` : '/student/bookings'} className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-sm font-medium text-navy hover:bg-white/90">
                {action === 'return' ? 'Return resource' : action === 'checkout' ? 'Check out' : 'View booking'}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </section>
          ) : null}

          <SectionCard title="Quick actions" bodyClassName="grid gap-2">
            {[
              { href: '/student/explore', label: 'Find a resource' },
              { href: '/student/handover', label: 'Collect & return' },
              { href: '/student/incidents', label: 'Report an incident' },
            ].map((item) => (
              <Link key={item.href} href={item.href} className="border-line hover:bg-surface flex h-11 items-center justify-between rounded-lg border px-4 text-sm font-medium">
                {item.label}
                <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
              </Link>
            ))}
          </SectionCard>
        </div>
      </div>

      <SectionCard title="Recently listed">
        {resourcesResult.error ? (
          <DashboardQueryError title="Available resources could not be loaded" />
        ) : resourcesResult.data && resourcesResult.data.length ? (
          <div className="grid gap-3 md:grid-cols-3">
            {resourcesResult.data.map((resource) => (
              <Link href={`/student/explore/${resource.id}`} key={resource.id} className="rounded-lg border border-line bg-surface p-4">
                <p className="text-ink-muted text-xs uppercase tracking-[0.08em]">{resource.category}</p>
                <h3 className="mt-2 text-base font-semibold">{resource.name}</h3>
                <p className="text-ink-muted mt-1 text-sm">{resource.location}</p>
                <AvailabilityBadge underRepair={resource.under_repair} availability={resource.availability as Availability} className="mt-2" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-ink-muted text-sm">No public resource listings are currently visible to students.</p>
        )}
      </SectionCard>
    </div>
  )
}
