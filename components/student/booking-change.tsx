'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, CalendarClock } from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { durationHours, formatDate, formatPrice, indiaDate, indiaTime } from '@/lib/format'
import { dayAfter } from '@/lib/resources/schedule'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database.types'
import type { Booking } from '@/lib/types'

type Functions = Database['public']['Functions']
type Alternative = Functions['repair_alternatives']['Returns'][number]
type Slots = Functions['resource_day_slots']['Returns']

export function moveLink(booking: Booking, target: string, slot?: {date: string; start: string; end: string}) {
  const query = new URLSearchParams({ replace: booking.id })
  if (slot) {
    query.set('date', slot.date)
    query.set('start', slot.start)
    query.set('end', slot.end)
  }
  return `/student/explore/${target}?${query}#booking`
}

function Alternatives({ booking }: { booking: Booking }) {
  const [rows, setRows] = useState<Alternative[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [search, setSearch] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    void createClient().rpc('repair_alternatives', { p_booking_id: booking.id })
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (controller.signal.aborted) return
        if (error) setFailed(true)
        else setRows(data ?? [])
      })
    return () => controller.abort()
  }, [booking.id, attempt])
  if (failed) return <div role="alert">Could not load alternatives. <Button variant="outline" onClick={() => retry(n => n + 1)}>Retry</Button></div>
  if (!rows) return <p role="status">Checking other resources…</p>
  if (!rows.length) return <p className="rounded-lg bg-canvas p-4">No other bookable resources at your institution right now. Keep your booking or save a preferred time for after repairs.</p>
  const filtered = rows.filter(r => [r.name, r.category, r.location].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <p>Similar resources at your institution appear first. Review the equipment, cost and requirements before switching.</p>
    {rows.length > 4 && <Input type="search" aria-label="Filter alternatives" placeholder="Name, category or location" value={search} onChange={e => setSearch(e.target.value)} />}
    {!filtered.length && <p role="status">No matching alternatives.</p>}
    <ul className="grid gap-3">
      {filtered.map(r => (
        <li key={r.resource_id} className="rounded-xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="font-semibold">{r.name}</h3>
            <span className="font-medium">{formatPrice(r.hourly_rate)}</span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">{r.category} · {r.location} · Up to {r.max_hours} h</p>
          <p className="mt-2 text-xs">{r.approval_mode === 'automatic' ? 'Automatic confirmation' : 'Manager approval'}{r.training_required && ' · Training required'}</p>
          <Link className={buttonVariants({ className: 'mt-3 w-full', variant: r.same_time ? 'default' : 'outline' })}
            href={moveLink(booking, r.resource_id, r.same_time ? booking : undefined)}>
            {r.same_time ? 'Review same time' : 'Choose a time'} <ArrowRight aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  </>
}

function PreferredTime({ booking, saved }: { booking: Booking; saved: () => void }) {
  const hasFuture = booking.preferredStart && Date.parse(booking.preferredStart) > Date.now()
  const [date, setDate] = useState(hasFuture ? indiaDate(booking.preferredStart!) : dayAfter(booking.date > indiaDate() ? booking.date : indiaDate(), 1))
  const [slots, setSlots] = useState<Slots>([])
  const [start, setStart] = useState(hasFuture ? indiaTime(booking.preferredStart!) : booking.start)
  const [end, setEnd] = useState(hasFuture ? indiaTime(booking.preferredEnd!) : booking.end)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const approved = booking.status === 'approved' && booking.resourceRate != null
  const [automatic, setAutomatic] = useState(approved && (!booking.preferredStart || !!booking.autoMove))

  useEffect(() => {
    const controller = new AbortController()
    setSlots([])
    setError('')
    if (!date) return
    void createClient().rpc('resource_day_slots', { p_resource_id: booking.resourceId, p_day: date })
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (controller.signal.aborted) return
        if (error || !data?.length) setError('Unable to load these hours. Check the date or choose another day.')
        else setSlots(data.filter(s => s.state !== 'Past'))
      })
    return () => controller.abort()
  }, [date, booking.resourceId])

  const first = slots.find(s => s.label === start && s.day === date)
  const last = slots.find(s => s.end_label === end && s.day === date)
  const tooLong = automatic && durationHours(start, end) > durationHours(booking.start, booking.end)
  async function save(clear: boolean) {
    if (busy || (!clear && (!first || !last || start >= end || tooLong))) return
    setBusy(true)
    setError('')
    try {
      const { error } = await createClient().rpc('set_repair_preference', {
        p_automatic: !clear && automatic, p_rate: booking.resourceRate ?? null,
        p_booking_id: booking.id, p_start: clear ? null : first!.starts_at, p_end: clear ? null : last!.ends_at,
      })
      if (error) {
        setError(error.code === '23P01' ? 'This time conflicts with a booking or service window. Choose another time.'
          : error.code === 'P0001' ? 'The hourly rate changed. Refresh My bookings to review the new rate.'
          : error.code === '22023' ? 'Choose a different future time within the session limit.'
          : 'The booking or repair status may have changed. Refresh My bookings to check.')
        return
      }
      toast.success(clear ? 'Preferred time cleared' : automatic
        ? 'Priority move requested. We’ll notify you when repairs finish.'
        : 'Time saved. Confirm availability after repair.')
      saved()
    } catch {
      setError('Unable to confirm the save. Refresh My bookings before trying again.')
    } finally {
      setBusy(false)
    }
  }
  return <form className="grid min-w-0 grid-cols-1 gap-4" onSubmit={e => { e.preventDefault(); void save(false) }}>
    <div className="rounded-lg bg-canvas p-3">
      {approved && <label className="flex min-h-10 items-start gap-2 font-semibold">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal" checked={automatic}
          disabled={busy} onChange={event => setAutomatic(event.target.checked)} aria-describedby="move-help" />
        Automatically move my booking after repair
      </label>}
      <p id="move-help" className="text-sm leading-5" aria-live="polite">
        {automatic
          ? <>We’ll try this exact time before waiting-list offers, in order of original confirmation. Success releases your old slot even if repairs finish early. Otherwise your booking stays unchanged.
              <span className="mt-1 block font-medium">{formatPrice(booking.resourceRate!)} · Any increase requires your review.</span></>
          : 'This saves a preference only. After repairs, review availability and submit the change yourself.'}
      </p>
    </div>
    <label className="grid min-w-0 gap-1">Preferred date (IST)
      <Input required type="date" min={indiaDate()} value={date} onChange={e => setDate(e.target.value)} disabled={busy} />
    </label>
    <div className="grid grid-cols-2 gap-3">
      <label>Start
        <NativeSelect value={first ? start : ''} onChange={e => setStart(e.target.value)} disabled={busy}>
          <option value="" disabled>Choose</option>
          {slots.map(s => <option key={s.label}>{s.label}</option>)}
        </NativeSelect>
      </label>
      <label>End
        <NativeSelect value={last && start < end ? end : ''} onChange={e => setEnd(e.target.value)} disabled={busy}>
          <option value="" disabled>Choose</option>
          {slots.filter(s => s.end_label > start).map(s => <option key={s.end_label}>{s.end_label}</option>)}
        </NativeSelect>
      </label>
    </div>
    {tooLong && <p role="alert" className="text-status-rejected">Choose a time within your approved duration or turn off automatic rescheduling to request a longer session.</p>}
    {error && <p role="alert" className="text-status-rejected">{error}</p>}
    <Button type="submit" disabled={busy || !first || !last || start >= end || tooLong}>
      <CalendarClock aria-hidden />{busy ? 'Saving…' : automatic ? 'Request automatic move' : 'Save preferred time'}
    </Button>
    {booking.preferredStart && <Button type="button" disabled={busy} variant="outline" onClick={() => void save(true)}>Clear preference</Button>}
  </form>
}

export function BookingChange({ booking, name, initial, close, saved }: {
  booking: Booking
  name: string
  initial: 'time' | 'resource'
  close: () => void
  saved: () => void
}) {
  const [mode, setMode] = useState(initial)
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent className="grid-cols-1 wrap-anywhere sm:max-w-lg">
      <DialogHeader className="pr-5">
        <DialogTitle>Change booking</DialogTitle>
        <DialogDescription>{name} · {formatDate(booking.date)}, {booking.start}–{booking.end} IST</DialogDescription>
      </DialogHeader>
      {booking.underRepair && <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={mode === 'time' ? 'default' : 'outline'} aria-pressed={mode === 'time'} onClick={() => setMode('time')}>After repair</Button>
        <Button size="sm" variant={mode === 'resource' ? 'default' : 'outline'} aria-pressed={mode === 'resource'} onClick={() => setMode('resource')}>Alternatives</Button>
      </div>}
      {mode === 'resource' ? <Alternatives booking={booking} /> : <PreferredTime booking={booking} saved={saved} />}
    </DialogContent>
  </Dialog>
}
