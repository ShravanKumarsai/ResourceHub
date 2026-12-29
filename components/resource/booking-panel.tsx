'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useSearchParams } from 'next/navigation'
import { useChoicePreview } from './choice-preview'
import { useSchedule } from './week-schedule'
import { SlotCalendar, type Selection } from './booking-panel-calendar'
import { ProgressButton } from '@/components/app/action-progress'
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { toast } from 'sonner'
import { getBookingAvailability, joinWaitingListRequest, submitBookingRequest } from '@/app/bookings/actions'
import { BookingStatusBadge } from '@/components/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { createClient } from '@/lib/supabase/client'
import { formatINR, formatDate, formatDateTime, formatPrice } from '@/lib/format'
import { kindLabels, withinAccessDates, type Quote } from '@/lib/resources/campus'
import type { Resource } from '@/lib/types'

export function BookingPanel({ resource, bookingsHref, quote }: { resource: Resource; bookingsHref: string; quote: Quote }) {
  const { choice, setEnabled, refresh } = useSchedule()
  const params = useSearchParams()
  const [slot, setSlot] = useState<Selection | null>(null)
  const replaces = params.get('replace') || undefined
  const { date = '', start = '', end = '', zone = '' } = slot ?? {}
  const [weeks,setWeeks]=useState(1)
  const [party,setParty]=useState(1)
  const [source, setSource] = useState<{ id: string; protected: boolean; start: string; name: string } | null>()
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
  const idempotencyRequest = useRef<{ fingerprint: string; key: string; extraWeeks: string[] } | null>(null)

  useEffect(() => {
    if (!replaces) return
    let active = true
    setSource(undefined)
    setPurpose('')
    setAck(false)
    async function load(id: string) {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error()
      const { data } = await supabase.from('bookings')
        .select('id, resource_id, status, starts_at, purpose, disrupted_at, replaces_booking_id, resources(name)')
        .eq('id', id).eq('requester_user_id', user.id).in('status', ['approved','pending'])
        .maybeSingle()
      if (!active) return
      if (!data || (data.status === 'pending' && data.replaces_booking_id)
        || (!data.disrupted_at && (data.resource_id !== resource.id || Date.parse(data.starts_at) <= Date.now()))) {
        setSource(null)
        return
      }
      setSource({ id, start: data.starts_at, name: (data.resources as { name?: string } | null)?.name ?? 'Original session',
        protected: data.status === 'approved' })
      setPurpose(data.purpose)
    }
    void load(replaces).catch(() => { if (active) setSource(null) })
    return () => { active = false }
  }, [replaces, resource.id])

  const campus = params.get('campus')
  const campusMismatch = !!campus && !!resource.institutionId && campus !== resource.institutionId
  const unavailable = campusMismatch || resource.availability === 'unavailable' || (!!replaces && source?.id !== replaces)
  const timeRange = slot?.range ?? null
  const duration = timeRange ? (Date.parse(timeRange.endsAt) - Date.parse(timeRange.startsAt)) / 3600000 : 0

  const availability = checked?.range === timeRange ? checked.result : null
  const checking = Boolean(timeRange && !unavailable && !availability && !availabilityError)
  const busy = isSubmitting || isJoiningWaitlist

  useEffect(() => {
    setEnabled(!busy && !submitted && !unavailable)
    return () => setEnabled(false)
  }, [busy, submitted, unavailable, setEnabled])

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

  const sessions = timeRange ? Array.from({length: weeks}, (_, index) => ({
    start: new Date(Date.parse(timeRange.startsAt) + index * 604800000).toISOString(),
    end: new Date(Date.parse(timeRange.endsAt) + index * 604800000).toISOString(),
  })) : []
  const preview = useChoicePreview(resource.id, sessions)
  const outsideAccess = sessions.some(session => !withinAccessDates(session, quote))
  const blocked = preview?.some(item => item.repair || item.state !== 'Likely open' ||
    (!item.cleared && resource.approval === 'Automatic confirmation'))
  const errors: string[] = []
  if (blocked) errors.push('Review the affected session and choose another time or complete clearance.')
  if (!date) errors.push('Choose a date for your session.')
  if (duration <= 0) errors.push('The end time must be after the start time.')
  else if (duration > resource.maxDurationHours)
    errors.push(`Sessions are limited to ${resource.maxDurationHours} hours for this resource.`)
  if (party>1 && purpose.trim().length>4950) errors.push('Group requests allow up to 4,950 characters.')
  if (purpose.trim().length < 15) errors.push('Describe your purpose in at least 15 characters.')
  if (!ack) errors.push('Confirm that you meet the eligibility and training requirements.')

  const cost = Math.max(duration, 0) * resource.hourlyRate * weeks

  async function onJoinWaitingList() {
    if (busy || !timeRange || unavailable || outsideAccess || !availability?.canJoinWaitingList || availability.alreadyOnWaitingList) {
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
    if (busy || errors.length || outsideAccess || unavailable || !timeRange || !availability?.resourceAvailable || availability.hardConflict) return

    setIsSubmitting(true)
    try {
      const request = {
        resourceId: resource.id,
        startsAt: timeRange.startsAt,
        endsAt: timeRange.endsAt,
        purpose: party>1 ? '[Group request for '+party+' people] '+purpose.trim() : purpose.trim(),
        replaces,
      }
      const fingerprint = JSON.stringify([request,weeks])
      let requestKey = idempotencyRequest.current
      if (requestKey?.fingerprint !== fingerprint) {
        requestKey = { fingerprint, key: crypto.randomUUID(), extraWeeks: Array.from({length:weeks-1},()=>crypto.randomUUID()) }
        idempotencyRequest.current = requestKey
      }

      const result = await submitBookingRequest({
        ...request,
        idempotencyKey: requestKey.key,
        extraWeeks: requestKey.extraWeeks,
      })
      if (result.error !== undefined) {
        setCheckAttempt((current) => current + 1)
        toast.error(result.error)
        return
      }
      idempotencyRequest.current = null
      refresh()
      setSubmitted({ id: result.bookingId, status: result.status })
      toast.success(result.status === 'approved' ? 'Booking confirmed' : 'Request submitted')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not submit this booking. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (replaces && unavailable && !submitted && resource.availability !== 'unavailable') {
    return <div id="booking" className="surface-panel p-5 text-sm" role="status">
      {source === null ? <>This booking cannot be changed here. <Link className="underline" href={bookingsHref}>Check My bookings</Link></> : 'Checking your original booking…'}
    </div>
  }

  if (submitted) {
    return (
      <div className="surface-panel p-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 duration-200" role="status">
        <div className="flex size-10 items-center justify-center rounded-full bg-navy text-emphasis motion-safe:animate-in motion-safe:zoom-in-75 duration-200">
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
        {replaces && source?.protected && submitted.status === 'pending' && <p className="mt-3 text-sm">Your original booking stays in place until this replacement is approved.</p>}
        {replaces && submitted.status === 'approved' && <p className="mt-3 text-sm">Your original booking has been released.</p>}
        {weeks>1 && <p className="mt-3 text-sm">{weeks} weekly sessions submitted. The series ID is the first reference below. View or cancel individual weeks in My bookings.</p>}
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
              {start} – {end} {zone === 'Asia/Kolkata' ? 'IST' : zone}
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
          {!replaces && <Button variant="outline" size="lg" onClick={() => {
            setSlot(null)
            setPurpose('')
            setWeeks(1)
            setParty(1)
            setAck(false)
            setTouched(false)
            setSubmitted(null)
          }}>
            Make another request
          </Button>}
        </div>
      </div>
    )
  }

  return (
    <form id="booking" aria-label="Booking request" tabIndex={-1} onSubmit={onSubmit} noValidate className="surface-panel scroll-mt-24 p-4 sm:p-5">
      <div className="-mx-4 -mt-4 rounded-t-xl bg-navy px-4 py-4 sm:-mx-5 sm:-mt-5 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-base font-semibold text-white">Request a booking</h2>
          <span className="text-sm font-semibold text-emphasis">{formatPrice(resource.hourlyRate)}</span>
        </div>
        <p className="mt-1 text-[13px] text-white/80">{resource.approval} · up to {resource.maxDurationHours} hours</p>
      </div>

      {quote.kind && <p className="mt-3 text-sm text-ink-muted">
        {kindLabels[quote.kind]} access{quote.valid_from && ' from ' + formatDate(quote.valid_from)}{quote.valid_until && ' through ' + formatDate(quote.valid_until) + ' IST'}
      </p>}
      {unavailable ? (
        <div className="bg-status-rejected-bg text-status-rejected mt-4 flex gap-2 rounded-lg p-3 text-[13px] leading-5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {campusMismatch ? 'This booking link belongs to another campus. Choose the resource from your campus catalogue.' : 'This resource is currently unavailable for new requests.'}
        </div>
      ) : null}
      {replaces && (
        <p className="bg-status-pending-bg text-status-pending mt-4 rounded-lg p-3 text-sm">
          {source && <strong className="mb-1 block">{source.name} · {formatDateTime(source.start)}</strong>}
          {source?.protected
            ? 'Your original booking stays in place until the replacement is confirmed.'
            : 'Submitting withdraws your pending request. A new request may need approval.'}{' '}
          <Link className="underline" href={bookingsHref}>Keep original</Link>
        </p>
      )}

      <fieldset disabled={busy || unavailable} className="mt-5 min-w-0 space-y-4">
        {!unavailable && <SlotCalendar key={choice?.id} choice={choice} resource={resource.id} maxHours={resource.maxDurationHours} onChange={setSlot} />}
        {outsideAccess && <p className="text-sm text-status-rejected" role="alert">Choose dates inside your approved access period for every session.</p>}
        {!replaces && !availability?.hardConflict && <label className="grid gap-2 text-sm">
          Repeat
          <select className="h-11 rounded-lg border border-line bg-white px-3" value={weeks} onChange={e=>setWeeks(Number(e.target.value))}>
            <option value="1">Once</option>
            <option value="2">Weekly · 2 sessions</option>
            <option value="3">Weekly · 3 sessions</option>
          </select>
          {weeks>1 && <span className="text-xs leading-5 text-ink-muted">Availability above covers the first session. All {weeks} weeks are checked together at the lab’s local time. If any week fails, none are booked.</span>}
        </label>}
        {resource.approval==='Owner approval' && <label className="grid gap-2 text-sm">People attending
          <select className="h-11 rounded-lg border border-line bg-white px-3" value={party} onChange={e=>setParty(Number(e.target.value))}>
            {Array.from({length:10},(_,i)=><option value={i+1} key={i}>{i+1}</option>)}
          </select>
          {party>1 && <span className="text-xs leading-5 text-ink-muted">The manager must confirm capacity. This request grants no additional accounts access or training clearance.</span>}
        </label>}
        {!!sessions.length && <div aria-live="polite" className="grid gap-2 rounded-lg bg-canvas p-3 text-sm">
          <strong>Session eligibility · IST</strong>
          {sessions.map((session,index) => {
            const item = preview?.find(candidate => candidate.slot === index + 1)
            return <div key={session.start} className="border-t border-line pt-2">
              <p>{formatDateTime(session.start)} · {formatINR(duration * resource.hourlyRate)}</p>
              <p>{resource.approval} · {item ? item.repair ? 'Under maintenance' : item.state : preview === undefined ? 'Checking…' : 'Preview unavailable'}</p>
              {item && <p>{item.cleared ? 'Training requirements met through session end' : <a className="underline" href="#training">Review training or renew clearance</a>}
                {item.expiry && ` · Valid until ${formatDateTime(item.expiry)}`}</p>}
            </div>
          })}
        </div>}
        <div>
          <label htmlFor="bk-purpose" className="mb-1.5 block text-[13px] font-medium">
            Purpose of use
          </label>
          <Textarea
            id="bk-purpose"
            maxLength={party>1?4950:5000}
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

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-3 text-sm tabular-nums">
        <span className="text-ink-muted">{duration * weeks} h · Estimated cost</span>
        <span className="font-semibold">{cost === 0 ? 'No charge' : formatINR(cost)}</span>
      </div>

      {availability?.canJoinWaitingList ? (
        <ProgressButton
          type="button"
          size="lg"
          className="mt-3 w-full"
          pending={isJoiningWaitlist}
          pendingLabel="Joining waiting list…"
          disabled={unavailable || !timeRange || busy || outsideAccess}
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
          disabled={!timeRange || unavailable || busy || outsideAccess || blocked || !!availabilityError || availability?.hardConflict || availability?.resourceAvailable === false}
        >
          {replaces
            ? (source?.protected && resource.approval === 'Owner approval' ? 'Request replacement' : 'Replace booking')
            : availability?.hardConflict
            ? 'Choose another time'
            : resource.approval === 'Automatic confirmation'
              ? 'Confirm booking'
              : 'Submit request'}
        </ProgressButton>
      )}
    </form>
  )
}
