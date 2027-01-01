import { RecentlyViewed } from '@/components/explore/recent'
import { Countdown } from './countdown'
import { TodayAgenda } from './today-agenda'
import { Suspense } from 'react'
import { handoverAction } from '@/app/bookings/schedule'
import { AvailabilityBadge, BookingStatusBadge } from '@/components/status-badge'
import type { Availability } from '@/lib/types'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowRight, CalendarCheck, Clock, MapPin, PackageCheck, Search, ShieldAlert, Wrench } from 'lucide-react'
import { formatDate, indiaTime } from '@/lib/format'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { OperationsSummary } from '@/components/dashboard/operations-summary'
import { DashboardQueryError } from '@/components/dashboard/dashboard-state'
import { getProfileName } from '@/lib/auth/identity'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { logSupabaseError } from '@/lib/supabase/dev-error'

const PREVIEW_SIZE = 5

export function StudentDashboard() {
  return (
    <div className="space-y-4 sm:space-y-6">
      <BookingOverview />
      <Suspense fallback={<SectionCard title="Recently listed"><p role="status" className="text-sm text-ink-muted">Loading listings…</p></SectionCard>}>
        <RecentlyListed />
      </Suspense>
    </div>
  )
}

async function BookingOverview() {
  const { supabase, user } = await requireWorkspaceRole('student')
  const now = new Date()

  // At most five rows of any status can appear in the first five overall.
  // Fetch the exact totals as well so a large queue never truncates the counts.
  function preview(status: 'in_use' | 'approved' | 'pending') {
    const query = supabase
      .from('bookings')
      .select('id, status, starts_at, ends_at, resources(name, location, under_repair)', { count: 'exact' })
      .eq('requester_user_id', user.id)
      .eq('status', status)
      .order('starts_at')
      .order('id')
      .limit(PREVIEW_SIZE)
    return status === 'in_use' ? query : query.gt('ends_at', now.toISOString())
  }

  const [profileResult, active, approved, pending, incidentsResult] = await Promise.all([
    getProfileName(supabase, user.id),
    preview('in_use'),
    preview('approved'),
    preview('pending'),
    supabase
      .from('incidents')
      .select('id', { count: 'exact', head: true })
      .eq('reporter_user_id', user.id)
      .neq('status', 'resolved'),
  ])

  const bookingError = active.error ?? approved.error ?? pending.error
  if (profileResult.error) logSupabaseError('Loading student dashboard profile failed', profileResult.error)
  if (bookingError) logSupabaseError('Loading student dashboard bookings failed', bookingError)
  if (incidentsResult.error) logSupabaseError('Loading student dashboard incidents failed', incidentsResult.error)

  const profileName = profileResult.data?.display_name?.trim() || user.email?.split('@')[0] || 'Student'
  // A booking can change status between reads. Prefer the checked-out state.
  const previews = new Map([...(pending.data ?? []), ...(approved.data ?? []), ...(active.data ?? [])]
    .map(row => [row.id, row]))
  const upcoming = [...previews.values()]
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id))
    .slice(0, PREVIEW_SIZE)
  const nextSession = bookingError ? null : active.data?.[0] ?? approved.data?.[0]
  const paused = nextSession?.status === 'approved' && (nextSession.resources as { under_repair?: boolean } | null)?.under_repair
  const action = nextSession && !paused && handoverAction(nextSession.status, nextSession.starts_at, nextSession.ends_at, now.getTime())
  const pendingCount = pending.count ?? 0
  const activeCount = active.count ?? 0
  const openIncidents = incidentsResult.count ?? 0

  const sessionResource = nextSession?.resources as { name?: string; location?: string } | null
  const statCards = [
    { label: 'Upcoming sessions', value: bookingError ? '—' : (approved.count ?? 0) + pendingCount, detail: bookingError ? 'Booking data is unavailable.' : 'Approved and pending', icon: CalendarCheck, href: '/student/bookings' },
    { label: 'Awaiting approval', value: bookingError ? '—' : pendingCount, detail: bookingError ? 'Booking data is unavailable.' : 'Waiting for review', icon: Clock, href: '/student/bookings' },
    { label: 'Currently in use', value: bookingError ? '—' : activeCount, detail: bookingError ? 'Booking data is unavailable.' : 'Checked out to you', icon: PackageCheck, href: '/student/handover' },
    { label: 'Open incidents', value: incidentsResult.error ? '—' : openIncidents, detail: incidentsResult.error ? 'Incident data is unavailable.' : 'Reported by you', icon: ShieldAlert, href: '/student/incidents' },
  ]

  return (
    <>
      <PageHeader
        title={`Welcome back, ${profileName}`}
        description="Check your next session, review requests or find equipment."
        actions={<>
          <Link href="/access" className={buttonVariants({ variant: 'outline' })}>My applications</Link>
          <Link href="/student/explore" className={buttonVariants({ variant: nextSession ? 'outline' : 'default' })}><Search aria-hidden /> Explore resources</Link>
        </>}
      />

      {profileResult.error ? (
        <DashboardQueryError title="Your profile could not be loaded" />
      ) : null}
      {bookingError ? (
        <DashboardQueryError title="Your bookings could not be loaded" />
      ) : null}
      {incidentsResult.error ? (
        <DashboardQueryError title="Your incident summary could not be loaded" />
      ) : null}

      <Suspense fallback={<div role="status" className="surface-panel min-h-24 p-5 text-sm motion-safe:animate-pulse">Checking reminders…</div>}>
        <TodayAgenda />
      </Suspense>
      {nextSession && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line border-l-4 border-l-action bg-white p-4 sm:gap-4 sm:px-6 sm:py-5">
          <div className="min-w-0 wrap-anywhere">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-link uppercase">
              {paused ? <Wrench size={16} aria-hidden /> : <CalendarCheck size={16} aria-hidden />}
              {nextSession.status === 'in_use' ? 'In use' : 'Next session'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-navy">{sessionResource?.name ?? 'Resource'}</h2>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
              <p className="flex items-center gap-2 tabular-nums">
                <Clock className="size-4 shrink-0" aria-hidden />
                {formatDate(nextSession.starts_at)}, {indiaTime(nextSession.starts_at)}–{indiaTime(nextSession.ends_at)} IST
              </p>
              {!paused && <Countdown time={nextSession.status === 'in_use' ? nextSession.ends_at : nextSession.starts_at} returning={nextSession.status === 'in_use'}/>}
              {sessionResource?.location && <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0" aria-hidden />{sessionResource.location}</p>}
            </div>
            {paused && <p className="mt-2 text-sm font-medium text-status-maintenance">Under maintenance · Choose another resource or request a new time.</p>}
          </div>
          <Link href={action === 'return' || action === 'checkout' ? `/student/handover#booking-${nextSession.id}` : '/student/bookings?booking='+nextSession.id}
            className={buttonVariants({ className: 'group max-sm:w-full' })}>
            {action === 'return' ? 'Return resource' : action === 'checkout' ? 'Check out' : paused ? 'Review options' : 'View booking'}
            <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden />
          </Link>
        </section>
      )}

      {!nextSession && !bookingError && pending.data?.[0] && (
        <Link href="/student/bookings" className="group flex min-h-14 items-center gap-3 rounded-xl border border-line bg-card p-4 text-sm hover:border-action">
          <Clock aria-hidden className="size-5 shrink-0 text-status-pending" />
          <span className="min-w-0 wrap-anywhere">
            <strong className="block">Awaiting review · {pendingCount}</strong>
            Your next request is for {formatDate(pending.data[0].starts_at)} at {indiaTime(pending.data[0].starts_at)} IST. Wait for approval before collecting.
          </span>
          <ArrowRight aria-hidden className="ml-auto size-4 shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
        </Link>
      )}

      <OperationsSummary label="Booking and incident summary" items={statCards} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <SectionCard title="Active and upcoming bookings" actions={<Link href="/student/bookings" className="inline-flex min-h-11 items-center text-teal text-sm font-medium hover:underline">View all</Link>}>
          {bookingError ? (
            <p className="text-ink-muted text-sm">Upcoming bookings are unavailable until the query succeeds.</p>
          ) : upcoming.length ? (
            <ul className="space-y-3">
              {upcoming.map((booking) => {
                const resource = booking.resources as { name?: string; location?: string } | null
                return (
                  <li key={booking.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line-muted pb-3 last:border-b-0 last:pb-0">
                    <div className="min-w-0 wrap-anywhere">
                      <p className="font-semibold">{resource?.name ?? 'Resource'}</p>
                      <p className="text-ink-muted text-sm">{resource?.location ?? 'Location unavailable'}</p>
                    </div>
                    <div className="text-sm tabular-nums sm:text-right">
                      <BookingStatusBadge className="mb-1" status={booking.status === 'in_use' ? 'in-use' : booking.status === 'approved' ? 'approved' : 'pending'} />
                      <p>{formatDate(booking.starts_at)}</p>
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
            { href: '/student/explore?access=mine', label: 'Bookable by me today' },
            { href: '/projects', label: 'Research projects' },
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
      <RecentlyViewed/>
    </>
  )
}

async function RecentlyListed() {
  const { supabase } = await requireWorkspaceRole('student')
  const resourcesResult = await supabase
    .from('resources')
    .select('id, name, category, location, availability, under_repair')
    .eq('listed', true)
    .order('created_at', { ascending: false })
    .limit(3)
  if (resourcesResult.error) logSupabaseError('Loading student dashboard resources failed', resourcesResult.error)

  return (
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
  )
}
