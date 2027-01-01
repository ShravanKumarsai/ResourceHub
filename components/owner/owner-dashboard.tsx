import { Suspense } from 'react'
import { LabAlerts } from '@/app/equipment/alerts'
import { OperationsSummary } from '@/components/dashboard/operations-summary'
import { BookingStatusBadge } from '@/components/status-badge'
import { PENDING_REVIEW } from '@/lib/handover'
import { RouteLink as Link } from '@/components/ui/route-link'
import { AlertTriangle, ArrowRight, CalendarClock, ClipboardList, Layers, PackageCheck, Settings2, ShieldAlert, Wrench } from 'lucide-react'
import { formatDate, indiaDate, INDIA_ZONE } from '@/lib/format'
import { dayAfter } from '@/lib/resources/schedule'
import { getProfileName } from '@/lib/auth/identity'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { DashboardQueryError } from '@/components/dashboard/dashboard-state'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { logSupabaseError } from '@/lib/supabase/dev-error'

const sessionTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: INDIA_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return sessionTime.format(date) + ' IST'
}

export async function OwnerDashboard() {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')

  const now = new Date()
  const today = indiaDate(now)
  const start = new Date(`${today}T00:00:00+05:30`).toISOString()
  const end = new Date(`${dayAfter(today, 1)}T00:00:00+05:30`).toISOString()

  // Scope each query through the resource owner under RLS. No request waits
  // for the inventory or needs to send a growing list of UUIDs in its URL.
  const [profileResult, resourcesResult, requestsResult, sessionsResult, incidentsResult, inspections] = await Promise.all([
    getProfileName(supabase, user.id),
    supabase
      .from('resources')
      .select('id, name, listed, availability, under_repair, archived_at')
      .eq('owner_user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('bookings')
      .select('id, starts_at, purpose, resources!inner(name)', { count: 'exact' })
      .eq('resources.owner_user_id', user.id)
      .eq('status', 'pending')
      .gt('ends_at', now.toISOString())
      .order('starts_at')
      .limit(4),
    // Keep checked-out loans even if they began on a previous day. Future
    // approved bookings outside the current IST day are never shown here.
    supabase
      .from('bookings')
      .select('id, status, starts_at, ends_at, resources!inner(name)')
      .eq('resources.owner_user_id', user.id)
      .or(`status.eq.in_use,and(status.eq.approved,starts_at.gte.${start},starts_at.lt.${end},ends_at.gt.${now.toISOString()})`)
      .order('starts_at'),
    supabase
      .from('incidents')
      .select('id, status, severity, title, resources!inner(name)', { count: 'exact' })
      .eq('resources.owner_user_id', user.id)
      .neq('status', 'resolved')
      .order('created_at', { ascending: false })
      .limit(3),
    supabase
      .from('handover_records')
      .select('id, resources!inner(id)', { head: true, count: 'exact' })
      .eq('resources.owner_user_id', user.id)
      .neq('student_user_id', user.id)
      .or(PENDING_REVIEW),
  ])

  if (profileResult.error) logSupabaseError('Loading owner dashboard profile failed', profileResult.error)
  if (resourcesResult.error) logSupabaseError('Loading owner dashboard resources failed', resourcesResult.error)
  if (requestsResult.error) logSupabaseError('Loading owner dashboard requests failed', requestsResult.error)
  if (sessionsResult.error) logSupabaseError('Loading owner dashboard sessions failed', sessionsResult.error)
  if (incidentsResult.error) logSupabaseError('Loading owner dashboard incidents failed', incidentsResult.error)

  const profileName =
    profileResult.data?.display_name?.trim() ||
    user.user_metadata?.full_name?.trim() ||
    user.user_metadata?.display_name?.trim() ||
    user.user_metadata?.name?.trim() ||
    'Resource owner'
  const resources = resourcesResult.data ?? []
  const inventory = resources.filter(r=>!r.archived_at)
  const paused = inventory.filter(resource => resource.under_repair).length
  const ready = inventory.filter(r=>r.listed && !r.under_repair && r.availability==='available').length
  const pendingRequests = requestsResult.data ?? []
  const sessions = sessionsResult.data ?? []
  const openIncidents = incidentsResult.data ?? []
  const sessionsToday = sessions.filter(session =>
    session.status === 'approved' || indiaDate(session.starts_at) === today
  )
  const overdue = sessions.filter(b => b.status === 'in_use' && Date.parse(b.ends_at) <= now.getTime())

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title={`Welcome back, ${profileName}`}
        description="Review requests and today’s sessions in India Standard Time."
        actions={<>
          <Link href="/owner/access" className={buttonVariants({ variant: 'outline' })}><Settings2 aria-hidden />Access & pricing</Link>
          <Link href="/owner/resources/new" className={buttonVariants({ variant: inspections.count || paused ? 'outline' : 'default' })}><ClipboardList aria-hidden /> Add resource</Link>
        </>}
      />

      <section className="surface-panel p-4 sm:p-5">
        <h2 className="font-semibold">Today · {formatDate(today, { weekday: true })} IST</h2>
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Pickups', icon: ClipboardList, count: sessionsResult.error ? null : sessionsToday.filter(b => b.status === 'approved').length, url: '/owner/handover' },
            { label: 'Returns due', icon: PackageCheck, count: sessionsResult.error ? null : sessions.filter(b => b.status === 'in_use' && Date.parse(b.ends_at) > now.getTime() && indiaDate(b.ends_at) === today).length, url: '/owner/handover' },
            { label: 'Overdue', icon: AlertTriangle, count: sessionsResult.error ? null : overdue.length, url: '/owner/handover' },
            { label: 'Maintenance', icon: Wrench, count: resourcesResult.error ? null : paused, url: '/owner/handover?review=repairs' },
          ].map(({ label, count, url, icon: Icon }) => (
            <Link key={label} href={url} className="group flex min-h-12 items-center justify-between gap-2 rounded-lg bg-canvas p-3 motion-safe:transition-colors hover:bg-teal-soft">
              <Icon aria-hidden className="size-4 shrink-0 text-ink-muted" />{label}
              <strong className="ml-auto tabular-nums">{count ?? '—'}</strong>
              <ArrowRight size={15} aria-hidden className="shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
        {!resourcesResult.error && inventory.length>0 && <div className="mt-4 space-y-2 text-sm">
          <div className="flex flex-wrap justify-between gap-1"><span>{ready} of {inventory.length} listed as available</span>
            {!sessionsResult.error && <span>{sessionsToday.length} sessions today · {sessions.filter(s=>s.status==='in_use').length} checked out</span>}</div>
          <progress value={ready} max={inventory.length} aria-label="Available inventory" className="h-2 w-full accent-navy"/>
        </div>}
        <div className="mt-2 flex flex-wrap gap-x-5 text-sm font-medium text-link">
          <Link href="/training" className="inline-flex min-h-11 items-center hover:underline">Practical reviews</Link>
          <Link href="/owner/requests" className="inline-flex min-h-11 items-center hover:underline">Booking queue {requestsResult.count ?? ''}</Link>
          <Link href="/equipment#map"  className="inline-flex min-h-11 items-center hover:underline">Floor plans and service</Link>
          <Link href="/owner/lab" className="inline-flex min-h-11 items-center hover:underline">Calibration and labels</Link>
        </div>
        <Suspense fallback={<p className="text-sm text-ink-muted">Checking workshop alerts…</p>}><LabAlerts/></Suspense>
        {overdue.slice(0,3).map(row => <Link key={row.id} href={`/owner/handover?bookingId=${row.id}`} className="mt-2 flex min-h-11 items-center text-sm text-status-rejected underline wrap-anywhere">
          {(row.resources as { name?: string } | null)?.name} · session ended {formatDateTime(row.ends_at)}
        </Link>)}
      </section>
      {paused > 0 && (
        <Link href="/owner/handover?review=repairs" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-status-maintenance-bg px-5 py-4 text-sm font-medium text-status-maintenance">
          <span className="flex items-center gap-2"><Wrench size={16} aria-hidden />{paused} {paused === 1 ? 'resource' : 'resources'} under maintenance</span>
          <span className="inline-flex items-center gap-2">Review repairs <ArrowRight size={16} aria-hidden /></span>
        </Link>
      )}
      {inspections.error && <DashboardQueryError title="Handover reviews could not be loaded" />}
      {inspections.count ? (
        <Link href="/owner/handover?review=pending" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal/20 bg-teal-soft px-5 py-4 text-sm font-medium text-navy">
          <span>{inspections.count} {inspections.count === 1 ? 'handover needs' : 'handovers need'} your review</span>
          <span className="inline-flex items-center gap-2">Review handovers <ArrowRight size={16} aria-hidden /></span>
        </Link>
      ) : null}

      <OperationsSummary label="Resource manager overview" items={[
        {
          label: 'Pending requests', value: requestsResult.count,
          detail: requestsResult.error ? 'Requests unavailable' : 'Review requests',
          icon: CalendarClock, href: '/owner/requests',
        },
        {
          label: 'Sessions today', value: sessionsResult.error ? null : sessionsToday.length,
          detail: sessionsResult.error ? 'Bookings unavailable' : 'Approved or in use',
          icon: ClipboardList, href: '/owner/handover',
        },
        {
          label: 'Listed resources', value: resourcesResult.error ? null : resources.filter(r => r.listed).length,
          detail: resourcesResult.error ? 'Inventory unavailable' : 'Visible to students',
          icon: Layers, href: '/owner/resources',
        },
        {
          label: 'Open incidents', value: incidentsResult.count,
          detail: incidentsResult.error ? 'Incidents unavailable' : 'View incident log',
          icon: ShieldAlert, href: '/owner/incidents',
        },
      ]} />

      {profileResult.error ? <DashboardQueryError title="Your profile could not be loaded" /> : null}
      {resourcesResult.error ? <DashboardQueryError title="Your resource inventory could not be loaded" /> : null}
      {(requestsResult.error || sessionsResult.error) && <DashboardQueryError title="Booking activity could not be loaded" />}
      {incidentsResult.error && <DashboardQueryError title="Incident activity could not be loaded" />}

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <SectionCard
          title="Requests awaiting approval"
          actions={
            <Link href="/owner/requests" className="inline-flex min-h-11 items-center text-sm font-medium text-teal hover:underline">
              Review all
            </Link>
          }
        >
          {requestsResult.error ? (
            <p className="text-ink-muted text-sm">Booking requests are unavailable until the query succeeds.</p>
          ) : pendingRequests.length ? (
            <ul className="space-y-3">
              {pendingRequests.map((booking) => (
                <li key={booking.id} className="border-line-muted flex flex-col items-start justify-between gap-2 wrap-anywhere sm:flex-row sm:gap-4 border-b pb-3 last:border-b-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-medium text-navy">{((booking.resources as { name?: string } | null)?.name) ?? 'Resource'}</p>
                    <p className="text-ink-muted mt-1 text-sm">{booking.purpose}</p>
                  </div>
                  <div className="shrink-0 text-sm sm:text-right">
                    <p className="font-medium text-navy">{formatDateTime(booking.starts_at)}</p>
                    <BookingStatusBadge status="pending" className="mt-1" />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={CalendarClock}
              title="No pending requests"
              description="All booking requests have been reviewed. New approvals will appear here automatically."
              action={<Link href="/owner/requests" className={buttonVariants()}>View requests</Link>}
            />
          )}
        </SectionCard>

        <SectionCard
          title="Incidents needing attention"
          actions={
            <Link href="/owner/incidents" className="inline-flex min-h-11 items-center text-sm font-medium text-teal hover:underline">
              Manage
            </Link>
          }
        >
          {incidentsResult.error ? (
            <p className="text-ink-muted text-sm">Incident activity is unavailable until the query succeeds.</p>
          ) : openIncidents.length ? (
            <ul className="space-y-3">
              {openIncidents.map((incident) => (
                <li key={incident.id} className="wrap-anywhere border-line-muted border-b pb-3 last:border-b-0 last:pb-0">
                  <p className="text-sm font-semibold text-navy">{incident.title}</p>
                  <p className="text-ink-muted mt-1 text-xs">{((incident.resources as { name?: string } | null)?.name) ?? 'Resource'}</p>
                  <div className="mt-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
                    <span>{incident.severity}</span>
                    <span>•</span>
                    <span>{incident.status}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={AlertTriangle}
              title="No open incidents"
              description="Everything is currently clear across your managed resources."
              action={<Link href="/owner/incidents" className={buttonVariants({ variant: 'outline' })}>Open incident log</Link>}
            />
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Resource overview"
        description="Review details and booking rules for your latest resources."
        actions={resources.length > 6 && (
          <Link href="/owner/resources" className={buttonVariants({ variant: 'outline' })}>View all resources</Link>
        )}
      >
        {resourcesResult.error ? (
          <p className="text-ink-muted text-sm">Resource inventory is unavailable until the query succeeds.</p>
        ) : resources.length ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {resources.slice(0, 6).map((resource) => (
              <Link href={resource.archived_at ? '/owner/resources' : `/owner/resources/${resource.id}`} key={resource.id} className="group rounded-xl border border-line bg-canvas p-4 wrap-anywhere transition-colors hover:border-link">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{resource.under_repair ? 'Under maintenance' : resource.availability}</p>
                  <span className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-navy">
                    {resource.archived_at ? 'Archived' : resource.listed ? 'Listed' : 'Draft'}
                  </span>
                </div>
                <h3 className="mt-3 flex items-center justify-between gap-2 font-semibold group-hover:text-link">
                  {resource.name}<ArrowRight size={16} className="shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden />
                </h3>
                <p className="text-ink-muted mt-1 text-sm">{resource.archived_at ? 'Restore from My resources' : resource.under_repair ? 'Bookings paused for repair' : resource.listed ? 'Visible to students' : 'Saved for later publication'}</p>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Layers}
            title="No resources yet"
            description="Add your first resource to make it discoverable and bookable."
            action={<Link href="/owner/resources/new" className={buttonVariants()}>Add resource</Link>}
          />
        )}
      </SectionCard>
    </div>
  )
}
