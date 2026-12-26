'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { BookingChange, moveLink, repairChoices } from './booking-change'
import { CalendarActions } from './student-bookings-calendar'
import { useEffect, useMemo, useState } from 'react'
import { CalendarX } from 'lucide-react'
import { toast } from 'sonner'
import { handoverAction } from '@/app/bookings/schedule'
import { cancelBookingRequest, cancelWaitingListRequest } from '@/app/bookings/actions'
import { BookingList } from '@/components/app/booking-list'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { ConfirmAction } from '@/components/app/confirm-action'
import { buttonVariants, Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { BOOKING_STATUS_LABEL, formatDate, indiaDate, indiaTime } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import type { Booking, BookingStatus, WaitingListEntry } from '@/lib/types'

type QueuedSlot = WaitingListEntry & {
  underRepair?: boolean
  expires?: string | null
  localDate?: string
  localStart?: string
  localEnd?: string
}
type BookingTimes = Record<string, { start: string; end: string }>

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
  { value: 'future', label: 'Future only' },
  { value: 'past', label: 'Past only' },
  { value: 'this-month', label: 'This month' },
] as const

function normalizeBookingStatus(value: string): BookingStatus {
  return value === 'in_use' ? 'in-use' : (value as BookingStatus)
}

async function loadStudentBookingData() {
  const supabase = createClient()
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) {
    throw new Error('Sign in again to view your bookings.')
  }

  const [{ data: bookingsData, error: bookingsError }, waitingResult, profileResult] = await Promise.all([
    supabase.from('bookings')
      .select('id, resource_id, requester_user_id, starts_at, ends_at, status, purpose, created_at, decision_note, auto_move_rate, repair_move_result, repair_backups, repair_attempts, disrupted_at, preferred_start, preferred_end, replaces_booking_id')
      .eq('requester_user_id', userData.user.id)
      .order('starts_at', { ascending: false }),
    supabase.rpc('list_my_resource_waiting_list'),
    supabase.from('profiles').select('display_name').eq('id', userData.user.id).maybeSingle(),
  ])
  if (bookingsError) throw bookingsError
  const displayName = profileResult.data?.display_name || 'Student'
  const resourceIds = bookingsData.map(booking => booking.resource_id)

  let waitingListError: string | null = null
  let waitingRows: {
    entry_id: string
    resource_id: string
    starts_at: string
    ends_at: string
    created_at: string
    queue_position: number | null
    offer_expires_at?: string | null
    local_date?: string
    local_start?: string
    local_end?: string
    status: string
  }[] = []

  if (waitingResult.error) {
    if (waitingResult.error.code === 'PGRST202') {
      const { data: legacyRows, error: legacyError } = await supabase
        .from('waiting_list_entries')
        .select('id, resource_id, starts_at, ends_at, created_at, status')
        .eq('requester_user_id', userData.user.id)
        .order('starts_at', { ascending: false })

      if (legacyError) {
        waitingListError = 'Waiting-list entries could not be loaded.'
      } else {
        waitingRows = (legacyRows ?? []).map((entry) => ({
          entry_id: entry.id,
          resource_id: entry.resource_id,
          starts_at: entry.starts_at,
          ends_at: entry.ends_at,
          created_at: entry.created_at,
          queue_position: null,
          status: entry.status,
        }))
        waitingListError = 'Queue positions and cancellation are unavailable until the availability migration is applied.'
      }
    } else {
      waitingListError = 'Waiting-list entries could not be loaded.'
    }
  } else {
    waitingRows = (waitingResult.data ?? []).map((entry) => ({
      ...entry,
      status: 'status' in entry && entry.status === 'offered' ? 'offered' : 'waiting',
    }))
  }

  const allResourceIds = [...new Set([
    ...resourceIds,
    ...waitingRows.map((entry) => entry.resource_id),
  ])]
  const { data: resourceRows, error: resourceError } = allResourceIds.length
    ? await supabase.from('resources').select('id, name, under_repair, hourly_rate').in('id', allResourceIds)
    : { data: [], error: null }
  if (resourceError) throw resourceError

  const rates = new Map((resourceRows ?? []).map(row => [row.id, row.hourly_rate]))
  const repairs = new Set((resourceRows ?? []).filter(row => row.under_repair).map(row => row.id))
  const resourceNames = Object.fromEntries((resourceRows ?? []).map((resource) => [resource.id, resource.name]))
  const bookings: Booking[] = (bookingsData ?? []).map((booking) => {
    const start = new Date(booking.starts_at)
    const end = new Date(booking.ends_at)
    const mapped: Booking = {
      id: booking.id,
      resourceId: booking.resource_id,
      resourceRate: rates.get(booking.resource_id),
      autoMove: booking.auto_move_rate !== null,
      backups: booking.repair_backups,
      attempts: booking.repair_attempts,
      moveResult: booking.repair_move_result,
      disruptedAt: booking.disrupted_at,
      preferredStart: booking.preferred_start,
      preferredEnd: booking.preferred_end,
      replaces: booking.replaces_booking_id,
      underRepair: repairs.has(booking.resource_id),
      requesterId: booking.requester_user_id,
      requesterName: displayName,
      requesterAffiliation: 'Institution',
      date: indiaDate(booking.starts_at),
      start: indiaTime(start),
      end: indiaTime(end),
      purpose: booking.purpose,
      status: normalizeBookingStatus(booking.status),
      createdAt: booking.created_at,
      decisionNote: booking.decision_note ?? undefined,
    }

    return mapped
  })

  const waitingList: QueuedSlot[] = waitingRows.map((entry) => ({
    id: entry.entry_id,
    resourceId: entry.resource_id,
    underRepair: repairs.has(entry.resource_id),
    userId: userData.user.id,
    userName: displayName,
    date: indiaDate(entry.starts_at),
    start: indiaTime(entry.starts_at),
    end: indiaTime(entry.ends_at),
    status: entry.status as WaitingListEntry['status'],
    createdAt: entry.created_at,
    position: entry.queue_position,
    expires: entry.offer_expires_at,
    localDate: entry.local_date,
    localStart: entry.local_start,
    localEnd: entry.local_end,
  }))

  const times: BookingTimes = Object.fromEntries((bookingsData ?? []).map(row =>
    [row.id, { start: row.starts_at, end: row.ends_at }],
  ))
  return { bookings, times, waitingList, resourceNames, waitingListError }
}

export function StudentBookings() {
  const [change, setChange] = useState<{ booking: Booking; mode: 'time' | 'resource' } | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [waitingList, setWaitingList] = useState<QueuedSlot[]>([])
  const [times, setTimes] = useState<BookingTimes>({})
  const [resourceNames, setResourceNames] = useState<Record<string, string>>({})
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all')
  const [dateFilter, setDateFilter] = useState<(typeof DATE_FILTERS)[number]['value']>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [waitingListError, setWaitingListError] = useState<string | null>(null)
  const [cancelingId, setCancelingId] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [now, setNow] = useState(Date.now)
  const today = indiaDate(now)
  const replacements = new Map(bookings.filter(b => b.replaces && b.status === 'pending').map(b => [b.replaces, b]))
  const queued = waitingList.filter((entry) =>
    (!entry.expires || Date.parse(entry.expires) > now) && ['waiting', 'offered'].includes(entry.status) && Date.parse(`${entry.date}T${entry.start}:00+05:30`) > now,
  )

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 15000)
    return () => window.clearInterval(tick)
  }, [])

  useEffect(() => {
    let active = true

    async function load() {
      try {
        setLoading(true)
        const result = await loadStudentBookingData()
        if (!active) return
        setBookings(result.bookings)
        setTimes(result.times)
        setWaitingList(result.waitingList)
        setResourceNames(result.resourceNames)
        setWaitingListError(result.waitingListError)
        setError(null)
      } catch (loadError) {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : 'Bookings could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    // A tab switch usually emits both focus and visibilitychange.
    let refreshTimer: number | undefined
    const refreshWhenVisible = () => {
      window.clearTimeout(refreshTimer)
      if (document.visibilityState === 'visible') {
        refreshTimer = window.setTimeout(() => setRefreshKey(current => current + 1), 100)
      }
    }
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      active = false
      window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [refreshKey])

  const mine = useMemo(() => bookings.slice().sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`)), [bookings])

  const shown = useMemo(() => {
    return mine.filter((booking) => {
      const statusMatch = statusFilter === 'all' || booking.status === statusFilter
      const dateMatch = (() => {
        switch (dateFilter) {
          case 'future':
            return booking.date >= today
          case 'past':
            return booking.date < today
          case 'this-month':
            return booking.date.slice(0, 7) === indiaDate().slice(0, 7)
          default:
            return true
        }
      })()
      return statusMatch && dateMatch
    })
  }, [dateFilter, mine, statusFilter, today])

  async function handleCancel(bookingId: string, withdraw: boolean) {
    setCancelingId(bookingId)
    try {
      const result = await cancelBookingRequest(bookingId, withdraw)
      if (result.error !== undefined) throw new Error(result.error)
      setBookings((current) => current.map((booking) => booking.id === bookingId ? { ...booking, status: 'cancelled' } : booking))
      setRefreshKey(key => key + 1)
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
      setWaitingList((current) => current.filter((entry) => entry.id !== entryId))
      setRefreshKey((current) => current + 1)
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
        description="Track requests, approvals, and completed sessions."
        actions={
          <Link href="/student/explore" className={buttonVariants()}>
            New booking
          </Link>
        }
      />

      {change && <BookingChange booking={change.booking} initial={change.mode} name={resourceNames[change.booking.resourceId] ?? 'Resource'}
        close={() => setChange(null)} saved={() => { setChange(null); setRefreshKey(key => key + 1) }} />}
      <div className="surface-panel p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={statusFilter === f.value}
                onClick={() => setStatusFilter(f.value)}
                className={
                  statusFilter === f.value
                    ? 'bg-navy h-9 rounded-full px-4 text-[13px] font-medium text-white shadow-sm'
                    : 'border-line hover:bg-surface h-9 rounded-full border bg-white px-4 text-[13px] font-medium text-ink-muted transition-colors'
                }
              >
                {f.label}
                <span className="ml-1.5 opacity-70">
                  {f.value === 'all' ? mine.length : mine.filter((b) => b.status === f.value).length}
                </span>
              </button>
            ))}
          </div>
          <div className="min-w-[180px] xl:max-w-[220px]">
            <NativeSelect aria-label="Filter by date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value as (typeof DATE_FILTERS)[number]['value'])}>
              {DATE_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </div>

      <SectionCard>
        {loading ? (
          <p className="text-ink-muted text-sm">Loading your bookings…</p>
        ) : error ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
            <Button type="button" variant="link" onClick={() => setRefreshKey((current) => current + 1)}>Try again</Button>
          </div>
        ) : shown.length ? (
          <BookingList
            bookings={shown}
            role="student"
            resourceNameMap={resourceNames}
            renderActions={(b) => {
              const time = times[b.id]
              const active = b.status === 'pending' || b.status === 'approved'
              const paused = active && b.underRepair && (b.disruptedAt || (time && Date.parse(time.end) > now))
              const replacement = replacements.get(b.id)
              const moving = b.status === 'pending' && !!b.replaces
              const disrupted = active && !!b.disruptedAt && !moving && !replacement
              const preferences = repairChoices(b)
              const preference = preferences.find(c => c.timestamp > now)
              const action = !paused && time && handoverAction(b.status, time.start, time.end, now)
              const cancellable = active && !replacement && (moving || disrupted || (time && Date.parse(time.start) > now))
              return (
                <>
                  {paused && <p className="max-w-xs text-sm font-medium text-status-pending">Under maintenance · Checkout paused</p>}
                  {replacement && <p className="max-w-xs text-sm text-status-pending">Waiting for approval of {resourceNames[replacement.resourceId] ?? 'your replacement'}. Your original booking stays in place. Checking out the original withdraws the change.</p>}
                  {moving && <p className="max-w-xs text-sm">Replacement request · Your original booking stays until approval.</p>}
                  {active && b.moveResult === 'moved' && !paused && (
                    <p className="w-full rounded-lg bg-teal-soft p-3 text-sm text-navy">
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
                          <span className="font-medium">Choice {i + 1}</span> · {formatDate(choice.date)}, {choice.start}–{choice.end} IST
                          {choice.timestamp <= now ? <p className="text-ink-muted">Time passed</p>
                            : !paused && <>
                              {b.attempts?.[i] && preferences.length > 1 && <p>{moveReasons[b.attempts[i]]}</p>}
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
                  {b.decisionNote ? (
                    <p className="text-ink-muted max-w-xs text-xs sm:text-right">Owner note: {b.decisionNote}</p>
                  ) : null}
                  {(action === 'checkout' || action === 'return') && (
                    <Link className={buttonVariants({ size: 'sm' })} href={`/student/handover#booking-${b.id}`}>
                      {action === 'return' ? 'Return resource' : 'Check out'}
                    </Link>
                  )}
                  {!paused && time && b.status === 'approved' && Date.parse(time.end) > now && (
                    <CalendarActions id={b.id} title={resourceNames[b.resourceId] ?? 'ResourceHub session'} {...time} />
                  )}
                  {!paused && !disrupted && !moving && cancellable && (
                    <Link className={buttonVariants({variant:'outline',size:'sm'})}
                      href={`/student/explore/${b.resourceId}?replace=${b.id}#booking`}>Reschedule</Link>
                  )}
                  {cancellable ? (
                    <ConfirmAction
                      title={moving ? 'Withdraw replacement?' : 'Cancel this booking?'}
                      description={moving ? 'Your original booking will stay in place.' : `${resourceNames[b.resourceId] ?? 'Resource'} · ${formatDate(b.date)}, ${b.start}–${b.end} IST. Cancelling releases your request and cannot be undone.`}
                      action={moving ? 'withdraw' : 'cancel booking'}
                      disabled={cancelingId !== null}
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
      </SectionCard>

      <SectionCard title={`Waiting list (${queued.length})`} description="Openings are held for one student at a time. Submit your request before the deadline. Equipment managers may still need to approve it.">
        {waitingListError ? (
          <p role="status" className="mb-3 rounded-lg bg-status-pending-bg p-3 text-sm text-status-pending">
            {waitingListError}
          </p>
        ) : null}
        {loading ? <p role="status" className="text-ink-muted text-sm">Loading waiting list…</p> : error ? null : queued.length ? (
          <div className="divide-line-muted divide-y">
            {queued.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">{resourceNames[entry.resourceId] ?? 'Resource'}</p>
                  <p className="text-ink-muted mt-1 text-xs">{formatDate(entry.date)} · {entry.start}–{entry.end} IST</p>
                  {entry.underRepair && <p className="mt-1 text-sm text-status-pending">Under maintenance · Offers paused</p>}
                  {!entry.underRepair && entry.status === 'offered' && entry.expires && (
                    <p className="mt-1 text-sm font-medium text-teal">
                      Held for you until {new Date(entry.expires).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!entry.underRepair && entry.status === 'offered' ? (
                    <Link
                      href={`/student/explore/${entry.resourceId}?${new URLSearchParams({ date: entry.localDate ?? entry.date, start: entry.localStart ?? entry.start, end: entry.localEnd ?? entry.end })}#booking`}
                      className={buttonVariants({ size: 'sm' })}
                    >
                      Request slot
                    </Link>
                  ) : (
                    <span className="bg-status-pending-bg text-status-pending rounded-full px-3 py-1 text-xs font-medium">
                      {entry.position === null ? 'Position unavailable' : `Position ${entry.position}`}
                    </span>
                  )}
                  {!waitingListError ? (
                    <ConfirmAction
                      title="Leave the waiting list?"
                      description={`You will give up your place for ${resourceNames[entry.resourceId] ?? 'this resource'} on ${formatDate(entry.date)} at ${entry.start} IST.`}
                      action="leave"
                      disabled={cancelingId !== null}
                      onConfirm={() => void handleWaitingListCancel(entry.id)}
                    >
                      {cancelingId === entry.id ? 'Leaving…' : 'Leave'}
                    </ConfirmAction>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : !waitingListError ? (
          <p className="text-ink-muted text-sm">You are not on any waiting lists.</p>
        ) : null}
      </SectionCard>
    </div>
  )
}
