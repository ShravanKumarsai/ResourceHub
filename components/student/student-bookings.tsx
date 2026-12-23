'use client'

import Link from 'next/link'
import { CalendarActions } from './student-bookings-calendar'
import { useEffect, useMemo, useState } from 'react'
import { CalendarX } from 'lucide-react'
import { toast } from 'sonner'
import { cancelBookingRequest, cancelWaitingListRequest } from '@/app/bookings/actions'
import { BookingList } from '@/components/app/booking-list'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { ConfirmAction } from '@/components/app/confirm-action'
import { buttonVariants, Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { BOOKING_STATUS_LABEL, formatDate } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import type { Booking, BookingStatus, WaitingListEntry } from '@/lib/types'

type QueuedSlot = WaitingListEntry & {
  expires?: string | null
  localDate?: string
  localStart?: string
  localEnd?: string
}
type BookingTimes = Record<string, { start: string; end: string }>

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

function isoToLocalDate(iso: string) {
  return iso.slice(0, 10)
}

async function loadStudentBookingData() {
  const supabase = createClient()
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) {
    throw new Error('Sign in again to view your bookings.')
  }

  const { data: bookingsData, error: bookingsError } = await supabase
    .from('bookings')
    .select('*')
    .eq('requester_user_id', userData.user.id)
    .order('starts_at', { ascending: false })

  if (bookingsError) throw bookingsError

  const bookingIds = (bookingsData ?? []).map((booking) => booking.id)
  const resourceIds = [...new Set((bookingsData ?? []).map((booking) => booking.resource_id))]
  const requesterIds = [...new Set((bookingsData ?? []).map((booking) => booking.requester_user_id))]

  const [profileResult, conditionResult, waitingResult] = await Promise.all([
    requesterIds.length
      ? supabase.from('profiles').select('id, display_name').in('id', requesterIds)
      : Promise.resolve({ data: [], error: null }),
    bookingIds.length
      ? supabase.from('condition_reports').select('*').in('booking_id', bookingIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.rpc('list_my_resource_waiting_list'),
  ])

  if (profileResult.error) throw profileResult.error
  if (conditionResult.error) throw conditionResult.error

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
    ? await supabase.from('resources').select('id, name').in('id', allResourceIds)
    : { data: [], error: null }
  if (resourceError) throw resourceError

  const resourceNames = Object.fromEntries((resourceRows ?? []).map((resource) => [resource.id, resource.name]))
  const profileNames = Object.fromEntries(
    (profileResult.data ?? []).map((profile) => [profile.id, profile.display_name || 'Student']),
  )
  const conditionsByBooking = new Map<string, { checkOut?: any; checkIn?: any }>()
  ;(conditionResult.data ?? []).forEach((report) => {
    const entry = conditionsByBooking.get(report.booking_id) ?? {}
    if (report.phase === 'check_out') entry.checkOut = report
    if (report.phase === 'check_in') entry.checkIn = report
    conditionsByBooking.set(report.booking_id, entry)
  })

  const bookings: Booking[] = (bookingsData ?? []).map((booking) => {
    const conditionReport = conditionsByBooking.get(booking.id)
    const start = new Date(booking.starts_at)
    const end = new Date(booking.ends_at)
    const mapped: Booking = {
      id: booking.id,
      resourceId: booking.resource_id,
      requesterId: booking.requester_user_id,
      requesterName: profileNames[booking.requester_user_id] ?? 'Student',
      requesterAffiliation: 'Institution',
      date: isoToLocalDate(booking.starts_at),
      start: start.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }),
      end: end.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }),
      purpose: booking.purpose,
      status: normalizeBookingStatus(booking.status),
      createdAt: booking.created_at,
      decisionNote: booking.decision_note ?? undefined,
    }

    if (conditionReport?.checkOut) {
      mapped.checkOut = {
        rating: conditionReport.checkOut.rating,
        notes: conditionReport.checkOut.notes,
        checklist: conditionReport.checkOut.checklist,
        recordedAt: conditionReport.checkOut.recorded_at,
        recordedBy: profileNames[conditionReport.checkOut.recorded_by] ?? 'User',
      }
    }

    if (conditionReport?.checkIn) {
      mapped.checkIn = {
        rating: conditionReport.checkIn.rating,
        notes: conditionReport.checkIn.notes,
        checklist: conditionReport.checkIn.checklist,
        recordedAt: conditionReport.checkIn.recorded_at,
        recordedBy: profileNames[conditionReport.checkIn.recorded_by] ?? 'User',
      }
    }

    return mapped
  })

  const waitingList: QueuedSlot[] = waitingRows.map((entry) => ({
    id: entry.entry_id,
    resourceId: entry.resource_id,
    userId: userData.user.id,
    userName: profileNames[userData.user.id] ?? 'Student',
    date: isoToLocalDate(entry.starts_at),
    start: new Date(entry.starts_at).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }),
    end: new Date(entry.ends_at).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }),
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
  const today = new Date(now).toISOString().slice(0, 10)
  const queued = waitingList.filter((entry) =>
    (!entry.expires || Date.parse(entry.expires) > now) && ['waiting', 'offered'].includes(entry.status) && Date.parse(`${entry.date}T${entry.start}:00Z`) > now,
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
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') setRefreshKey((current) => current + 1)
    }
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      active = false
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
          case 'this-month': {
            const now = new Date()
            const firstOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
            const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0))
            return booking.date >= firstOfMonth.toISOString().slice(0, 10) && booking.date <= monthEnd.toISOString().slice(0, 10)
          }
          default:
            return true
        }
      })()
      return statusMatch && dateMatch
    })
  }, [dateFilter, mine, statusFilter, today])

  async function handleCancel(bookingId: string) {
    setCancelingId(bookingId)
    try {
      const result = await cancelBookingRequest(bookingId)
      if (result.error !== undefined) throw new Error(result.error)
      setBookings((current) => current.map((booking) => booking.id === bookingId ? { ...booking, status: 'cancelled' } : booking))
      toast.success('Booking cancelled')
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
              const cancellable = (b.status === 'pending' || b.status === 'approved') && Date.parse(`${b.date}T${b.start}:00Z`) > now
              return (
                <>
                  {b.decisionNote ? (
                    <p className="text-ink-muted max-w-xs text-xs sm:text-right">Owner note: {b.decisionNote}</p>
                  ) : null}
                  {time && (b.status === 'approved' || b.status === 'pending') && (
                    <p className="text-ink-muted w-full text-[13px] sm:text-right">Your time · {new Intl.DateTimeFormat(undefined,
                      {dateStyle:'medium',timeStyle:'short'}).formatRange(new Date(time.start),new Date(time.end))}</p>
                  )}
                  {time && b.status === 'approved' && Date.parse(time.end) > now && (
                    <CalendarActions id={b.id} title={resourceNames[b.resourceId] ?? 'ResourceHub session'} {...time} />
                  )}
                  {cancellable && (
                    <Link className={buttonVariants({variant:'outline',size:'sm'})}
                      href={`/student/explore/${b.resourceId}?replace=${b.id}#booking`}>Reschedule</Link>
                  )}
                  {cancellable ? (
                    <ConfirmAction
                      title="Cancel this booking?"
                      description={`${resourceNames[b.resourceId] ?? 'Resource'} · ${formatDate(b.date)}, ${b.start}–${b.end} UTC. Cancelling releases your request and cannot be undone.`}
                      action="cancel booking"
                      disabled={cancelingId !== null}
                      onConfirm={() => void handleCancel(b.id)}
                    >
                      {cancelingId === b.id ? 'Cancelling…' : 'Cancel booking'}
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
                  <p className="text-ink-muted mt-1 text-xs">{formatDate(entry.date)} · {entry.start}–{entry.end} UTC</p>
                  {entry.status === 'offered' && entry.expires && (
                    <p className="mt-1 text-sm font-medium text-teal">
                      Held for you until {new Date(entry.expires).toLocaleString()} (your time)
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {entry.status === 'offered' ? (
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
                      description={`You will give up your place for ${resourceNames[entry.resourceId] ?? 'this resource'} on ${formatDate(entry.date)} at ${entry.start} UTC.`}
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
