'use client'

import { GroupReview } from './group-review'
import { OperationsSummary } from '@/components/dashboard/operations-summary'
import { useBookingWorkspace } from '@/components/app/booking-workspace'
import type { QueueBooking, QueuePage } from '@/app/bookings/workspace'
import { useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  Clock3,
  ClipboardList,
  ListFilter,
  Search,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'

import { reviewBookingRequest } from '@/app/bookings/actions'
import { BookingList } from '@/components/app/booking-list'
import { BookingStatusBadge } from '@/components/status-badge'
import { GroupRoster } from '@/components/resource/booking-group'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { kindLabels } from '@/lib/resources/campus'
import { formatDate, formatDateTime, formatPrice, indiaTime } from '@/lib/format'
import type { BookingStatus } from '@/lib/types'

const DATE_FILTERS = [
  { value: 'all', label: 'All dates' },
  { value: 'future', label: 'Future only' },
  { value: 'past', label: 'Past only' },
  { value: 'this-month', label: 'This month' },
] as const

const STATUS_FILTERS: Array<{ value: 'all' | BookingStatus; label: string }> = [
  { value: 'all', label: 'All requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'in-use', label: 'In use' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Declined' },
  { value: 'cancelled', label: 'Cancelled' },
]

function RequestCard({
  booking,
  resourceName,
  now,
  onReview,
  reviewing,
}: {
  booking: QueueBooking
  resourceName: string
  now: number
  onReview: (decision: 'approved' | 'rejected', note: string) => Promise<void>
  reviewing: boolean
}) {
  const [note, setNote] = useState('')
  const [open, setOpen] = useState(false)

  const started = Date.parse(booking.startsAt) <= now
  const conflicts = booking.overlaps?.filter(other => other.status !== 'pending') ?? []
  const competing = booking.overlaps?.filter(other => other.status === 'pending') ?? []
  const override = competing.some(other => other.earlier)
  const missing = note.trim().length < 5
  const blocked = reviewing || !!booking.accessReview || booking.underRepair || started || conflicts.length > 0 || !booking.cleared || (override && missing)
  const hint = override ? 'Required for decline or out-of-order approval · 5 characters minimum' : 'Required for decline · 5 characters minimum'

  return (
    <>
      <article id={'booking-' + booking.id}
        className={`surface-panel wrap-anywhere overflow-hidden ${booking.status === 'pending' ? 'border-l-4 border-l-action' : ''}`}
      >
        <div className="border-b border-line-muted p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="eyebrow">Booking request</span>
                <BookingStatusBadge status={booking.status} />
              </div>
              <h3 className="text-xl font-semibold text-ink">{resourceName}</h3>
              <p className="mt-1.5 text-sm text-ink-muted">Requested by {booking.requesterName}</p>
            </div>
            <div className="text-left text-xs text-ink-muted sm:text-right">
              <p>Submitted</p>
              <p className="mt-1 font-medium text-ink">{formatDateTime(booking.createdAt)}</p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 p-5 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="rounded-lg bg-canvas p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{booking.accessKind ? kindLabels[booking.accessKind] : 'Requester'}</p>
              <div className="mt-2 flex items-center gap-2">
                <UserRound className="size-4 text-teal" aria-hidden="true" />
                <span className="font-medium text-ink">{booking.requesterName}</span>
              </div>
              {booking.requesterEmail ? (
                <a
                  href={`mailto:${booking.requesterEmail}`}
                  className="mt-2 block break-all text-xs text-ink-muted underline-offset-2 hover:underline"
                >
                  {booking.requesterEmail}
                </a>
              ) : null}
              <p className="mt-2 text-xs text-ink-muted">{booking.requesterAffiliation}</p>
              {booking.resourceRate != null && <p className="mt-2 text-sm">{formatPrice(booking.resourceRate)}</p>}
            </div>
            <div className="rounded-lg bg-canvas p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Date & time</p>
              <div className="mt-2 flex items-center gap-2">
                <CalendarDays className="size-4 text-teal" aria-hidden="true" />
                <span className="text-sm font-medium text-ink">
                  {formatDate(booking.date, { weekday: true })}
                </span>
              </div>
              <p className="mt-2 text-sm text-ink-muted">
                {booking.start}–{booking.end} IST
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-lg bg-canvas p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Resource</p>
              <p className="mt-2 text-sm font-medium text-ink">{resourceName}</p>
              <p className="mt-2 text-xs text-ink-muted">Booking reference {booking.id}</p>
            </div>
            <div className="rounded-lg bg-canvas p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Purpose</p>
              <p className="mt-2 text-sm leading-6 text-ink">{booking.purpose}</p>
              <GroupRoster key={booking.id + booking.startsAt} booking={booking} manager />
            </div>
          </div>
        </div>

        <div className="mx-5 mb-4 space-y-2 rounded-xl bg-canvas p-3 text-sm">
          <p>{booking.cleared ? 'Training requirements met through session end' : 'Training clearance needed'} · {Math.max(0,Math.floor((now-Date.parse(booking.createdAt))/60000))} min waiting</p>
          {booking.accessReview && <p className="text-status-pending">Access changed. Ask the applicant to renew access before you approve.</p>}
          <p>Review before {formatDateTime(booking.startsAt)}.</p>
          {competing.length > 0 && <>
            <p className="font-medium">Overlapping requests · oldest first</p>
            {competing.map(c => <p key={c.id}>
              {c.earlier ? 'Earlier' : 'Later'} · {indiaTime(c.start)}–{indiaTime(c.end)} · {c.id.slice(0,8)} · Submitted {formatDateTime(c.createdAt)}
            </p>)}
            {override && <p>Explain why this request takes priority. Keep other students’ details private.</p>}
          </>}
        </div>
        {booking.replaces && <p className="bg-teal-soft px-5 py-3 text-sm">Booking change. Approving releases the original booking. Declining leaves it unchanged.</p>}
        {booking.underRepair && <p className="bg-status-maintenance-bg px-5 py-3 text-sm text-status-maintenance">Under maintenance. Approval is paused until the manager completes repairs.</p>}
        {started ? (
          <p className="mx-5 mb-4 text-status-pending text-sm">The start time has passed. You can still decline this request.</p>
        ) : conflicts.length ? (
          <div
            role="alert"
            className="mx-5 mb-4 flex items-start gap-3 rounded-2xl border border-status-pending/30 bg-status-pending-bg p-3 text-sm text-status-pending"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              Overlaps with {conflicts.map((c) => `a confirmed session (${indiaTime(c.start)}–${indiaTime(c.end)})`).join(', ')}. Approving this request would double-book the resource.
            </p>
          </div>
        ) : null}

        <div className="border-t border-line-muted p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end">
            <div className="flex-1">
              <label htmlFor={`note-${booking.id}`} className="mb-1.5 block text-[12px] font-medium text-ink">
                Note to requester <span className="font-normal text-ink-muted">{hint}</span>
              </label>
              <Input id={`note-${booking.id}`} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2 xl:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(true)}>
                View details
              </Button>
              <Button type="button" variant="outline" onClick={() => void onReview('rejected', note)} disabled={reviewing || missing}>
                {reviewing ? 'Saving…' : 'Decline'}
              </Button>
              <Button type="button" onClick={() => void onReview('approved', note)} disabled={blocked}>
                {reviewing ? 'Saving…' : 'Approve'}
              </Button>
            </div>
          </div>
        </div>
      </article>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{resourceName}</DialogTitle>
            <DialogDescription>Review full booking context before approving or declining the request.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{booking.accessKind ? kindLabels[booking.accessKind] : 'Requester'}</p>
                <p className="mt-2 font-medium text-ink">{booking.requesterName}</p>
                {booking.requesterEmail ? (
                  <a
                    href={`mailto:${booking.requesterEmail}`}
                    className="mt-1 block break-all text-ink-muted underline-offset-2 hover:underline"
                  >
                    {booking.requesterEmail}
                  </a>
                ) : null}
                <p className="mt-1 text-ink-muted">{booking.requesterAffiliation}</p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Status</p>
                <div className="mt-2">
                  <BookingStatusBadge status={booking.status} />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface/50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Purpose</p>
              <p className="mt-2 leading-6 text-ink">{booking.purpose}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Date</p>
                <p className="mt-2 font-medium text-ink">{formatDate(booking.date, { weekday: true })}</p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Time</p>
                <p className="mt-2 font-medium text-ink">{booking.start}–{booking.end} IST</p>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface/50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Booking reference</p>
              <p className="mt-2 text-ink">{booking.id}</p>
            </div>
          </div>

          <label className="grid gap-1 text-sm">Note to requester · {hint}
            <Input value={note} maxLength={2000} onChange={e => setNote(e.target.value)} />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button type="button" variant="outline" onClick={() => void onReview('rejected', note)} disabled={reviewing || missing}>
              Decline
            </Button>
            <Button type="button" onClick={() => void onReview('approved', note)} disabled={blocked}>
              Approve request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function OwnerRequests({ initial }: { initial: QueuePage | null }) {
  const { rows, resourceNames, page, query, now, paging, refresh, filter, search, setSearch, busy } = useBookingWorkspace(true, initial)
  const { status: statusFilter, period: dateFilter } = query
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const pending = rows.filter(b => b.status === 'pending' && !b.expired)
  const decided = rows.filter(b => b.status !== 'pending' || b.expired)
  const pendingCount = page?.awaitingDecision
  const approvedCount = page && (statusFilter === 'all' || statusFilter === 'approved' ? page.counts?.approved ?? 0 : 0)
  const decisionHistoryCount = page && page.count - (pendingCount ?? 0)

  async function handleReview(bookingId: string, decision: 'approved' | 'rejected', note: string) {
    setReviewingId(bookingId)
    try {
      const result = await reviewBookingRequest({ bookingId, decision, note: note.trim() || undefined })
      if (result.error !== undefined) throw new Error(result.error)
      toast.success(decision === 'approved' ? 'Request approved' : 'Request declined')
      refresh()
    } catch (reviewError) {
      refresh()
      toast.error(reviewError instanceof Error ? reviewError.message : 'Could not update this booking.')
    } finally {
      setReviewingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Booking review"
        description="Review in submission order before each session starts. Explain declines and priority exceptions privately."
      />

      <OperationsSummary label="Request totals" items={[
        { label: 'Pending', value: pendingCount, detail: 'Needs attention', icon: Clock3 },
        { label: 'Approved', value: approvedCount, detail: 'Scheduled sessions', icon: CalendarDays },
        { label: 'Decision history', value: decisionHistoryCount, detail: 'Includes approved sessions', icon: ClipboardList },
      ]} />

      <div className="surface-panel p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <Input
              aria-label="Search booking requests"
              placeholder="Requester, resource, purpose or reference"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row xl:w-auto">
            <div className="min-w-0 flex-1 xl:w-48 xl:flex-none">
              <div className="relative">
                <ListFilter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                <NativeSelect
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(event) => filter({ status: event.target.value as 'all' | BookingStatus })}
                  className="pl-9"
                >
                  {STATUS_FILTERS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="min-w-0 flex-1 xl:w-48 xl:flex-none">
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                <NativeSelect
                  aria-label="Filter by date"
                  value={dateFilter}
                  onChange={(event) => filter({ period: event.target.value })}
                  className="pl-9"
                >
                  {DATE_FILTERS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
          </div>
        </div>
      </div>

      {paging}
      {page && (
        <>
          <section aria-labelledby="pending-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="pending-heading" className="text-lg font-semibold text-ink">
                Awaiting decision ({pendingCount ?? '—'})
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-status-pending-bg px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-status-pending">
                <Clock3 className="size-3.5" aria-hidden="true" />
                Pending review
              </span>
            </div>
            <GroupReview key={pending.map(b=>b.id+b.updatedAt).join(',')} disabled={busy || reviewingId!==null}
              onChange={active=>setReviewingId(active?'group':null)} refresh={refresh}
              rows={pending.filter(b=>b.simple && b.cleared && !b.accessReview && !b.overlaps?.length && Date.parse(b.startsAt)>now)}/>
            {pending.length ? (
              pending.map((booking) => (
                <RequestCard
                  key={booking.id}
                  booking={booking}
                  resourceName={resourceNames[booking.resourceId] ?? 'Resource'}
                  now={now}
                  onReview={(decision, note) => handleReview(booking.id, decision, note)}
                  reviewing={busy || reviewingId !== null}
                />
              ))
            ) : (
              <EmptyState icon={ClipboardList} title="No pending requests on this page" description="Check other pages or change filters." />
            )}
          </section>

          <SectionCard title="Decision history">
            {decided.length ? (
              <BookingList
                bookings={decided}
                role="owner"
                showRequester
                resourceNameMap={resourceNames}
                renderActions={(booking) => (
                  <>
                    <GroupRoster key={booking.id + booking.startsAt} booking={booking} manager />
                    {booking.accessReview && <p className="max-w-xs text-sm text-status-pending">
                      Checkout paused. Coordinate access renewal or an alternative by {formatDateTime(booking.accessReview.deadline)}.
                    </p>}
                    {booking.accessKind && <p className="text-sm">{kindLabels[booking.accessKind]}{booking.resourceRate != null && ' · ' + formatPrice(booking.resourceRate)}</p>}
                    {booking.status === 'approved' && booking.autoMove && booking.preferredStart &&
                      <p className="text-sm">Priority move requested · {formatDateTime(booking.preferredStart)}{booking.backups?.length ? ` + ${booking.backups.length} ${booking.backups.length === 1 ? 'backup' : 'backups'}` : ''}</p>}
                    {booking.status === 'approved' && booking.moveResult &&
                      <p className="text-sm">{booking.moveResult === 'moved' ? `Automatically rescheduled · Choice ${booking.attempts?.length || 1}` : 'Booking unchanged after repair'}</p>}
                    {booking.decisionNote && <p className="text-ink-muted max-w-xs text-xs sm:text-right">Note: {booking.decisionNote}</p>}
                  </>
                )}
              />
            ) : (
              <p className="text-ink-muted text-sm">No decisions on this page.</p>
            )}
          </SectionCard>
        </>
      )}
    </div>
  )
}
