'use client'

import { MonthSchedule } from '@/components/resource/month-schedule'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, RefreshCw, CalendarCheck, PlusCircle, Wrench, Clock3, LockKeyhole, TicketCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database.types'
import { dayAfter, formatPeriod, scheduleDay, fittingWindows } from '@/lib/resources/schedule'

type Week = Database['public']['Functions']['resource_week_schedule']['Returns']
type Choice = { day: string; start: string; end?: string; id: number }

function usePlanner() {
  const [choice, choose] = useState<Choice>()
  const [enabled, setEnabled] = useState(false)
  const [revision, setRevision] = useState(0)
  return { choice, choose, enabled, setEnabled, revision, refresh: () => setRevision(n => n + 1) }
}

const Planner = createContext<ReturnType<typeof usePlanner> | null>(null)

export function ScheduleProvider({ children, className }: { children: ReactNode; className: string }) {
  const planner = usePlanner()
  return <Planner.Provider value={planner}><div className={className}>{children}</div></Planner.Provider>
}

export function useSchedule() {
  const planner = useContext(Planner)
  if (!planner) throw new Error('ScheduleProvider is missing')
  return planner
}

const tones = {
  Confirmed: 'bg-navy text-white',
  Open: 'bg-status-approved-bg text-status-approved',
  Pending: 'bg-status-pending-bg text-status-pending',
  Maintenance: 'bg-status-maintenance-bg text-status-maintenance',
  Held: 'bg-surface text-ink-muted',
  'Your offer': 'bg-status-info-bg text-status-info',
}

const stateIcons = {
  Confirmed: CalendarCheck, Open: PlusCircle, Pending: Clock3,
  Maintenance: Wrench, Held: LockKeyhole, 'Your offer': TicketCheck,
}

export function WeekSchedule({ resource, unavailable, initialWeek, maxHours }: { maxHours: number; resource: string; unavailable: boolean; initialWeek: Week }) {
  const { choose, enabled, revision, refresh } = useSchedule()
  const [start, setStart] = useState('')
  const [week, setWeek] = useState(initialWeek)
  const showingInitial = useRef(initialWeek.length > 0)
  const [loading, setLoading] = useState(!initialWeek.length)
  const [error, setError] = useState(false)
  const [today, setToday] = useState(initialWeek[0]?.today ?? '')
  const [minutes,setMinutes] = useState(60)
  const first = start || today
  const limit = today && dayAfter(today, 3650)
  const previous = first && dayAfter(first, -7)
  const next = first && dayAfter(first, 7)
  const zone = week[0]?.zone

  useEffect(() => {
    // Returning to the first week must refetch, just like a manual refresh.
    if (showingInitial.current && !start && !revision) return
    showingInitial.current = false
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    async function load() {
      try {
        const { data, error } = await createClient().rpc('resource_week_schedule', {
          p_resource_id: resource, ...(start ? { p_start: start } : {}),
        }).abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error || !data?.length) throw new Error('Schedule unavailable')
        setWeek(data)
        setToday(data[0].today)
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [resource, start, revision])

  function select(day: string, time: string, end?: string) {
    choose(last => ({ day, start: time, end, id: (last?.id ?? 0) + 1 }))
    const form = document.getElementById('booking')
    form?.focus({ preventScroll: true })
    form?.scrollIntoView({ block: 'start' })
  }

  const openings = useMemo(() => fittingWindows(week, minutes, maxHours), [week, minutes, maxHours])
  const soonest = openings[0]
  const confirmed = week.some(row => row.periods.some(p => p.state === 'Confirmed'))
  return (
    <section aria-labelledby="schedule-heading" className="surface-panel p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="schedule-heading" className="flex items-center gap-2 text-lg font-semibold">
          <CalendarDays className="size-9 shrink-0 rounded-lg bg-navy p-2 text-emphasis" aria-hidden /> Weekly schedule
        </h2>
        <Button variant="ghost" size="icon" aria-label="Refresh schedule" disabled={loading} onClick={refresh}>
          <RefreshCw className={loading ? 'motion-safe:animate-spin' : ''} />
        </Button>
      </div>
      <p className="text-ink-muted mt-1 text-[13px] leading-5">
        {zone && <>Lab time · {zone === 'Asia/Kolkata' ? 'IST (India)' : zone}. </>}
        {unavailable ? 'New requests are currently paused.' : enabled
          ? 'Select an open window, then set your end time.'
          : 'Times may change before you book.'}
      </p>
      {today && <MonthSchedule first={first} today={today} limit={limit} resource={resource} select={setStart} revision={revision} refresh={refresh} />}
      <div className="mt-4 mb-2 flex min-w-0 items-center gap-1.5">
        <Button variant="outline" size="icon" aria-label="Previous week" disabled={!first || first <= today}
          onClick={() => setStart(previous <= today ? '' : previous)}><ArrowLeft /></Button>
        <Input type="date" aria-label="Schedule starting on" className="h-11 min-w-0 flex-1 px-1.5 text-sm" min={today} max={limit}
          value={first} onChange={e => setStart(e.target.value)} />
        <Button variant="outline" size="icon" aria-label="Next week" disabled={!first || next > limit}
          onClick={() => setStart(next)}><ArrowRight /></Button>
      </div>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-1">
        <p role="status" className="text-ink-muted text-[13px]">
          {loading && 'Loading weekly schedule…'}
          {!loading && !error && <>
            {scheduleDay(week[0].day)} – {scheduleDay(week[week.length - 1].day)}
            {!confirmed && ' · No confirmed bookings'}
          </>}
        </p>
        <Button variant="link" size="sm" onClick={() => { setStart(''); refresh() }}>Today</Button>
      </div>
      {/* Preserve the scroll position while fetching. Old slots must not be
          selectable or announced as available for the newly chosen week. */}
      {error ? <div role="alert" className="text-sm">Couldn’t load this week. Choose a future date or
          <Button variant="link" onClick={refresh}>try again</Button></div>
        : <div inert={loading} aria-busy={loading}
            className="motion-safe:transition-opacity duration-150 aria-busy:opacity-25">
          {enabled && !unavailable && <div className="mb-4 space-y-2 rounded-xl bg-canvas p-3 text-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="flex flex-col gap-1 font-medium sm:flex-1">Duration
                <select className="h-11 rounded-lg border bg-white px-2" value={minutes} onChange={e=>setMinutes(Number(e.target.value))}>
                  {[15,30,45,60,90,120,150,180,240,300,360,420,480,540,600,720].filter(m=>m<=maxHours*60).map(m=>
                    <option key={m} value={m}>{m} minutes</option>)}
                </select>
              </label>
              <Button disabled={!soonest} onClick={()=>select(soonest.day,soonest.start,soonest.end)}>Next available</Button>
            </div>
            <p role="status" className="text-ink-muted">{soonest ? 'First match · '+scheduleDay(soonest.day)+' '+formatPeriod(soonest,zone) :
              'No matching window this week. Try a shorter duration or another week.'}</p>
            <details>
              <summary className="min-h-11 cursor-pointer py-3 font-medium text-link">Matching windows ({openings.length})</summary>
              <p className="text-ink-muted">First start in each continuous opening. Shorter gaps and durations outside the campus time step are excluded.</p>
              {openings.map(o=><button key={o.start} className="block min-h-11 w-full text-left font-medium text-teal underline" onClick={()=>select(o.day,o.start,o.end)}>
                {scheduleDay(o.day)} · {formatPeriod(o,zone)}
              </button>)}
            </details>
          </div>}
          <ol className="divide-y divide-line-muted border-y border-line-muted motion-safe:animate-in motion-safe:fade-in duration-150">
            {week.map(row => {
              const label = scheduleDay(row.day)
              return (
                <li key={row.day} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                  <time dateTime={row.day} className="shrink-0 text-sm font-semibold aria-[current=date]:text-link sm:w-28 sm:pt-2.5" aria-current={row.day === today ? 'date' : undefined}>
                    {row.day === today ? 'Today' : label}
                  </time>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {row.periods.length === 0 && <span className="text-ink-muted py-2 text-sm">No open slots</span>}
                    {row.periods.map(period => {
                      const time = formatPeriod(period, row.zone)
                      const Icon = stateIcons[period.state]
                      const style = 'inline-flex min-h-12 items-center gap-2 rounded-lg px-3 py-2 text-left text-xs leading-4 ' + tones[period.state]
                      const key = period.state + period.start
                      const content = <>
                        <Icon aria-hidden size={16} className="shrink-0" />
                        <span className="grid gap-0.5"><span className="font-semibold">{period.state}</span><span className="tabular-nums">{time}</span></span>
                      </>
                      return enabled && !unavailable && period.state === 'Open' ? (
                        <button key={key} type="button" className={style + ' transition-[scale,background-color] duration-100 motion-safe:active:scale-[0.98] hover:ring-1 hover:ring-status-approved focus-visible:outline-2 focus-visible:outline-teal'}
                          aria-label={`Open ${time}, ${label}. Select start time`} onClick={() => select(row.day, period.start)}>{content}</button>
                      ) : <span key={key} className={style}>{content}</span>
                    })}
                  </div>
                </li>
              )
            })}
          </ol>
          {week.some(row => row.periods.some(p => p.state === 'Pending')) &&
            <p className="text-ink-muted mt-3 text-xs leading-5">Pending requests are awaiting approval. You can still request those times using the day picker.</p>}
        </div>}
    </section>
  )
}
