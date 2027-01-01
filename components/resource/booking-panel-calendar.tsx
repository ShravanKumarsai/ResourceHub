'use client'

import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database.types'
import { dayAfter } from '@/lib/resources/schedule'
import { parseUtcDate } from '@/app/bookings/schedule'

type Day = Database['public']['Functions']['resource_day_slots']['Returns']
export type Selection = {
  date: string
  start: string
  end: string
  zone: string
  range: { startsAt: string; endsAt: string }
}

function unavailable(slot: Day[number]) {
  return slot.state === 'Past' || slot.state === 'Maintenance'
}

export function SlotCalendar({ resource, maxHours, onChange, choice }: {
  choice?: { day: string; start: string; end?: string }
  resource: string
  maxHours: number
  onChange: (slot: Selection | null) => void
}) {
  const params = useSearchParams()
  const initial = choice?.day ?? params.get('date')
  const [date, setDate] = useState(initial && parseUtcDate(initial + 'T00:00:00Z') ? initial : '')
  const [day, setDay] = useState<Day>([])
  const anchor = useRef(-1)
  const [dragError, setDragError] = useState('')
  const [first, setFirst] = useState(-1)
  const [last, setLast] = useState(-1)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [changed, setChanged] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [today, setToday] = useState('')
  const chosenDate = date || day[0]?.day || ''
  const zone = day[0]?.zone
  const startHint = params.get('start')
  const endHint = params.get('end')

  function changeDate(next: string) {
    if (next === date) return
    onChange(null)
    setLoaded(false)
    setDragError('')
    setDay([])
    setDate(next)
  }

  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setLoaded(false)
    onChange(null)
    async function load() {
      try {
        const response = await createClient().rpc('resource_day_slots', {
          p_resource_id: resource, ...(date ? { p_day: date } : {}),
        }).abortSignal(controller.signal)
        if (controller.signal.aborted) return
        const rows = response.data
        if (response.error || !rows?.length) {
          setError(response.error?.code === '22023' ? 'Select a date between today and ten years from now.' : 'Could not load the schedule.')
          return
        }
        setToday(rows[0].today)
        const picked = choice && date === choice.day
        const hint = !choice && date && initial === date && startHint && endHint
        const next = picked
          ? rows.findIndex(row => Date.parse(row.starts_at) === Date.parse(choice.start) && row.state === 'Open')
          : hint
            ? rows.findIndex(row => row.label === startHint && !unavailable(row))
            : rows.findIndex(row => row.state === 'Open')
        const end = picked && choice.end ? rows.findIndex(row => Date.parse(row.ends_at) === Date.parse(choice.end!))
          : hint ? rows.findIndex((row, index) => index >= next && row.end_label === endHint) : next
        const valid = next >= 0 && end >= next && rows.slice(next, end + 1).every((row, index) =>
          (picked ? row.state === 'Open' : !unavailable(row)) &&
          (index === 0 || Date.parse(rows[next + index - 1].ends_at) === Date.parse(row.starts_at))) &&
          Date.parse(rows[end].ends_at) - Date.parse(rows[next].starts_at) <= maxHours * 3600000
        setChanged(Boolean((picked || hint) && !valid))
        setFirst(valid ? next : -1)
        setLast(valid ? end : -1)
        setDay(rows)
      } catch {
        if (!controller.signal.aborted) setError('Could not load the schedule.')
      } finally {
        if (!controller.signal.aborted) setLoaded(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [resource, date, attempt, initial, startHint, endHint, maxHours, onChange, choice])

  useEffect(() => {
    if (first < 0 || !day[first] || last < first || !day[last]) {
      onChange(null)
      return
    }
    const a = day[first], b = day[last]
    onChange({
      date: a.day, start: a.label, end: b.end_label, zone: a.zone,
      range: { startsAt: new Date(a.starts_at).toISOString(), endsAt: new Date(b.ends_at).toISOString() },
    })
  }, [first, last, day, onChange])

  function selectStart(index: number, end = index) {
    setChanged(false)
    setDragError('')
    if (index === first && end === last) return
    onChange(null)
    setFirst(index)
    setLast(end)
  }

  function optionsFrom(start: number) {
    const options: {label: string; index: number; minutes: number}[] = []
    if (start < 0 || !day[start]) return options
    for (let index = start; index < day.length; index++) {
      const row = day[index]
      if (unavailable(row) || (index > start && Date.parse(day[index - 1].ends_at) !== Date.parse(row.starts_at))) break
      const minutes = (Date.parse(row.ends_at) - Date.parse(day[start].starts_at)) / 60000
      if (minutes > maxHours * 60) break
      options.push({ label: row.end_label, index, minutes })
    }
    return options
  }

  function drop(index: number) {
    if (anchor.current < 0) return
    const start = Math.min(anchor.current, index)
    const end = Math.max(anchor.current, index)
    anchor.current = -1
    if (!optionsFrom(start).some(option => option.index === end) || day.slice(start, end + 1).some(row => row.state !== 'Open')) {
      setDragError('Drag across consecutive open times within the duration limit.')
      return
    }
    selectStart(start, end)
  }

  const resize = optionsFrom(first)
  const shortcuts = resize.filter(row => [30, 60, 90, 120].includes(row.minutes) &&
    day.slice(first, row.index + 1).every(slot => slot.state === 'Open'))
  return (
    <>
      <div>
        <label htmlFor="bk-date" className="mb-1.5 block text-[13px] font-medium">Date · {zone && zone !== 'Asia/Kolkata' ? zone : 'IST'}</label>
        <div className="flex min-w-0 items-center gap-1">
          <Button variant="outline" type="button" aria-label="Previous day" className="size-11" disabled={!chosenDate || chosenDate <= today}
            onClick={() => changeDate(dayAfter(chosenDate,-1))}><ArrowLeft /></Button>
          <Input id="bk-date" className="h-11 min-w-0 flex-1 px-1.5 text-sm" type="date" min={today} value={chosenDate} onChange={e => changeDate(e.target.value)} />
          <Button variant="outline" type="button" aria-label="Next day" className="size-11" disabled={!chosenDate}
            onClick={() => changeDate(dayAfter(chosenDate,1))}><ArrowRight /></Button>
        </div>
      </div>
      {!loaded ? <p role="status" className="text-ink-muted text-sm">Loading schedule…</p> : error ? (
        <div role="alert" className="text-status-rejected text-sm">
          {error}
          <Button type="button" variant="link" onClick={() => { setDay([]); setDate(''); setAttempt(v => v + 1) }}>Retry today</Button>
        </div>
      ) : (
        <>
          {changed && <p role="alert" className="text-status-pending text-sm">That start time is no longer open. Choose another time.</p>}
          <p className="text-xs text-ink-muted">Choose a start and duration, or drag across open times.</p>
          {dragError && <p role="alert" className="text-sm text-status-rejected">{dragError}</p>}
          <div role="group" aria-label="Choose a start time" className="grid max-h-56 grid-cols-[repeat(auto-fit,minmax(90px,1fr))] gap-1.5 overflow-y-auto p-1 motion-safe:animate-in motion-safe:fade-in duration-150">
            {day.map((row, index) => (
              <button key={row.starts_at} type="button" onClick={() => selectStart(index)} disabled={unavailable(row)}
                draggable={row.state === 'Open'}
                onDragStart={event => {
                  anchor.current = index
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', row.label)
                }}
                onDragOver={event => { if (anchor.current >= 0) event.preventDefault() }}
                onDrop={event => { event.preventDefault(); drop(index) }}
                onDragEnd={() => { anchor.current = -1 }}
                aria-pressed={index >= first && index <= last}
                className={'flex min-h-12 flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-sm font-semibold tabular-nums transition-colors motion-safe:enabled:active:scale-95 ' +
                  (index === first ? 'border-navy bg-navy text-white'
                    : index > first && index <= last ? 'border-teal bg-teal-soft text-teal'
                    : row.state === 'Maintenance' ? 'border-transparent bg-status-maintenance-bg text-status-maintenance'
                    : unavailable(row) ? 'border-line-muted bg-surface text-ink-muted'
                    : 'border-line hover:border-teal hover:bg-teal-soft')}>
                {row.label}
                <span className={index === first ? 'text-xs font-medium text-emphasis' : 'text-xs font-normal'}>{row.state}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[13px] font-medium">Start
              <NativeSelect id="bk-start" value={first} onChange={e => selectStart(Number(e.target.value))}>
                <option value={-1} disabled>Select</option>
                {day.map((row,i) => <option key={i} value={i} disabled={unavailable(row)}>{row.label} · {row.state}</option>)}
              </NativeSelect>
            </label>
            <label className="text-[13px] font-medium">End
              <NativeSelect id="bk-end" value={last} disabled={first < 0} onChange={e => selectStart(first, Number(e.target.value))}>
                <option value={-1} disabled>Select</option>
                {resize.map(row => <option key={row.index} value={row.index}>{row.label} · {row.minutes} min</option>)}
              </NativeSelect>
            </label>
          </div>
          {shortcuts.length > 1 && <div role="group" aria-label="Quick duration" className="flex flex-wrap gap-1.5">
            {shortcuts.map(row => <button type="button" key={row.index} aria-pressed={row.index === last}
              className="min-h-11 flex-1 whitespace-nowrap rounded-lg border border-line px-2 text-sm tabular-nums transition-colors hover:border-navy aria-pressed:bg-navy aria-pressed:text-white motion-safe:active:scale-95"
              onClick={() => selectStart(first, row.index)}>{row.minutes} min</button>)}
          </div>}
          {first < 0 && <p className="text-ink-muted text-sm" role="status">Choose a start time above or try a different date.</p>}
          {day[first] && day[last] && (
            <p className="rounded-lg bg-teal-soft p-3 text-[13px] font-medium leading-5 tabular-nums" role="status">
              Selected · {new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).formatRange(new Date(day[first].starts_at),new Date(day[last].ends_at))} IST
            </p>
          )}
        </>
      )}
    </>
  )
}
