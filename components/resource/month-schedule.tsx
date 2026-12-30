'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { RouteLink as Link } from '@/components/ui/route-link'
import { createClient } from '@/lib/supabase/client'
import { formatDateTime, formatINR, formatPrice } from '@/lib/format'
import { scheduleDay } from '@/lib/resources/schedule'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Day = { day: string; open: number; taken: number }
type Rules = { turnaround: number; grace: number; pool: string | null; due: string | null }
type Unit = { id: string; key: string; name: string; rate: number; location: string; mode: string }
type Quote = { units: Unit[]; start: string; end: string }

function PoolRequest({ resource, pool, today, refresh }: { resource: string; pool: string; today: string; refresh: () => void }) {
  const [quote, setQuote] = useState<Quote>()
  const [quantity, setQuantity] = useState(1)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const router = useRouter()
  const units = quote?.units.slice(0, quantity) ?? []
  async function request(form: FormData) {
    setBusy(true)
    setMessage('')
    try {
      if (!quote) {
        const start = String(form.get('start')) + '+05:30'
        const end = String(form.get('end')) + '+05:30'
        const { data, error } = await createClient().rpc('lab_operations', { p_action: 'quote', p_data: { resource, start, end } })
        if (error || !Array.isArray(data)) return setMessage('Choose a future session within campus hours.')
        if (!data.length) return setMessage('No eligible units for these times. Check training, clearance dates and booking hours.')
        setQuantity(1)
        setQuote({ start, end, units: (data as Unit[]).map(unit => ({ ...unit, key: crypto.randomUUID() })) })
      } else {
        const { error } = await createClient().rpc('lab_operations', {
          p_action: 'reserve', p_data: { resource, start: quote.start, end: quote.end, items: units, purpose: String(form.get('purpose')) },
        })
        setQuote(undefined)
        refresh()
        if (error) return setMessage(error.message.includes('limit reached') ?
          'Your campus reservation limit was reached. Try fewer units.' :
          'Could not confirm the whole request. Check My bookings and review availability again.')
        setMessage('Request submitted. Each unit has its own approval and collection.')
        router.refresh()
      }
    } catch { setMessage('Connection interrupted. Check My bookings before trying again.') }
    finally { setBusy(false) }
  }
  return <details className="rounded-lg border px-3">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold wrap-anywhere">Request multiple units · {pool}</summary>
    <p className="text-ink-muted">Review up to ten eligible units, lowest price first. Campus booking limits apply. Match each asset tag with the manager at collection.</p>
    <form className="my-3 grid gap-3" onSubmit={e => { e.preventDefault(); void request(new FormData(e.currentTarget)) }}>
      {!quote ? <>
        <label>Start (IST)<Input required disabled={busy} type="datetime-local" name="start" min={today + 'T00:00'} /></label>
        <label>End (IST)<Input required disabled={busy} type="datetime-local" name="end" min={today + 'T00:00'} /></label>
        <Button disabled={busy} type="submit">Check units</Button>
      </> : <>
        <p>{formatDateTime(quote.start)} – {formatDateTime(quote.end)}</p>
        <label>Quantity
          <select className="block min-h-11 w-full rounded-lg border bg-white px-2" disabled={busy} value={quantity} onChange={e => setQuantity(Number(e.target.value))}>
            {quote.units.map((u, i) => <option key={u.id}>{i + 1}</option>)}
          </select>
        </label>
        <ol className="list-inside list-decimal">{units.map(u => <li className="py-1 wrap-anywhere" key={u.id}>
          {u.name} · {u.location} · {formatPrice(u.rate)} · {u.mode === 'automatic' ? 'Automatic' : 'Manager review'}
        </li>)}</ol>
        <p className="font-semibold">Estimated total · {formatINR(units.reduce((a,u) => a + u.rate, 0) * (Date.parse(quote.end) - Date.parse(quote.start)) / 3600000)}</p>
        <label>Purpose (15 characters minimum)<Input required name="purpose" minLength={15} maxLength={5000}/></label>
        <Button type="submit" disabled={busy}>Request {quantity} {quantity === 1 ? 'unit' : 'units'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setQuote(undefined)}>Change times</Button>
      </>}
    </form>
    <div role="status" className="mb-2">{message} {message && <Link className="underline" href="/student/bookings">My bookings</Link>}</div>
  </details>
}

export function MonthSchedule({ resource, first, today, limit, select, revision, refresh }: {
  resource: string; first: string; today: string; limit: string; select: (day: string) => void; revision: number; refresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(first.slice(0, 7))
  const [days, setDays] = useState<Day[]>()
  const [rules, setRules] = useState<Rules>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void createClient().rpc('lab_operations', { p_action: 'options', p_data: { resource } })
      .abortSignal(signal).then(({ data }) => { if (!signal.aborted && data) setRules(data as Rules) })
    return () => controller.abort()
  }, [resource, revision])
  useEffect(() => {
    if (!month || !open) return
    const controller = new AbortController()
    const { signal } = controller
    setDays(undefined)
    void createClient().rpc('lab_operations', { p_action: 'month', p_data: { resource, month: month + '-01' } })
      .abortSignal(signal).then(({ data }) => { if (!signal.aborted) setDays(Array.isArray(data) ? data as Day[] : []) })
    return () => controller.abort()
  }, [resource, revision, month, open])

  return <div className="mt-3 grid gap-2 text-sm">
    {rules && <p className="text-xs leading-5 text-ink-muted">Collect within {rules.grace} minutes or the manager can release your slot. Appeal within seven days.
      {rules.turnaround > 0 && ' Maintenance includes ' + rules.turnaround + ' minutes of setup between sessions.'}
      {rules.due && ' Cleared through ' + rules.due + ' IST.'}</p>}
    {rules?.pool && <PoolRequest resource={resource} pool={rules.pool} today={today} refresh={refresh} />}
    <Button variant="outline" aria-expanded={open} onClick={() => { setMonth(first.slice(0,7)); setOpen(!open) }}>
      {open ? 'Close month' : 'Month overview'}
    </Button>
    {open && <div className="space-y-2 rounded-lg bg-canvas p-2 motion-safe:animate-in motion-safe:fade-in">
      <Input type="month" value={month} aria-label="Schedule month" min={today.slice(0,7)} max={limit.slice(0,7)}
        onChange={e => setMonth(e.target.value)} />
      <p className="text-xs leading-5 text-ink-muted">+ Open windows · ● Confirmed bookings. Choose a date to see exact times.</p>
      {!month || !days?.length ? <p role="status">{!month ? 'Choose a month.' : days ? 'Could not load month. Try refreshing.' : 'Loading calendar…'}</p> :
        <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
          {['Su','Mo','Tu','We','Th','Fr','Sa'].map(label => <span key={label}>{label}</span>)}
          {days.map((d,i) => <button key={d.day} type="button" style={i === 0 ? { gridColumnStart: new Date(d.day + 'T00:00:00Z').getUTCDay()+1 } : undefined}
            aria-label={scheduleDay(d.day) + ', ' + d.open + ' open windows, ' + d.taken + ' confirmed bookings'}
            className={'grid min-h-12 place-content-center rounded-md hover:ring-1 hover:ring-action focus-visible:outline-2 ' +
              (d.open ? 'bg-status-approved-bg text-status-approved' : 'bg-surface text-ink-muted')}
            onClick={() => { select(d.day); setOpen(false) }}>
            <strong>{Number(d.day.slice(-2))}</strong><span className="text-[10px]">{d.open ? '+' + d.open : ''}{d.taken ? '●' + d.taken : ''}</span>
          </button>)}
        </div>}
    </div>}
  </div>
}
