import { OperationsSummary } from '@/components/dashboard/operations-summary'
import { BookingStatusBadge } from '@/components/status-badge'
import { PENDING_REVIEW } from '@/lib/handover'
import { RouteLink as Link } from '@/components/ui/route-link'
import { AlertTriangle, ArrowRight, CalendarClock, ClipboardList, Layers, ShieldAlert, Wrench } from 'lucide-react'
import { formatDate, indiaDate } from '@/lib/format'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { DashboardQueryError } from '@/components/dashboard/dashboard-state'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { logSupabaseError } from '@/lib/supabase/dev-error'

function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date) + ' IST'
}

export async function OwnerDashboard() {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')

  const [profileResult, resourcesResult] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    supabase
      .from('resources')
      .select('id, name, listed, availability, under_repair, archived_at, created_at')
      .eq('owner_user_id', user.id)
      .order('created_at', { ascending: false }),
  ])

  const resourceIds = (resourcesResult.data ?? []).map((resource) => resource.id)
  const [bookingsResult, incidentsResult, inspections] = resourcesResult.error
    ? [null, null, null]
    : resourceIds.length
      ? await Promise.all([
          supabase
            .from('bookings')
            .select('id, status, starts_at, ends_at, purpose, resources(name)')
            .in('status', ['approved', 'pending', 'in_use'])
            .or(`status.eq.in_use,ends_at.gt.${new Date().toISOString()}`)
            .in('resource_id', resourceIds)
            .order('starts_at', { ascending: true }),
          supabase
            .from('incidents')
            .select('id, status, severity, title, resources(name)')
            .neq('status', 'resolved')
            .in('resource_id', resourceIds)
            .order('created_at', { ascending: false }),
          supabase.from('handover_records').select('id', { head: true, count: 'exact' })
            .in('resource_id', resourceIds).neq('student_user_id', user.id).or(PENDING_REVIEW),
        ])
      : [{ data: [], error: null }, { data: [], error: null }, null]

  if (profileResult.error) logSupabaseError('Loading owner dashboard profile failed', profileResult.error)
  if (resourcesResult.error) logSupabaseError('Loading owner dashboard resources failed', resourcesResult.error)
  if (bookingsResult?.error) logSupabaseError('Loading owner dashboard bookings failed', bookingsResult.error)
  if (incidentsResult?.error) logSupabaseError('Loading owner dashboard incidents failed', incidentsResult.error)

  const profileName =
    profileResult.data?.display_name?.trim() ||
    user.user_metadata?.full_name?.trim() ||
    user.user_metadata?.display_name?.trim() ||
    user.user_metadata?.name?.trim() ||
    'Resource owner'
  const resources = resourcesResult.data ?? []
  const paused = resources.filter(resource => resource.under_repair).length
  const bookings = bookingsResult?.data ?? []
  const incidents = incidentsResult?.data ?? []
  const bookingsUnavailable = !bookingsResult || Boolean(bookingsResult.error)
  const incidentsUnavailable = !incidentsResult || Boolean(incidentsResult.error)
  const pendingRequests = bookings.filter((booking) => booking.status === 'pending')
  const today = indiaDate()
  const sessionsToday = bookings.filter(booking =>
    ['approved', 'in_use'].includes(booking.status) && indiaDate(booking.starts_at) === today
  )
  const overdue = bookings.filter(b => b.status === 'in_use' && Date.parse(b.ends_at) <= Date.now())
  const openIncidents = incidents.filter((incident) => incident.status !== 'resolved')

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title={`Welcome back, ${profileName}`}
        description="Review requests and today’s sessions in India Standard Time."
        actions={<Link href="/owner/resources/new" className={buttonVariants()}><ClipboardList aria-hidden /> Add resource</Link>}
      />

      <OperationsSummary label="Resource manager overview" items={[
        {
          label: 'Pending requests', value: bookingsUnavailable ? null : pendingRequests.length,
          detail: bookingsUnavailable ? 'Requests unavailable' : 'Review requests',
          icon: CalendarClock, href: '/owner/requests',
        },
        {
          label: 'Sessions today', value: bookingsUnavailable ? null : sessionsToday.length,
          detail: bookingsUnavailable ? 'Bookings unavailable' : 'Approved or in use',
          icon: ClipboardList, href: '/owner/handover',
        },
        {
          label: 'Listed resources', value: resourcesResult.error ? null : resources.filter(r => r.listed).length,
          detail: resourcesResult.error ? 'Inventory unavailable' : 'Visible to students',
          icon: Layers, href: '/owner/resources',
        },
        {
          label: 'Open incidents', value: incidentsUnavailable ? null : openIncidents.length,
          detail: incidentsUnavailable ? 'Incidents unavailable' : 'View incident log',
          icon: ShieldAlert, href: '/owner/incidents',
        },
      ]} />

      {paused > 0 && (
        <Link href="/owner/handover?review=repairs" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-status-maintenance-bg px-5 py-4 text-sm font-medium text-status-maintenance">
          <span className="flex items-center gap-2"><Wrench size={16} aria-hidden />{paused} {paused === 1 ? 'resource' : 'resources'} under maintenance</span>
          <span className="inline-flex items-center gap-2">Review repairs <ArrowRight size={16} aria-hidden /></span>
        </Link>
      )}
      {inspections?.error && <DashboardQueryError title="Handover reviews could not be loaded" />}
      {inspections?.count ? (
        <Link href="/owner/handover?review=pending" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal/20 bg-teal-soft px-5 py-4 text-sm font-medium text-navy">
          <span>{inspections.count} {inspections.count === 1 ? 'handover needs' : 'handovers need'} your review</span>
          <span className="inline-flex items-center gap-2">Review handovers <ArrowRight size={16} aria-hidden /></span>
        </Link>
      ) : null}

      <section className="surface-panel p-4 sm:p-5">
        <h2 className="font-semibold">Today · {formatDate(today, { weekday: true })} IST</h2>
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
          {[
            { label: 'Overdue sessions', count: bookingsUnavailable ? null : overdue.length, url: '/owner/handover' },
            { label: 'Collection windows', count: bookingsUnavailable ? null : sessionsToday.filter(b => b.status === 'approved').length, url: '/owner/handover' },
            { label: 'Maintenance holds', count: resourcesResult.error ? null : paused, url: '/owner/handover?review=repairs' },
          ].map(({ label, count, url }) => (
            <Link key={label} href={url} className="group flex min-h-12 items-center justify-between gap-2 rounded-lg bg-canvas p-3 transition-colors hover:bg-teal-soft">
              {label}
              <strong className="ml-auto tabular-nums">{count ?? '—'}</strong>
              <ArrowRight size={15} aria-hidden className="shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
        {overdue.slice(0,3).map(row => <Link key={row.id} href={`/owner/handover?bookingId=${row.id}`} className="mt-2 flex min-h-11 items-center text-sm text-status-rejected underline wrap-anywhere">
          {(row.resources as { name?: string } | null)?.name} · session ended {formatDateTime(row.ends_at)}
        </Link>)}
      </section>
      {profileResult.error ? <DashboardQueryError title="Your profile could not be loaded" /> : null}
      {resourcesResult.error ? <DashboardQueryError title="Your resource inventory could not be loaded" /> : null}
      {bookingsUnavailable ? (
        <DashboardQueryError
          title="Booking activity could not be loaded"
          description={resourcesResult.error ? 'Your resources must load before their bookings can be queried.' : undefined}
        />
      ) : null}
      {incidentsUnavailable ? (
        <DashboardQueryError
          title="Incident activity could not be loaded"
          description={resourcesResult.error ? 'Your resources must load before their incidents can be queried.' : undefined}
        />
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <SectionCard
          title="Requests awaiting approval"
          actions={
            <Link href="/owner/requests" className="inline-flex min-h-11 items-center text-sm font-medium text-teal hover:underline">
              Review all
            </Link>
          }
        >
          {bookingsUnavailable ? (
            <p className="text-ink-muted text-sm">Booking requests are unavailable until the query succeeds.</p>
          ) : pendingRequests.length ? (
            <ul className="space-y-3">
              {pendingRequests.slice(0, 4).map((booking) => (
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
          {incidentsUnavailable ? (
            <p className="text-ink-muted text-sm">Incident activity is unavailable until the query succeeds.</p>
          ) : openIncidents.length ? (
            <ul className="space-y-3">
              {openIncidents.slice(0, 3).map((incident) => (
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
