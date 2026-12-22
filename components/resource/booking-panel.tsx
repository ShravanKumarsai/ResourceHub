'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { allowedEnds, initialSlot, parseUtcDate, SESSION_TIMES } from '@/app/bookings/schedule'
import { ProgressButton } from '@/components/app/action-progress'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { toast } from 'sonner'
import { getBookingAvailability, joinWaitingListRequest, submitBookingRequest } from '@/app/bookings/actions'
import { BookingStatusBadge } from '@/components/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { durationHours, formatDate, formatPrice } from '@/lib/format'
import type { Resource } from '@/lib/types'

export function PublicBookingCard({ resource }: { resource: Resource }) {
  return (
    <div className="surface-panel p-5">
      <h2 className="text-base font-semibold">Request time on this resource</h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Cost</dt>
          <dd className="font-medium">{formatPrice(resource.hourlyRate)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Approval</dt>
          <dd className="font-medium">{resource.approval}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Maximum session</dt>
          <dd className="font-medium">{resource.maxDurationHours} hours</dd>
        </div>
      </dl>
      <Link href={`/login?resource=${resource.id}`} className={`${buttonVariants({ size: 'lg' })} mt-5 w-full`}>
        Log in to request a booking
      </Link>
      <p className="text-ink-muted mt-3 text-center text-[13px]">
        New here?{' '}
        <Link href="/register" className="text-teal font-medium hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  )
}

export function BookingPanel({ resource, bookingsHref }: { resource: Resource; bookingsHref: string }) {
  const params = useSearchParams()
  const [slot, setSlot] = useState(() => initialSlot(params, resource.maxDurationHours))
  const { date, start, end } = slot
  const endOptions = allowedEnds(start, resource.maxDurationHours)
  const [purpose, setPurpose] = useState('')
  const [ack, setAck] = useState(false)
  const [submitted, setSubmitted] = useState<{ id: string; status: string | null } | null>(null)
  const [touched, setTouched] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isJoiningWaitlist, setIsJoiningWaitlist] = useState(false)
  const [checkAttempt, setCheckAttempt] = useState(0)
  const [availabilityError, setAvailabilityError] = useState<string | null>(null)
  const [checked, setChecked] = useState<{
    range: { startsAt: string; endsAt: string }
    result: Awaited<ReturnType<typeof getBookingAvailability>>
  } | null>(null)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)

  const today = new Date().toISOString().slice(0, 10)
  const duration = durationHours(start, end)
  const unavailable = resource.availability === 'unavailable'
  const timeRange = useMemo(() => {
    if (!date || date < today || duration <= 0 || duration > resource.maxDurationHours) return null
    const startsAt = parseUtcDate(`${date}T${start}:00Z`)
    const endsAt = parseUtcDate(`${date}T${end}:00Z`)
    if (!startsAt || !endsAt) return null
    return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }
  }, [date, duration, end, start, today, resource.maxDurationHours])

  const availability = checked?.range === timeRange ? checked.result : null
  const checking = Boolean(timeRange && !unavailable && !availability && !availabilityError)
  const busy = isSubmitting || isJoiningWaitlist

  useEffect(() => {
    let active = true
    setChecked(null)
    setAvailabilityError(null)
    if (!timeRange || unavailable || submitted) return
    // Coalesce quick date and time edits before queuing a server action.
    const timer = window.setTimeout(async () => {
      try {
        const result = await getBookingAvailability({ resourceId: resource.id, ...timeRange })
        if (!active) return
        if (result.error !== undefined) setAvailabilityError(result.error)
        else setChecked({ range: timeRange, result })
      } catch {
        if (active) setAvailabilityError('Could not check this time. Try again.')
      }
    }, 200)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [resource.id, timeRange, unavailable, checkAttempt, submitted])

  const errors: string[] = []
  if (!date) errors.push('Choose a date for your session.')
  else if (date < today) errors.push('The date cannot be in the past.')
  if (duration <= 0) errors.push('The end time must be after the start time.')
  else if (duration > resource.maxDurationHours)
    errors.push(`Sessions are limited to ${resource.maxDurationHours} hours for this resource.`)
  if (purpose.trim().length < 15) errors.push('Describe your purpose in at least 15 characters.')
  if (!ack) errors.push('Confirm that you meet the eligibility and training requirements.')

  const cost = Math.max(duration, 0) * resource.hourlyRate

  async function onJoinWaitingList() {
    if (busy || !timeRange || unavailable || !availability?.canJoinWaitingList || availability.alreadyOnWaitingList) {
      toast.error('Choose a valid available date and time range first.')
      return
    }

    setIsJoiningWaitlist(true)
    try {
      const result = await joinWaitingListRequest({
        resourceId: resource.id,
        startsAt: timeRange.startsAt,
        endsAt: timeRange.endsAt,
      })
      if (result.error !== undefined) throw new Error(result.error)
      setChecked({ range: timeRange, result: { ...availability, alreadyOnWaitingList: true, canJoinWaitingList: false } })
      toast.success(`Added to waiting list · reference ${result.entryId.slice(0, 8)}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not join the waiting list.')
    } finally {
      setIsJoiningWaitlist(false)
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (busy || errors.length || unavailable || !timeRange || !availability?.resourceAvailable || availability.hardConflict) return

    setIsSubmitting(true)
    try {
      const request = {
        resourceId: resource.id,
        startsAt: timeRange.startsAt,
        endsAt: timeRange.endsAt,
        purpose: purpose.trim(),
      }
      const fingerprint = JSON.stringify(request)
      let requestKey = idempotencyRequest.current
      if (requestKey?.fingerprint !== fingerprint) {
        requestKey = { fingerprint, key: crypto.randomUUID() }
        idempotencyRequest.current = requestKey
      }

      const result = await submitBookingRequest({
        ...request,
        idempotencyKey: requestKey.key,
      })
      if (result.error !== undefined) {
        setCheckAttempt((current) => current + 1)
        toast.error(result.error)
        return
      }
      idempotencyRequest.current = null
      setSubmitted({ id: result.bookingId, status: result.status })
      toast.success(result.status === 'approved' ? 'Booking confirmed' : 'Request submitted')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not submit this booking. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div className="surface-panel p-5" role="status">
        <div className="bg-status-approved-bg text-status-approved flex size-10 items-center justify-center rounded-full">
          <CheckCircle2 className="size-5" />
        </div>
        <h2 className="mt-4 text-base font-semibold">
          {submitted.status === 'approved' ? 'Booking confirmed' : 'Request submitted'}
        </h2>
        <p className="text-ink-muted mt-1 text-sm leading-6">
          {submitted.status === 'approved'
            ? 'This resource confirms bookings automatically. Your session is reserved.'
            : submitted.status === 'pending'
              ? `${resource.ownerName} will review your request. You will see the decision under My bookings.`
              : 'Open My bookings to check the current status of this request.'}
        </p>
        <dl className="border-line-muted mt-4 space-y-2.5 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-muted">Reference</dt>
            <dd className="ml-3 text-right text-xs wrap-anywhere font-medium">{submitted.id}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-muted">When</dt>
            <dd className="text-right font-medium">
              {formatDate(date, { weekday: true })}
              <br />
              {start} – {end} UTC
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-ink-muted">Status</dt>
            <dd>
              {submitted.status === 'approved' || submitted.status === 'pending'
                ? <BookingStatusBadge status={submitted.status} />
                : <Link className="text-teal underline" href={bookingsHref}>Check status</Link>}
            </dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-col gap-2">
          <Link href={bookingsHref} className={buttonVariants({ size: 'lg' })}>
            View my bookings
          </Link>
          <Button variant="outline" size="lg" onClick={() => {
            setSlot({ ...slot, date: '' })
            setPurpose('')
            setAck(false)
            setTouched(false)
            setSubmitted(null)
          }}>
            Make another request
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form id="booking" onSubmit={onSubmit} noValidate className="surface-panel p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">Request a booking</h2>
        <span className="text-ink text-sm font-medium">{formatPrice(resource.hourlyRate)}</span>
      </div>
      <p className="text-ink-muted mt-1 text-[13px]">{resource.approval} · up to {resource.maxDurationHours} hours</p>

      {unavailable ? (
        <div className="bg-status-rejected-bg text-status-rejected mt-4 flex gap-2 rounded-lg p-3 text-[13px] leading-5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This resource is currently unavailable for new requests.
        </div>
      ) : null}
      <p className="text-ink-muted mt-2 text-xs">Times are shown in UTC.</p>

      <fieldset disabled={busy || unavailable} className="mt-5 min-w-0 space-y-4">
        <div>
          <label htmlFor="bk-date" className="mb-1.5 block text-[13px] font-medium">
            Date
          </label>
          <Input id="bk-date" type="date" min={today} value={date} onChange={(e) => setSlot({ ...slot, date: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="bk-start" className="mb-1.5 block text-[13px] font-medium">
              Start
            </label>
            <NativeSelect id="bk-start" value={start} onChange={(e) => {
              const next = e.target.value
              const options = allowedEnds(next, resource.maxDurationHours)
              setSlot({ date, start: next, end: options.includes(end) ? end : options[0] })
            }}>
              {SESSION_TIMES.slice(0, -1).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <label htmlFor="bk-end" className="mb-1.5 block text-[13px] font-medium">
              End
            </label>
            <NativeSelect id="bk-end" value={end} onChange={(e) => setSlot({ ...slot, end: e.target.value })}>
              {endOptions.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div>
          <label htmlFor="bk-purpose" className="mb-1.5 block text-[13px] font-medium">
            Purpose of use
          </label>
          <Textarea
            id="bk-purpose"
            maxLength={5000}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Describe your project and what you will do in this session."
            disabled={unavailable}
          />
        </div>
        <div className="flex items-start gap-2.5">
          <input
            id="bk-ack"
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
            disabled={unavailable}
            className="accent-navy mt-0.5 size-4 shrink-0"
          />
          <label htmlFor="bk-ack" className="text-[13px] leading-5">
            I meet the eligibility and training requirements and will follow the safety rules.
          </label>
        </div>
      </fieldset>

      {availabilityError ? (
        <div role="alert" className="bg-status-rejected-bg text-status-rejected mt-4 rounded-lg p-3 text-[13px] leading-5">
          {availabilityError}
          <Button type="button" variant="link" size="sm" onClick={() => setCheckAttempt((current) => current + 1)}>
            Retry
          </Button>
        </div>
      ) : null}
      {availability && !availability.resourceAvailable ? (
        <div role="alert" className="bg-status-rejected-bg text-status-rejected mt-4 flex gap-2 rounded-lg p-3 text-[13px] leading-5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This resource is not currently accepting requests.
        </div>
      ) : null}
      {availability?.hardConflict ? (
        <div role="alert" className="bg-status-rejected-bg text-status-rejected mt-4 flex gap-2 rounded-lg p-3 text-[13px] leading-5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This time is reserved. Choose another slot or check the waiting list below.
        </div>
      ) : null}
      {availability && !availability.hardConflict && availability.resourceAvailable ? (
        <div role="status" className="bg-status-approved-bg text-status-approved mt-4 flex gap-2 rounded-lg p-3 text-[13px] leading-5">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This time is available.
        </div>
      ) : null}
      {availability?.softConflict ? (
        <div role="status" className="bg-status-pending-bg text-status-pending mt-4 flex gap-2 rounded-lg p-3 text-[13px] leading-5">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Another request is pending for this time. The owner will resolve the overlap.
        </div>
      ) : null}
      {availability?.alreadyOnWaitingList ? (
        <div role="status" className="bg-status-pending-bg text-status-pending mt-4 rounded-lg p-3 text-[13px] leading-5">
          {availability.hardConflict ? 'You are already on the waiting list.' : 'A slot has opened. Submit your request to book it.'}{' '}
          <Link href={bookingsHref} className="font-medium underline">My bookings</Link>
        </div>
      ) : null}

      {touched && errors.length ? (
        <ul role="alert" className="text-status-rejected mt-4 list-disc space-y-1 pl-5 text-[13px]">
          {errors.map((er) => (
            <li key={er}>{er}</li>
          ))}
        </ul>
      ) : null}

      <div className="border-line-muted mt-5 flex items-center justify-between border-t pt-4 text-sm">
        <span className="text-ink-muted">{duration} h · Estimated cost</span>
        <span className="font-semibold">{cost === 0 ? 'No charge' : `£${cost.toFixed(2)}`}</span>
      </div>

      {availability?.canJoinWaitingList ? (
        <ProgressButton
          type="button"
          size="lg"
          className="mt-3 w-full"
          pending={isJoiningWaitlist}
          pendingLabel="Joining waiting list…"
          disabled={unavailable || !timeRange || busy}
          onClick={onJoinWaitingList}
        >
          Join waiting list
        </ProgressButton>
      ) : (
        <ProgressButton
          type="submit"
          size="lg"
          className="mt-4 w-full"
          pending={isSubmitting || checking}
          pendingLabel={checking ? 'Checking availability…' : 'Submitting…'}
          disabled={unavailable || busy || !!availabilityError || availability?.hardConflict || availability?.resourceAvailable === false}
        >
          {availability?.hardConflict
            ? 'Choose another time'
            : resource.approval === 'Automatic confirmation'
              ? 'Confirm booking'
              : 'Submit request'}
        </ProgressButton>
      )}
    </form>
  )
}
