'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/page-header'
import { createClient } from '@/lib/supabase/client'
import { indiaTime } from '@/lib/format'
import type { Json } from '@/lib/supabase/database.types'
import { selectionTransition } from '@/lib/ui/selection-transition'

type Equipment = { id: string; name: string; university: string; campus: string; location: string; repair: boolean }
type WindowPrefs = { day: string; from: string; until: string; duration: number; travel: number }
type Plan = { id: string; label: string; resources: string[]; watch: WindowPrefs | null; sent: string | null }
export type Inventory = { equipment: Equipment[]; plans: Plan[] }
type Slot = { starts: string; ends: string; quotes: { resource: string; rate: number; approval: string; kind: string }[] }

const field = 'mt-1 block w-full min-w-0 rounded-xl border border-input bg-white px-3 py-2 text-base min-h-11'
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
function offset(day: string, n: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}
function Calendar({ day, today, onChange }: { day: string; today: string; onChange: (d: string) => void }) {
  const [view, setView] = useState('Week')
  const start = useRef<number | null>(null)
  const month = day.slice(0, 7) + '-01'
  const first = view === 'Month' ? month : view === 'Day' ? day : offset(day, -new Date(day).getUTCDay())
  const nextMonth = offset(month, 32).slice(0, 7) + '-01'
  const count = view === 'Month' ? new Date(offset(nextMonth, -1)).getUTCDate() : view === 'Week' ? 7 : 1
  const limit = offset(today, 365)
  function move(direction: number) {
    const date = view === 'Month' ? direction === 1 ? nextMonth : offset(month, -1) : offset(day, direction * count)
    selectionTransition(() => onChange(date < today ? today : date > limit ? limit : date))
  }
  return <div className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button type="button" variant="outline" onClick={() => move(-1)} disabled={day === today}>Previous</Button>
      <select aria-label="Calendar view" className="min-h-11" value={view} onChange={e => setView(e.target.value)}>
        {['Day','Week','Month'].map(v => <option key={v}>{v}</option>)}
      </select>
      <Button type="button" variant="outline" onClick={() => move(1)} disabled={day === limit}>Next</Button>
    </div>
    <div className="touch-pan-y" onPointerDown={e => { start.current = e.clientX }}
      onPointerCancel={() => { start.current = null }}
      onPointerUp={e => {
        if (start.current !== null && Math.abs(start.current-e.clientX) > 70) move(start.current>e.clientX ? 1 : -1)
        start.current = null
      }}>
      <div className="mb-2 text-center text-sm font-semibold" aria-live="polite">{new Date(day).toLocaleDateString('en-IN', { timeZone:'UTC', month:'long', year:'numeric' })}</div>
      <div className={count === 1 ? 'grid' : 'grid grid-cols-7 gap-y-1'}>
        {count > 1 && ['Su','Mo','Tu','We','Th','Fr','Sa'].map(s => <span key={s} className="text-center text-xs text-ink-muted">{s}</span>)}
        {view === 'Month' && Array.from({ length: new Date(month).getUTCDay() }, (_,i) => <span key={i} />)}
        {Array.from({length:count}, (_,i) => {
          const d = offset(first,i)
          return <button type="button" key={d} aria-label={d} disabled={d<today || d>limit} aria-pressed={day===d}
            className="min-h-11 min-w-0 rounded-xl tabular-nums hover:bg-surface disabled:opacity-40 aria-pressed:bg-navy aria-pressed:text-emphasis"
            onClick={() => onChange(d)}>{d.slice(-2)}</button>
        })}
      </div>
    </div>
    <label>Session date<input type="date" className={field} min={today} max={limit} value={day}
      onChange={e => { if (e.target.value && e.target.validity.valid) onChange(e.target.value) }} /></label>
  </div>
}

export function Planner({ initial, today }: { initial: Inventory; today: string }) {
  const [inventory, setInventory] = useState(initial)
  const [ids, setIds] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [step, setStep] = useState(0)
  const [label, setLabel] = useState('')
  const [prefs, setPrefs] = useState<WindowPrefs>({ day:offset(today,1), from:'09:00',until:'17:00',duration:60,travel:0 })
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [slot, setSlot] = useState<Slot>()
  const [purpose, setPurpose] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const requestId = useRef('')
  const selected = inventory.equipment.filter(r => ids.includes(r.id))
  const ready = selected.length > 0 && selected.length === ids.length
  function change(patch: Partial<WindowPrefs>) {
    setPrefs(old => ({ ...old, ...patch }))
    setSlots(null)
    setSlot(undefined)
    setMessage('')
  }
  function usePlan(plan: Plan) {
    setIds(plan.resources)
    setFilter('')
    change(plan.watch || {})
    if (plan.resources.some(id => !inventory.equipment.find(r => r.id===id))) {
      setIds([])
      setMessage('This plan includes a listing that is no longer available. Choose a new selection.')
    }
  }
  async function perform(action: 'save'|'watch'|'find'|'submit'|'remove', id?: string) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const client = createClient()
      const { data, error } = await client.rpc('session_planner', {
        p_action:action, p_data:{ resources:ids, label:label.trim(), window:prefs, id,
          ...(action === 'submit' ? { purpose, slot, key:requestId.current } : {}) } as Json,
      })
      if (error || !data) {
        setMessage(error?.code==='23505' ? 'Choose a different plan name.' :
          action==='submit' ? 'Could not confirm this session. Check My bookings and campus limits, then refresh the openings.' :
          'Check your campus, time window, saved plan limit and connection, then try again.')
        return
      }
      if (action === 'find') setSlots(data as unknown as Slot[])
      else if (action === 'submit') setDone(true)
      else {
        setLabel('')
        const refreshed = await client.rpc('session_planner', { p_action:'mine', p_data:{} })
        if (refreshed.data) setInventory(refreshed.data as unknown as Inventory)
        setMessage(!refreshed.data ? 'Saved. Reload to refresh your list.' : action==='remove' ? 'Removed.' : action==='watch' ? 'Alert saved. Check your inbox for openings.' : 'Bundle saved.')
      }
    } catch { setMessage('Connection lost. Check your bookings before retrying.') }
    finally { setBusy(false) }
  }
  if (done) return <SectionCard title="Session submitted"><p>Each instrument follows its own approval process.</p>
    <a className="inline-block py-4 text-link underline" href="/student/bookings">Check My bookings</a></SectionCard>

  return <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
    <div className="min-w-0 space-y-4">
      <ol className="flex gap-2 text-sm">{['Equipment','Time','Review'].map((s,i) =>
        <li key={s} aria-current={i===step ? 'step' : undefined} className="flex-1 rounded-lg border-b-2 p-2 text-center aria-current:border-action aria-current:bg-navy aria-current:text-white">{s}</li>)}</ol>
      <SectionCard title={['Select equipment','Find a shared time','Review session'][step]}>
        <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm">
          {step===0 && <>
            <label>Filter equipment<input className={field} type="search" value={filter} onChange={e=>setFilter(e.target.value)} /></label>
            <div className="max-h-80 divide-y overflow-y-auto">
              {inventory.equipment.filter(r => [r.name,r.location,r.university].join(' ').toLowerCase().includes(filter.trim().toLowerCase())).map(r =>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2 has-disabled:opacity-60" key={r.id}>
                  <input type="checkbox" checked={ids.includes(r.id)} className="size-5 shrink-0 accent-link"
                    disabled={!ids.includes(r.id) && (ids.length>=4 || !!selected.length && r.campus!==selected[0].campus)}
                    onChange={e=>{setIds(e.target.checked ? [...ids,r.id] : ids.filter(i=>i!==r.id)); change({})}} />
                  <span className="min-w-0 wrap-anywhere">{r.name}<small className="block text-ink-muted">{r.university} · {r.location}{r.repair && ' · Maintenance'}</small></span>
                </label>)}
              {!inventory.equipment.length && <a className="text-link underline" href="/access">Check your campus access</a>}
            </div>
            <Button disabled={!ready} onClick={()=>{setStep(1);setMessage('')}}>Choose a time</Button>
            <label>Bundle name<input className={field} maxLength={60} value={label} onChange={e=>setLabel(e.target.value)} /></label>
            <Button variant="outline" disabled={!ready || !label.trim()} onClick={()=>perform('save')}>Save bundle</Button>
          </>}
          {step===1 && <>
            <Calendar today={today} day={prefs.day} onChange={day=>change({day})} />
            <div className="grid grid-cols-2 gap-3">
              {(['from','until'] as const).map(key=><label key={key} className="min-w-0">{key==='from'?'Earliest start':'Finish by'}
                <input type="time" className={field} value={prefs[key]} step={900} onChange={e=>change({[key]:e.target.value})}/></label>)}
              <label>Minutes<input className={field} type="number" min={15} step={15} max={720} value={prefs.duration} onChange={e=>change({duration:+e.target.value})}/></label>
              <label>Travel gap (min)<input className={field} type="number" min={0} max={240} value={prefs.travel} onChange={e=>change({travel:+e.target.value})}/></label>
            </div>
            <Button onClick={()=>perform('find')}>Find a slot</Button>
            {slots && <h3 className="font-semibold">{slots.length ? 'Shared openings' : 'No shared times'}</h3>}
            {slots && slots.length>0 && <div className="grid gap-2 sm:grid-cols-2">{slots.map(s =>
              <Button key={s.starts} variant="outline" onClick={()=>{requestId.current=crypto.randomUUID();setSlot(s);setStep(2)}}>{indiaTime(s.starts)} to {indiaTime(s.ends)} IST</Button>)}</div>}
            {slots?.length===0 && <>
              <p>Check access, training and opening hours. We can notify you if a shared time opens on this date.</p>
              <label>Alert name<input className={field} maxLength={60} value={label} onChange={e=>setLabel(e.target.value)} /></label>
              <Button disabled={!label.trim()} onClick={()=>perform('watch')}>Watch this window</Button>
            </>}
          </>}
          {step===2 && slot && <>
            <p className="font-medium">{prefs.day} · {indiaTime(slot.starts)} to {indiaTime(slot.ends)} IST</p>
            {slot.quotes.map(q=><p key={q.resource}>{selected.find(r=>r.id===q.resource)?.name} · {currency.format(q.rate*prefs.duration/60)} · {q.approval==='automatic'?'Automatic':'Manager approval'}</p>)}
            <p>All requests are submitted together. Each decision and return is independent. Your university’s active and concurrent limits apply.</p>
            <label>Purpose (at least 15 characters)<textarea className={field} value={purpose} maxLength={5000} onChange={e=>setPurpose(e.target.value)} /></label>
            <Button disabled={purpose.trim().length<15} onClick={()=>perform('submit')}>Submit session</Button>
          </>}
          {step>0 && <Button variant="outline" onClick={()=>{setStep(step-1);setMessage('')}}>Back</Button>}
        </fieldset>
        <p className="mt-3 text-sm" role="status">{busy ? 'Working…' : message}</p>
      </SectionCard>
    </div>
    <aside className="min-w-0 space-y-3 wrap-anywhere">
      <SectionCard title="Selected">{selected.map(r=><p key={r.id} className="py-1 text-sm">{r.name}</p>)}{!selected.length && <p>Choose up to four instruments.</p>}</SectionCard>
      {step===0 && inventory.plans.length>0 && <SectionCard title="Saved plans">
        {inventory.plans.map(p=><div key={p.id} className="flex flex-wrap items-center gap-2 border-b py-2">
          <button disabled={busy} className="min-h-11 flex-1 text-left text-link underline" onClick={()=>usePlan(p)}>{p.label}{p.watch && ' · '+p.watch.day+(p.sent?' · Sent':p.watch.day<today?' · Expired':' · Watching')}</button>
          <Button disabled={busy} variant="ghost" aria-label={'Remove '+p.label} onClick={()=>perform('remove',p.id)}>Remove</Button>
        </div>)}
      </SectionCard>}
    </aside>
  </div>
}
