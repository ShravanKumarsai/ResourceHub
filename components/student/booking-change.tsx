'use client'

import { useEffect, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, CalendarClock, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { durationHours, formatDate, formatPrice, indiaDate, indiaTime } from '@/lib/format'
import { useChoicePreview } from '@/components/resource/choice-preview'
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
  if (!rows.length) return <p className="rounded-lg bg-canvas p-4">No other bookable resources at your institution right now. Keep your booking and check your access before the session.</p>
  const filtered = rows.filter(r => [r.name, r.category, r.location].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <p>Similar resources at your institution appear first. Review the equipment, cost and requirements before switching.</p>
    {rows.length > 4 && <Input type="search" aria-label="Filter alternatives" placeholder="Name, category or location" value={search} onChange={e => setSearch(e.target.value)} />}
    {!filtered.length && <p role="status">No matching alternatives.</p>}
    <ul className="grid gap-3 motion-safe:animate-in motion-safe:fade-in duration-150">
      {filtered.map(r => (
        <li key={r.resource_id} className="min-w-0 rounded-xl border border-line p-3 transition-colors focus-within:border-link hover:border-action">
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

export function repairChoices(booking: Booking) {
  if (!booking.preferredStart || !booking.preferredEnd) return []
  return [{ start: booking.preferredStart, end: booking.preferredEnd }, ...(booking.backups ?? [])]
    .map(({ start, end }) => ({
      date: indiaDate(start), start: indiaTime(start), end: indiaTime(end), timestamp: Date.parse(start),
    }))
}

type Choice = { id: number; date: string; start: string; end: string }
const maxChoices = 3

function PreferredTime({ booking, saved }: { booking: Booking; saved: () => void }) {
  const [choices, setChoices] = useState<Choice[]>(() => {
    const future = repairChoices(booking)
    return future.length ? future.map((c, id) => ({ ...c, id })) : [{
      id: 0, date: dayAfter(booking.date > indiaDate() ? booking.date : indiaDate(), 1),
      start: booking.start, end: booking.end,
    }]
  })
  const [announcement, setAnnouncement] = useState('')
  const [days, setDays] = useState<Record<string, Slots>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const approved = booking.status === 'approved' && booking.resourceRate != null
  const [automatic, setAutomatic] = useState(approved && (!booking.preferredStart || !!booking.autoMove))
  const missing = [...new Set(choices.map(c => c.date).filter(date => date && !days[date]))].sort().join(',')

  useEffect(() => {
    if (!missing) return
    const controller = new AbortController()
    const client = createClient()
    void Promise.all(missing.split(',').map(async date => {
      const { data } = await client.rpc('resource_day_slots', { p_resource_id: booking.resourceId, p_day: date })
        .abortSignal(controller.signal)
      return [date, (data ?? []).filter(s => s.state !== 'Past')] as const
    })).then(rows => {
      if (!controller.signal.aborted) setDays(previous => ({ ...previous, ...Object.fromEntries(rows) }))
    })
    return () => controller.abort()
  }, [missing, booking.resourceId])

  function change(next: Choice[]) {
    setChoices(next)
    setError('')
  }
  function add(offset = 1) {
    const last = choices[choices.length - 1]
    let date = dayAfter(last.date, offset)
    while (choices.some(c => c.date === date)) date = dayAfter(date, 1)
    change([...choices, { ...last, date, id: Math.max(...choices.map(c => c.id)) + 1 }])
  }
  function move(from: number, to: number) {
    const next = choices.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    change(next)
    setAnnouncement(`Choice ${from + 1} is now priority ${to + 1}.`)
  }

  const rows = choices.map(({ id, date, start, end }, i) => {
    const slots = days[date] ?? []
    const first = slots.find(s => s.label === start)
    const last = slots.find(s => s.end_label === end)
    const problem = !date ? 'Choose a date.'
      : Date.parse(`${date}T${start}:00+05:30`) <= Date.now() ? `Expired · ${start}–${end} IST. Choose a new time or remove it.`
      : days[date] && !slots.length ? 'No future times loaded. Check the date or try another day.'
      : days[date] && (!first || !last || start >= end) ? 'Choose a valid start and end on this day.'
      : choices.slice(0, i).some(c => c.date === date && c.start === start && c.end === end) ? 'You already chose this time.'
      : date === booking.date && start === booking.start && end === booking.end ? 'Choose a different time from your original booking.'
      : automatic && durationHours(start, end) > durationHours(booking.start, booking.end) ? 'Choose a session no longer than your approved duration.'
      : ''
    return { id, date, start, end, slots, first, last, problem }
  })
  const valid = rows.every(c => c.first && c.last && c.start < c.end && !c.problem)
  const preview = useChoicePreview(booking.resourceId, rows.filter(c => c.first && c.last).map(c => ({
    start: c.first!.starts_at, end: c.last!.ends_at,
  })))
  async function save(clear: boolean) {
    if (busy || (!clear && !valid)) return
    setBusy(true)
    setError('')
    try {
      const { error } = await createClient().rpc('set_ranked_repair_preferences', {
        p_booking_id: booking.id, p_automatic: !clear && automatic, p_rate: booking.resourceRate ?? null,
        p_starts: clear ? [] : rows.map(c => c.first!.starts_at),
        p_ends: clear ? [] : rows.map(c => c.last!.ends_at),
      })
      if (error) {
        setError(error.code === '23P01' ? 'All selected times conflict with existing bookings, holds or maintenance. Include at least one open time.'
          : error.code === 'P0001' ? 'The hourly rate changed. Refresh My bookings to review the new rate.'
          : error.code === '22023' ? 'Choose distinct future times within the session limit.'
          : 'The booking or repair status may have changed. Refresh My bookings to check.')
        return
      }
      toast.success(clear ? 'Preferences cleared' : automatic
        ? 'Priority move requested. We’ll notify you when repairs finish.'
        : 'Preferences saved. Confirm availability after repair.')
      saved()
    } catch {
      setError('Unable to confirm the save. Refresh My bookings before trying again.')
    } finally {
      setBusy(false)
    }
  }

  return <form className="grid min-w-0 grid-cols-1 gap-3" onSubmit={e => { e.preventDefault(); void save(false) }}>
    <div className="rounded-lg border border-line bg-canvas p-3 transition-colors has-checked:border-action has-checked:bg-teal-soft">
      {approved && <label className="flex min-h-10 items-start gap-2 font-semibold">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal" checked={automatic}
          disabled={busy} onChange={event => setAutomatic(event.target.checked)} aria-describedby="move-help" />
        Automatically move my booking after repair
      </label>}
      <p id="move-help" className="text-sm leading-5" aria-live="polite">
        {automatic
          ? <>Rank up to three times. We’ll check them in order and confirm only the first available one, even if repairs finish early. Your old slot stays until a move succeeds.
              <span className="mt-1 block font-medium">{formatPrice(booking.resourceRate!)} · Any increase requires your review.</span></>
          : 'Save up to three times for manual review. After repairs, choose one and submit the change yourself.'}
      </p>
    </div>
    <p>Current session · {durationHours(booking.start, booking.end)} h · {formatPrice(booking.resourceRate ?? 0)}</p>
    <p role="status" className="sr-only">{announcement}</p>
    {rows.map(({ id, date, start, end, first, last, slots, problem }, i) => {
      const rank = i + 1
      const candidate = first && last && preview?.find(item => item.slot === rows.slice(0,i+1).filter(c => c.first && c.last).length)
      const edit = (patch: Partial<Choice>) => change(choices.map(c => c.id === id ? { ...c, ...patch } : c))
      return <fieldset key={id} disabled={busy} className="min-w-0 rounded-xl border border-line px-3 pb-3 transition-colors focus-within:border-action motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 duration-150">
        <legend className="mb-2 rounded-md bg-navy px-2 py-1 text-xs font-semibold text-white">Choice {rank}</legend>
        {rows.length > 1 && <div className="mb-1 flex justify-end gap-1">
          <Button type="button" size="icon" className="size-11" variant="ghost" disabled={!i} aria-label={`Move choice ${rank} up`} onClick={() => move(i, i - 1)}><ArrowUp /></Button>
          <Button type="button" size="icon" className="size-11" variant="ghost" disabled={rank === rows.length} aria-label={`Move choice ${rank} down`} onClick={() => move(i, i + 1)}><ArrowDown /></Button>
          <Button type="button" size="icon" className="size-11" variant="ghost" aria-label={`Remove choice ${rank}`} onClick={() => change(choices.filter(c => c.id !== id))}><Trash2 /></Button>
        </div>}
        <label className="grid min-w-0 grid-cols-1 gap-1">Preferred date (IST)
          <Input required type="date" min={indiaDate()} value={date} onChange={e => edit({ date: e.target.value })} />
        </label>
        {date && !days[date] && <p role="status" className="mt-1 text-xs">Loading session times…</p>}
        {date && days[date] && !slots.length && <Button type="button" variant="link" onClick={() => setDays(previous => {
          const next = { ...previous }
          delete next[date]
          return next
        })}>Retry loading times</Button>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="min-w-0">Start
            <NativeSelect required className="min-h-11 px-1 text-sm" value={first ? start : ''} onChange={e => {
              const next = slots.find(slot => slot.label === e.target.value)
              const length = durationHours(booking.start, booking.end) * 3600000
              const match = next && slots.find(slot => Date.parse(slot.ends_at) === Date.parse(next.starts_at) + length)
              edit({ start: e.target.value, end: match?.end_label ?? next?.end_label ?? '' })
            }}>
              <option value="" disabled>Choose</option>
              {slots.map(s => <option key={s.label}>{s.label}</option>)}
            </NativeSelect>
          </label>
          <label className="min-w-0">End
            <NativeSelect required className="min-h-11 px-1 text-sm" value={last && start < end ? end : ''} onChange={e => edit({ end: e.target.value })}>
              <option value="" disabled>Choose</option>
              {slots.filter(s => s.end_label > start).map(s => <option key={s.end_label}>{s.end_label}</option>)}
            </NativeSelect>
          </label>
        </div>
        {!problem && first && last && <p role="status" className="mt-2 text-xs">
          {candidate ? candidate.state : preview === undefined ? 'Checking…' : 'Preview unavailable'} · {durationHours(start,end)} h · {formatPrice(booking.resourceRate ?? 0)}
          {candidate && !candidate.cleared && ' · Renew training clearance before this session.'}
        </p>}
        {problem && <p role="alert" className="mt-2 text-status-rejected">{problem}</p>}
      </fieldset>
    })}
    {rows.length < maxChoices && <Button type="button" variant="outline" disabled={busy || !valid} onClick={() => add()}><Plus />Add another time</Button>}
    {valid && rows.length < maxChoices && <Button type="button" variant="outline" disabled={busy} onClick={() => add(7)}>Same time next week</Button>}
    {valid && rows.length < maxChoices && <p className="text-xs text-ink-muted">Suggested backup · same time the following day. Add another time to review it.</p>}
    {automatic && <p className="text-xs text-ink-muted">Earlier confirmations go first, ahead of the waiting list. Times aren’t held during repair.</p>}
    {error && <p role="alert" className="text-status-rejected">{error}</p>}
    <Button type="submit" disabled={busy || !valid}>
      <CalendarClock aria-hidden />{busy ? 'Saving…' : automatic ? 'Request automatic move' : 'Save preferred time'}
    </Button>
    {booking.preferredStart && <Button type="button" disabled={busy} variant="outline" onClick={() => void save(true)}>Clear preferences</Button>}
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
      {booking.underRepair && <div role="group" aria-label="Change options" className="flex flex-wrap gap-2">
        <Button size="sm" variant={mode === 'time' ? 'default' : 'outline'} aria-pressed={mode === 'time'} onClick={() => setMode('time')}>After repair</Button>
        <Button size="sm" variant={mode === 'resource' ? 'default' : 'outline'} aria-pressed={mode === 'resource'} onClick={() => setMode('resource')}>Alternatives</Button>
      </div>}
      {mode === 'resource' ? <Alternatives booking={booking} /> : <PreferredTime booking={booking} saved={saved} />}
    </DialogContent>
  </Dialog>
}
