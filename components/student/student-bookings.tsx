'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { accessHref } from '@/lib/auth/intent'
import { BookingChange, moveLink, repairChoices } from './booking-change'
import { createClient } from '@/lib/supabase/client'
import { Textarea } from '@/components/ui/textarea'
import { CalendarActions, CalendarFeed } from './student-bookings-calendar'
import { useBookingWorkspace } from '@/components/app/booking-workspace'
import type { QueuePage } from '@/app/bookings/workspace'
import { useMemo, useState } from 'react'
import { CalendarPlus, CalendarX, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { handoverAction } from '@/app/bookings/schedule'
import { cancelBookingRequest, cancelWaitingListRequest } from '@/app/bookings/actions'
import { BookingList } from '@/components/app/booking-list'
import { GroupInvitation, GroupRoster } from '@/components/resource/booking-group'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { ConfirmAction } from '@/components/app/confirm-action'
import { buttonVariants, Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { BOOKING_STATUS_LABEL, formatDate, formatDateTime, indiaDate, indiaTime } from '@/lib/format'
import type { Booking, BookingStatus } from '@/lib/types'

const moveReasons: Record<string, string> = {
  expired: 'The preferred time passed during repair.',
  conflict: 'The preferred time conflicts with another booking or hold.',
  replacement: 'You had a replacement request in progress.',
  eligibility: 'Check your membership and training clearance.',
  price: 'The hourly rate increased. Review the new cost before booking.',
  busy: 'Another booking change was in progress.',
  unavailable: 'Your preferred time was unavailable.',
}

const FILTERS: { value: 'all' | BookingStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: BOOKING_STATUS_LABEL.pending },
  { value: 'approved', label: BOOKING_STATUS_LABEL.approved },
  { value: 'in-use', label: BOOKING_STATUS_LABEL['in-use'] },
  { value: 'completed', label: BOOKING_STATUS_LABEL.completed },
  { value: 'rejected', label: BOOKING_STATUS_LABEL.rejected },
  { value: 'cancelled', label: BOOKING_STATUS_LABEL.cancelled },
]

const DATE_FILTERS = [
  { value: 'all', label: 'All dates' },
  { value: 'active', label: 'Upcoming & active' },
  { value: 'history', label: 'History' },
  { value: 'this-month', label: 'This month' },
] as const

export function StudentBookings({ initial }: { initial: QueuePage | null }) {
  const [change, setChange] = useState<{ booking: Booking; mode: 'time' | 'resource' } | null>(null)
  const [cancelingId, setCancelingId] = useState<string | null>(null)
  const { rows: shown, now, page, filter, query, paging, counts, resourceNames, refresh, busy, search, setSearch } = useBookingWorkspace(false, initial)
  const { period: dateFilter, status: statusFilter } = query
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const queued = useMemo(() => (page?.waiting ?? []).filter(w =>
    (!w.offer_expires_at || Date.parse(w.offer_expires_at) > now) && Date.parse(w.starts_at) > now,
  ).map(w => ({
    watch: w.watch, id: w.entry_id, resourceId: w.resource_id, name: w.name, underRepair: w.under_repair,
    expires: w.offer_expires_at, status: w.status, position: w.queue_position,
    date: indiaDate(w.starts_at), start: indiaTime(w.starts_at), end: indiaTime(w.ends_at),
    localDate: w.local_date, localStart: w.local_start, localEnd: w.local_end,
  })), [page?.waiting, now])
  const hasOffer = queued.some(w => w.status === 'offered')

  async function cancelWeekly(seriesId: string) {
    setCancelingId(seriesId)
    try {
      const {data,error} = await createClient().rpc('cancel_weekly_remaining',{p_series:seriesId})
      if (error) throw error
      toast.success(`Cancelled ${data} future sessions`)
    } catch { toast.error('Unable to cancel the series. Check for pending changes and try again.') }
    finally { refresh(); setCancelingId(null) }
  }

  async function watch(bookingId: string, rank: number) {
    setCancelingId(bookingId)
    try {
      const {error} = await createClient().rpc('watch_repair_slot',{p_booking_id:bookingId,p_choice:rank})
      if (error) throw error
      toast.success('Watching for cancellations. Leave the waiting list to stop.')
    } catch { toast.error('Watch unavailable. Check the time again or review your waiting list.') }
    finally { refresh(); setCancelingId(null) }
  }

  async function handleCancel(bookingId: string, withdraw: boolean) {
    setCancelingId(bookingId)
    try {
      const result = await cancelBookingRequest(bookingId, withdraw)
      if (result.error !== undefined) throw new Error(result.error)
      refresh()
      toast.success(withdraw ? 'Replacement withdrawn' : 'Booking cancelled')
    } catch (cancelError) {
      toast.error(cancelError instanceof Error ? cancelError.message : 'Could not cancel this booking.')
    } finally {
      setCancelingId(null)
    }
  }

  async function handleWaitingListCancel(entryId: string) {
    setCancelingId(entryId)
    try {
      const result = await cancelWaitingListRequest(entryId)
      if (result.error !== undefined) throw new Error(result.error)
      refresh()
      toast.success('Removed from the waiting list')
    } catch (cancelError) {
      toast.error(cancelError instanceof Error ? cancelError.message : 'Could not leave the waiting list.')
    } finally {
      setCancelingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My bookings"
        description="Offers, returns and sessions due now appear first. All times are in IST."
        actions={
          <div className="flex flex-wrap gap-2"><CalendarFeed />
          <Link href="/student/explore" className={buttonVariants()}>
            <CalendarPlus aria-hidden /> New booking
          </Link></div>
        }
      />

      <GroupInvitation />
      {hasOffer && waitingList()}
      {change && <BookingChange booking={change.booking} initial={change.mode} name={resourceNames[change.booking.resourceId] ?? 'Resource'}
        close={() => setChange(null)} saved={() => { setChange(null); refresh() }} />}
      <div className="surface-panel p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={statusFilter === f.value}
                onClick={() => { if (f.value !== statusFilter || query.cursors.length) filter({ status: f.value }) }}
                className="group inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-3 text-[13px] font-medium text-ink transition-colors hover:border-action aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white motion-safe:active:scale-95 sm:min-h-10"
              >
                {f.label}
                <span className="rounded-full bg-surface px-1.5 text-xs font-semibold tabular-nums transition-colors group-aria-pressed:bg-action group-aria-pressed:text-ink">
                  {f.value === 'all' ? total : counts[f.value] ?? 0}
                </span>
              </button>
            ))}
          </div>
          <div className="min-w-[180px] xl:max-w-[220px]">
            <NativeSelect aria-label="Filter by date" value={dateFilter} onChange={(event) => filter({ period: event.target.value })}>
              {DATE_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </div>

      {paging}
      {page && <SectionCard>
          {search && <Button variant="outline" onClick={() => setSearch('')}>Show all bookings</Button>}
        {shown.length ? (
          <BookingList
            bookings={shown}
            role="student"
            resourceNameMap={resourceNames}
            renderActions={(b) => {
              const time = { start: b.startsAt, end: b.endsAt, updatedAt: b.updatedAt }
              const active = b.status === 'pending' || b.status === 'approved'
              const paused = active && b.underRepair && (b.disruptedAt || (time && Date.parse(time.end) > now))
              const replacement = b.replacement
              const moving = b.status === 'pending' && !!b.replaces
              const disrupted = active && !!b.disruptedAt && !moving && !replacement
              const preferences = disrupted ? repairChoices(b) : []
              const preference = preferences.find(c => c.timestamp > now)
              const action = !paused && !b.accessReview && time && handoverAction(b.status, time.start, time.end, now)
              const cancellable = active && !replacement && (moving || disrupted || (time && Date.parse(time.start) > now))
              return (
                <>
                  {!paused && !b.accessReview && <GroupRoster key={b.id + b.startsAt} booking={b} />}
                  {b.accessReview && <div className="grid w-full gap-2 rounded-lg bg-status-pending-bg p-3 text-sm">
                    <strong>Access changed · Checkout paused</strong>
                    <p>{b.accessReview.owner} manages this booking. Resolve access by {formatDateTime(b.accessReview.deadline)}.</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href={accessHref('/access', {
                        kind: b.accessKind ?? 'student', institution: b.accessReview.institution, resource: b.resourceId,
                      })}>Renew access</Link>
                      {cancellable && !moving && !disrupted &&
                        <Button size="sm" onClick={() => setChange({ booking: b, mode: 'resource' })}>Find alternatives</Button>}
                    </div>
                  </div>}
                  {paused && <p className="flex max-w-xs items-center gap-2 rounded-lg bg-status-maintenance-bg px-3 py-2 text-sm font-medium text-status-maintenance"><Wrench className="size-4 shrink-0" aria-hidden />Under maintenance · Checkout paused</p>}
                  {replacement && <p className="max-w-xs text-sm text-status-pending">Waiting for approval of {replacement}. Your original booking stays in place. Checking out the original withdraws the change.</p>}
                  {moving && <p className="max-w-xs text-sm">Replacement request · Your original booking stays until approval.</p>}
                  {active && b.moveResult === 'moved' && !paused && (
                    <p className="w-full rounded-lg bg-status-approved-bg p-3 text-sm text-status-approved motion-safe:animate-in motion-safe:fade-in duration-200">
                      <strong>Automatically rescheduled</strong> · Choice {b.attempts?.length || 1} is confirmed. Update any saved calendar event.
                    </p>
                  )}
                  {disrupted && <>
                    {!paused && b.moveResult && moveReasons[b.moveResult] && (
                      <p className="w-full rounded-lg bg-status-pending-bg p-3 text-sm">
                        <strong>Booking unchanged.</strong> {(b.attempts?.length ?? 0) > 1 ? 'None of your choices was available. Review the results below.' : moveReasons[b.moveResult]}
                      </p>
                    )}
                    {!paused && time && Date.parse(time.end) <= now && <p className="w-full text-sm text-status-pending sm:text-right">Session missed during maintenance. Choose a new time or resource.</p>}
                    {preferences.length > 0 && <div className="grid w-full gap-2 rounded-lg bg-canvas p-3 text-sm">
                      <strong>Preferred · {paused && b.autoMove ? 'Automatic move requested' : 'Unreserved'}</strong>
                      {preferences.map((choice, i) => (
                        <div key={i}>
                          <span className="inline-block rounded-md bg-navy px-2 py-1 text-xs font-semibold text-white">Choice {i + 1}</span> · {formatDate(choice.date)}, {choice.start}–{choice.end} IST
                          {choice.timestamp <= now ? <p className="text-ink-muted">Time passed</p>
                            : !paused && <>
                              {b.attempts?.[i] && preferences.length > 1 && <p>{moveReasons[b.attempts[i]]}</p>}
                              {b.attempts?.[i] === 'conflict' && b.status === 'approved' && !queued.some(w => w.watch === b.id && w.date === choice.date && w.start === choice.start) &&
                                <div className="my-2">
                                  <p>Watch until this slot starts. If it opens, we’ll send a time-limited offer. No automatic switch.</p>
                                  <Button variant="outline" size="sm" disabled={busy || !!cancelingId} onClick={() => watch(b.id,i+1)}>Watch for cancellations</Button>
                                </div>}
                              <Link className={buttonVariants({ variant: 'outline', size: 'sm', className: 'mt-1' })}
                                href={moveLink(b, b.resourceId, choice)}>{preferences.length === 1 ? 'Review preferred time' : `Review choice ${i + 1}`}</Link>
                            </>}
                        </div>
                      ))}
                    </div>}
                    {paused ? <Button size="sm" variant="outline" onClick={() => setChange({ booking: b, mode: 'time' })}>
                      {preference ? 'Change preferred time' : 'Reschedule'}
                    </Button> : <Link className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      href={moveLink(b, b.resourceId)}>Reschedule</Link>}
                    <Button size="sm" onClick={() => setChange({ booking: b, mode: 'resource' })}>Find alternatives</Button>
                  </>}
                  {b.seriesId && <p className="text-xs text-ink-muted">Weekly series · {b.seriesId.slice(0,8)}</p>}
                  {b.status === 'rejected' && (b.appealed ? <p className="text-sm">Appeal submitted. Check incidents for updates.</p> : <BookingAppeal id={b.id} refresh={refresh} />)}
                  {b.status === 'rejected' && <Link href={`/student/explore/${b.resourceId}#booking`} className="text-sm text-teal underline">Choose another time</Link>}
                  {b.decisionNote ? (
                    <p className="text-ink-muted max-w-xs text-xs sm:text-right">Owner note: {b.decisionNote}</p>
                  ) : null}
                  {(action === 'checkout' || action === 'return') && (
                    <Link className={buttonVariants({ size: 'sm' })} href={`/student/handover#booking-${b.id}`}>
                      {action === 'return' ? 'Return resource' : 'Check out'}
                    </Link>
                  )}
                  {!paused && time && (b.status === 'approved' || b.status === 'cancelled') && Date.parse(time.end) > now && (
                    <CalendarActions cancelled={b.status === 'cancelled'} id={b.id} title={resourceNames[b.resourceId] ?? 'ResourceHub session'} {...time} />
                  )}
                  {!paused && !disrupted && !moving && cancellable && (
                    <Link className={buttonVariants({variant:'outline',size:'sm'})}
                      href={`/student/explore/${b.resourceId}?replace=${b.id}#booking`}>Reschedule</Link>
                  )}
                  {b.seriesId && cancellable && (
                    <ConfirmAction title="Cancel remaining weeks?" description="All future active sessions in this weekly series will be cancelled. To skip just this week, use Cancel booking instead."
                      action="cancel remaining weeks" disabled={busy || !!cancelingId} onConfirm={() => void cancelWeekly(b.seriesId!)}>
                      Cancel remaining weeks
                    </ConfirmAction>
                  )}
                  {cancellable ? (
                    <ConfirmAction
                      title={moving ? 'Withdraw replacement?' : 'Cancel this booking?'}
                      description={moving ? 'Your original booking will stay in place.' : `${resourceNames[b.resourceId] ?? 'Resource'} · ${formatDate(b.date)}, ${b.start}–${b.end} IST. Cancelling releases your request and cannot be undone.`}
                      action={moving ? 'withdraw' : 'cancel booking'}
                      disabled={busy || cancelingId !== null}
                      onConfirm={() => void handleCancel(b.id, moving)}
                    >
                      {cancelingId === b.id ? 'Cancelling…' : moving ? 'Withdraw request' : 'Cancel booking'}
                    </ConfirmAction>
                  ) : null}
                </>
              )
            }}
          />
        ) : (
          <EmptyState
            icon={CalendarX}
            title="No bookings found"
            description="No bookings match this filter yet."
            action={
              <Link href="/student/explore" className={buttonVariants({ variant: 'outline' })}>
                Explore resources
              </Link>
            }
          />
        )}
      </SectionCard>}
      {!!queued.length && !hasOffer && waitingList()}
      {page && !queued.length && <p className="text-sm text-ink-muted">You are not on any waiting lists.</p>}
    </div>
  )

  function waitingList() {
    return <SectionCard title={`Waiting list (${queued.length})`} description="Offers go in queue order after repair moves. Request a held time before the deadline. Manager approval may still be required.">
          <div className="divide-line-muted divide-y">
            {queued.map((entry) => (
              <div id={'offer-'+entry.id} key={entry.id} className="flex scroll-mt-24 flex-wrap items-center justify-between gap-3 py-3 wrap-anywhere">
                <div>
                  <p className="text-sm font-medium">{entry.name}</p>
                  <p className="text-ink-muted mt-1 text-xs">{formatDate(entry.date)} · {entry.start}–{entry.end} IST</p>
                  {entry.watch && <p className="text-xs">Repair cancellation watch · expires at session start</p>}
                  {entry.underRepair && <p className="mt-1 text-sm text-status-maintenance">Under maintenance · Offers paused</p>}
                  {!entry.underRepair && entry.status === 'offered' && entry.expires && (
                    <p className="mt-1 text-sm font-medium text-teal">
                      Held for you until {new Date(entry.expires).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!entry.underRepair && entry.status === 'offered' ? (
                    <Link
                      href={`/student/explore/${entry.resourceId}?${new URLSearchParams({ ...(entry.watch ? {replace: entry.watch} : {}), date: entry.localDate ?? entry.date, start: entry.localStart ?? entry.start, end: entry.localEnd ?? entry.end })}#booking`}
                      className={buttonVariants({ size: 'sm' })}
                    >
                      {entry.watch ? 'Review change' : 'Request slot'}
                    </Link>
                  ) : (
                    <span className="bg-status-pending-bg text-status-pending rounded-full px-3 py-1 text-xs font-medium">
                      {entry.position === null ? 'Position unavailable' : `Position ${entry.position}`}
                    </span>
                  )}
                    <ConfirmAction
                      title="Leave the waiting list?"
                      description={`You will give up your place for ${entry.name} on ${formatDate(entry.date)} at ${entry.start} IST.`}
                      action="leave"
                      disabled={busy || cancelingId !== null}
                      onConfirm={() => void handleWaitingListCancel(entry.id)}
                    >
                      {cancelingId === entry.id ? 'Leaving…' : 'Leave'}
                    </ConfirmAction>
                </div>
              </div>
            ))}
          </div>
      </SectionCard>
  }
}


function BookingAppeal({id, refresh}: {id:string; refresh:()=>void}) {
  const [reason,setReason] = useState('')
  const [pending,setPending] = useState(false)
  async function submit() {
    setPending(true)
    try {
      const {error} = await createClient().rpc('appeal_booking',{ p_booking_id:id, p_reason:reason.trim() })
      if (error) throw error
      toast.success('Sent to your institution for review')
      refresh()
    } catch { toast.error('Unable to submit. Check incidents for an existing appeal.') }
    finally { setPending(false) }
  }
  return <details className="w-full text-sm">
    <summary className="min-h-11 cursor-pointer py-3 font-medium text-link underline underline-offset-4">Request institutional review</summary>
    <label className="my-2 grid gap-2">Explain the issue in 10–1,500 characters. The appeal is recorded in incidents. Avoid sensitive details.
      <Textarea maxLength={1500} value={reason} onChange={e=>setReason(e.target.value)} />
    </label>
    <Button disabled={pending || reason.trim().length<10} size="sm" onClick={submit}>Submit appeal</Button>
  </details>
}
