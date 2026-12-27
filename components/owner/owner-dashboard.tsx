import { BookingStatusBadge } from '@/components/status-badge'
import { PENDING_REVIEW } from '@/lib/handover'
import { RouteLink as Link } from '@/components/ui/route-link'
import { AlertTriangle, ArrowRight, CalendarClock, ClipboardList, Layers, ShieldAlert, Wrench } from 'lucide-react'
import { indiaDate } from '@/lib/format'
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
      .select('id, name, listed, availability, under_repair, created_at')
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

  const statCards = [
    {
      label: 'Pending requests',
      value: bookingsUnavailable ? '—' : pendingRequests.length,
      detail: bookingsUnavailable ? 'Live booking data is unavailable.' : pendingRequests.length ? 'Awaiting your decision' : 'No requests waiting on you',
      tone: 'bg-status-pending-bg text-status-pending',
      icon: CalendarClock,
    },
    {
      label: 'Sessions today',
      value: bookingsUnavailable ? '—' : sessionsToday.length,
      detail: bookingsUnavailable ? 'Unable to load sessions today.' : sessionsToday.length ? 'Approved or in use' : 'No sessions scheduled today',
      tone: 'bg-status-approved-bg text-status-approved',
      icon: ClipboardList,
    },
    {
      label: 'Listed resources',
      value: resourcesResult.error ? '—' : resources.filter((resource) => resource.listed).length,
      detail: resourcesResult.error ? 'Unable to load resource inventory.' : 'Visible to students',
      tone: 'bg-navy text-white',
      icon: Layers,
    },
    {
      label: 'Open incidents',
      value: incidentsUnavailable ? '—' : openIncidents.length,
      detail: incidentsUnavailable ? 'Incident feed is unavailable.' : openIncidents.length ? 'Need review' : 'No open incidents',
      tone: 'bg-surface text-navy',
      icon: ShieldAlert,
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${profileName}`}
        description="Review requests and today’s sessions in India Standard Time."
        actions={<Link href="/owner/resources/new" className={buttonVariants()}><ClipboardList aria-hidden /> Add resource</Link>}
      />

      <section className="surface-panel p-4">
        <h2 className="font-semibold">Today · {today} IST</h2>
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Overdue sessions', overdue.length, '/owner/handover'],
            ['Collection windows', sessionsToday.filter(b => b.status === 'approved').length, '/owner/handover'],
            ['Awaiting approval', pendingRequests.length, '/owner/requests'],
            ['Maintenance holds', paused, '/owner/handover'],
          ].map(([label, count, url]) => <Link key={label} href={String(url)} className="flex items-center justify-between gap-2 rounded-lg bg-canvas p-3 hover:underline">
            {label}<strong>{bookingsUnavailable ? '—' : count}</strong>
          </Link>)}
        </div>
        {overdue.slice(0,3).map(row => <Link key={row.id} href={`/owner/handover?bookingId=${row.id}`} className="mt-3 block text-sm text-status-rejected underline">
          {(row.resources as { name?: string } | null)?.name} · session ended {formatDateTime(row.ends_at)}
        </Link>)}
      </section>
      {paused > 0 && (
        <Link href="/owner/handover?review=repairs" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-status-maintenance-bg px-5 py-4 text-sm font-medium text-status-maintenance">
          <span className="flex items-center gap-2"><Wrench size={16} aria-hidden />{paused} {paused === 1 ? 'resource' : 'resources'} under maintenance</span>
          <span className="inline-flex items-center gap-2">Review repairs <ArrowRight size={16} aria-hidden /></span>
        </Link>
      )}
      {inspections?.count ? (
        <Link href="/owner/handover?review=pending" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal/20 bg-teal-soft px-5 py-4 text-sm font-medium text-navy">
          <span>{inspections.count} {inspections.count === 1 ? 'handover needs' : 'handovers need'} your review</span>
          <span className="inline-flex items-center gap-2">Review handovers <ArrowRight size={16} aria-hidden /></span>
        </Link>
      ) : null}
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon
          return (
            <article key={card.label} className="surface-panel flex h-full flex-col justify-between p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-ink-muted text-[11px] font-semibold uppercase tracking-[0.08em]">{card.label}</p>
                  <p className="mt-3 text-3xl font-semibold tracking-tight text-navy">{card.value}</p>
                </div>
                <span className={`flex size-10 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              </div>
              <p className="text-ink-muted mt-3 text-xs">{card.detail}</p>
            </article>
          )
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <SectionCard
          title="Requests awaiting approval"
          actions={
            <Link href="/owner/requests" className="text-[13px] font-medium text-teal hover:underline">
              Review all
            </Link>
          }
        >
          {bookingsUnavailable ? (
            <p className="text-ink-muted text-sm">Booking requests are unavailable until the query succeeds.</p>
          ) : pendingRequests.length ? (
            <ul className="space-y-3">
              {pendingRequests.slice(0, 4).map((booking) => (
                <li key={booking.id} className="border-line-muted flex items-start justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-medium text-navy">{((booking.resources as { name?: string } | null)?.name) ?? 'Resource'}</p>
                    <p className="text-ink-muted mt-1 text-sm">{booking.purpose}</p>
                  </div>
                  <div className="shrink-0 text-right text-sm">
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
            <Link href="/owner/incidents" className="text-[13px] font-medium text-teal hover:underline">
              Manage
            </Link>
          }
        >
          {incidentsUnavailable ? (
            <p className="text-ink-muted text-sm">Incident activity is unavailable until the query succeeds.</p>
          ) : openIncidents.length ? (
            <ul className="space-y-3">
              {openIncidents.slice(0, 3).map((incident) => (
                <li key={incident.id} className="border-line-muted border-b pb-3 last:border-b-0 last:pb-0">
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
          <Link href="/owner/incidents" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-teal hover:underline">
            Open incident management <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </SectionCard>
      </div>

      <SectionCard title="Resource overview" description="Published and draft resources currently under your ownership">
        {resourcesResult.error ? (
          <p className="text-ink-muted text-sm">Resource inventory is unavailable until the query succeeds.</p>
        ) : resources.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {resources.map((resource) => (
              <div key={resource.id} className="rounded-xl border border-line bg-surface/70 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{resource.under_repair ? 'Under maintenance' : resource.availability}</p>
                  <span className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-navy">
                    {resource.listed ? 'Listed' : 'Draft'}
                  </span>
                </div>
                <h3 className="mt-3 text-base font-semibold text-navy">{resource.name}</h3>
                <p className="text-ink-muted mt-1 text-sm">{resource.under_repair ? 'Bookings paused for repair' : resource.listed ? 'Visible to students' : 'Saved for later publication'}</p>
              </div>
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
