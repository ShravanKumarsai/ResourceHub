import { handoverAction } from '@/app/bookings/schedule'
import { AvailabilityBadge, BookingStatusBadge } from '@/components/status-badge'
import type { Availability } from '@/lib/types'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowRight, CalendarCheck, Clock, MapPin, PackageCheck, Search, ShieldAlert, Wrench } from 'lucide-react'
import { indiaTime } from '@/lib/format'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { OperationsSummary } from '@/components/dashboard/operations-summary'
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
  const pendingCount = upcoming.filter((booking) => booking.status === 'pending').length
  const activeCount = bookings.filter((booking) => booking.status === 'in_use').length
  const openIncidents = incidentsResult.count ?? 0

  const sessionResource = nextSession?.resources as { name?: string; location?: string } | null
  const statCards = [
    { label: 'Upcoming sessions', value: bookingsResult.error ? '—' : upcoming.length - activeCount, detail: bookingsResult.error ? 'Booking data is unavailable.' : 'Approved and pending', icon: CalendarCheck, href: '/student/bookings' },
    { label: 'Awaiting approval', value: bookingsResult.error ? '—' : pendingCount, detail: bookingsResult.error ? 'Booking data is unavailable.' : 'Waiting for review', icon: Clock, href: '/student/bookings' },
    { label: 'Currently in use', value: bookingsResult.error ? '—' : activeCount, detail: bookingsResult.error ? 'Booking data is unavailable.' : 'Checked out to you', icon: PackageCheck, href: '/student/handover' },
    { label: 'Open incidents', value: incidentsResult.error ? '—' : openIncidents, detail: incidentsResult.error ? 'Incident data is unavailable.' : 'Reported by you', icon: ShieldAlert, href: '/student/incidents' },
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

      {nextSession && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line border-l-4 border-l-action bg-white p-5 sm:px-6">
          <div className="min-w-0 wrap-anywhere">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-link uppercase">
              {paused ? <Wrench size={16} aria-hidden /> : <CalendarCheck size={16} aria-hidden />}
              {nextSession.status === 'in_use' ? 'In use' : 'Next session'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-navy">{sessionResource?.name ?? 'Resource'}</h2>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
              <p className="flex items-center gap-2 tabular-nums">
                <Clock className="size-4 shrink-0" aria-hidden />
                {formatDateOnly(nextSession.starts_at)}, {indiaTime(nextSession.starts_at)}–{indiaTime(nextSession.ends_at)} IST
              </p>
              {sessionResource?.location && <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0" aria-hidden />{sessionResource.location}</p>}
            </div>
            {paused && <p className="mt-2 text-sm font-medium text-status-maintenance">Under maintenance · Checkout paused</p>}
          </div>
          <Link href={action === 'return' || action === 'checkout' ? `/student/handover#booking-${nextSession.id}` : '/student/bookings'}
            className={buttonVariants({ className: 'group' })}>
            {action === 'return' ? 'Return resource' : action === 'checkout' ? 'Check out' : paused ? 'Review options' : 'View booking'}
            <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden />
          </Link>
        </section>
      )}

      <OperationsSummary label="Booking and incident summary" items={statCards} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <SectionCard title="Active and upcoming bookings" actions={<Link href="/student/bookings" className="text-teal text-[13px] font-medium hover:underline">View all</Link>}>
          {bookingsResult.error ? (
            <p className="text-ink-muted text-sm">Upcoming bookings are unavailable until the query succeeds.</p>
          ) : upcoming.length ? (
            <ul className="space-y-3">
              {upcoming.slice(0, 5).map((booking) => {
                const resource = booking.resources as { name?: string; location?: string } | null
                return (
                  <li key={booking.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line-muted pb-3 last:border-b-0 last:pb-0">
                    <div className="min-w-0 wrap-anywhere">
                      <p className="font-semibold">{resource?.name ?? 'Resource'}</p>
                      <p className="text-ink-muted text-sm">{resource?.location ?? 'Location unavailable'}</p>
                    </div>
                    <div className="text-sm tabular-nums sm:text-right">
                      <BookingStatusBadge className="mb-1" status={booking.status === 'in_use' ? 'in-use' : booking.status === 'approved' ? 'approved' : 'pending'} />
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

        <SectionCard title="Quick actions" bodyClassName="grid gap-2">
          {[
            { href: '/student/explore', label: 'Find a resource' },
            { href: '/student/handover', label: 'Collect & return' },
            { href: '/student/incidents', label: 'Report an incident' },
          ].map((item) => (
            <Link key={item.href} href={item.href} className="group flex min-h-11 items-center justify-between gap-2 rounded-lg border border-line px-4 text-sm font-medium transition-colors hover:border-action hover:bg-teal-soft">
              {item.label}
              <ArrowRight className="size-4 shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          ))}
        </SectionCard>
      </div>

      <SectionCard title="Recently listed">
        {resourcesResult.error ? (
          <DashboardQueryError title="Available resources could not be loaded" />
        ) : resourcesResult.data && resourcesResult.data.length ? (
          <div className="grid gap-3 md:grid-cols-3">
            {resourcesResult.data.map((resource) => (
              <Link href={`/student/explore/${resource.id}`} key={resource.id} className="group min-w-0 rounded-xl border border-line bg-canvas p-4 wrap-anywhere transition-colors hover:border-action hover:bg-white">
                <p className="text-ink-muted text-xs uppercase tracking-[0.08em]">{resource.category}</p>
                <h3 className="mt-2 text-base font-semibold transition-colors group-hover:text-link">{resource.name}</h3>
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
