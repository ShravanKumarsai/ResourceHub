'use client'

import { selectionTransition } from '@/lib/ui/selection-transition'

import { useRef, useState } from 'react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft, ArrowRight, Bell, Boxes, CalendarCheck, Check, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, SectionCard } from '@/components/page-header'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { createClient } from '@/lib/supabase/client'
import { formatINR } from '@/lib/format'
import { dayAfter, scheduleDay } from '@/lib/resources/schedule'
import { dateRange, dragRange, sessionEnd, type View } from './calendar'

type Filters = {
  from: string
  until: string
  after: string
  before: string
  minutes: number
  travel: number
}
type Kit = { id: string; label: string; ids: string[]; filters: Filters | null }
type Resource = {
  id: string
  campus: string
  name: string
  university: string
  location: string
  step: number
  limit: number
}
export type Options = { resources: Resource[]; saved: Kit[]; today: string }
type Day = {
  day: string
  times: string[]
  terms: {
    id: string
    approval: string
    name: string
    expected: { hourly_rate: number; kind: string; project: string | null }
  }[]
}
type Selection = { date: Day; time: string; token: string }
type Ticket = { id: string; status: string }

const messages: Record<string, string> = {
  'Plan changed. Search again.': 'A price, permission or opening changed. Go back and search again.',
  'Booking quote changed.': 'The price changed. Go back and check your new quote.',
  'Choose accessible resources on one campus.': 'Refresh the page and check your equipment access.',
  'Remove a saved plan first.': 'You have 20 saved plans. Remove one to save another.',
  'Check dates, hours and duration.': 'Choose up to 31 days and a time window long enough for the session.',
  'A time is available. Search again.': 'A time just opened. Run your search again.',
  'Request changed.': 'Check My bookings before making a new request.',
  'Booking request rate limit exceeded.': 'Please wait a minute before booking again.',
}

function Calendar({
  days,
  today,
  filters,
  choose,
  select,
}: {
  days: Day[]
  today: string
  filters: Filters
  select: (date: Day, time: string) => void
  choose: (range: Pick<Filters, 'from' | 'until'>) => void
}) {
  const [selected, setSelected] = useState(days[0]?.day)
  const [dragging, setDragging] = useState<string>()
  const [hover, setHover] = useState<string>()
  const anchor = useRef<string | null>(null)
  const match = days.find((d) => d.day === selected)
  const count = (Date.parse(filters.until) - Date.parse(filters.from)) / 86400000 + 1
  const dates = Array.from({ length: count }, (_, i) => dayAfter(filters.from, i))
  const range = dragging && hover ? dragRange(dragging, hover) : null
  return (
    <>
      {count > 1 && (
        <div className="space-y-2">
          <p className="text-ink-muted text-sm">
            Select a day to see start times. Drag across dates to narrow your search, or use the date fields.
          </p>
          <div
            className="planner-days grid grid-cols-7 gap-1 text-center text-sm"
            onPointerLeave={() => {
              setDragging(undefined)
              setHover(undefined)
            }}
          >
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
              <span key={label} className="text-xs text-ink-muted">
                {label}
              </span>
            ))}
            {dates.map((day, i) => {
              const n = days.find((x) => x.day === day)?.times.length ?? 0
              const active = range ? day >= range.from && day <= range.until : selected === day
              return (
                <button
                  type="button"
                  key={day}
                  aria-pressed={selected === day}
                  aria-label={scheduleDay(day) + ', ' + n + ' start times'}
                  style={{ gridColumnStart: i === 0 ? ((new Date(day).getUTCDay() + 6) % 7) + 1 : undefined }}
                  className={
                    'grid min-h-14 select-none place-content-center rounded-lg border transition-colors ' +
                    (active ? 'bg-navy text-white' : 'border-line hover:bg-surface')
                  }
                  onPointerDown={(e) => {
                    anchor.current = null
                    if (e.pointerType === 'mouse' && e.button === 0) {
                      setDragging(day)
                      setHover(day)
                    }
                  }}
                  onPointerEnter={(e) => {
                    if (dragging && e.buttons === 1) setHover(day)
                  }}
                  onPointerUp={() => {
                    if (dragging && day !== dragging) {
                      anchor.current = day
                      choose(dragRange(dragging, day))
                    }
                    setDragging(undefined)
                    setHover(undefined)
                  }}
                  onClick={() => {
                    if (!anchor.current && selected !== day) selectionTransition(() => setSelected(day))
                    anchor.current = null
                  }}
                >
                  <span className="font-medium">{Number(day.slice(-2))}</span>
                  <span
                    className={
                      'text-xs ' + (active ? 'text-white' : n ? 'text-status-approved' : 'text-ink-muted')
                    }
                  >
                    {n || '–'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      {selected && (
        <p className="font-semibold">
          {selected === today ? 'Today · ' : ''}
          {scheduleDay(selected)} · {match?.times.length ?? 0} start times
        </p>
      )}
      {match && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {match.times.map((time) => (
            <Button
              key={time}
              variant="outline"
              size="sm"
              onClick={() => select(match, time)}
              aria-label={time + ' to ' + sessionEnd(time, filters.minutes) + ' IST'}
            >
              {time}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}

export function SessionPlanner({ initial }: { initial: Options }) {
  const { today, resources } = initial
  const [saved, setSaved] = useState(initial.saved)
  const [query, setQuery] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [label, setLabel] = useState('')
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState<Filters>({
    ...dateRange('Week', today, today),
    after: '08:00',
    before: '20:00',
    minutes: 60,
    travel: 60,
  })
  const [days, setDays] = useState<Day[] | null>(null)
  const [selection, setSelection] = useState<Selection>()
  const [purpose, setPurpose] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [tickets, setTickets] = useState<Ticket[]>()
  const heading = useRef<HTMLDivElement>(null)
  const chosen = resources.filter((r) => ids.includes(r.id))
  const first = chosen[0]
  const candidates = resources.filter(
    (r) =>
      !ids.includes(r.id) &&
      (!first || first.campus === r.campus) &&
      [r.name, r.university, r.location].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  )
  const names = chosen.map((r) => r.name).join(' + ')

  function go(next: number) {
    setStep(next)
    setError('')
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'start' })
    })
  }

  function change(values: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...values }))
    setDays(null)
    setSelection(undefined)
    setError('')
  }

  function pick(next: string[], kit?: Kit) {
    const equipment = resources.find((r) => next.includes(r.id))
    if (kit && next.some((id) => !resources.some((r) => r.id === id))) {
      setError('A saved resource is no longer available. Choose a new set.')
      return
    }
    setIds(next)
    setQuery('')
    change(
      kit?.filters
        ? { ...kit.filters, from: kit.filters.from < today ? today : kit.filters.from }
        : equipment && filters.minutes % equipment.step
          ? { minutes: 60 }
          : {},
    )
  }

  async function run(action: 'search' | 'save' | 'watch' | 'remove' | 'reserve', removeId?: string) {
    if (busy || (action === 'reserve' && (!confirmed || !selection))) return
    setBusy(true)
    setError('')
    const name = label.trim()
    try {
      const { data, error } = await createClient().rpc('session_planner', {
        p_action: action,
        p_data:
          action === 'remove'
            ? { id: removeId }
            : {
                ids,
                filters,
                ...(action === 'reserve' && selection
                  ? {
                      terms: selection.date.terms,
                      day: selection.date.day,
                      time: selection.time,
                      token: selection.token,
                      purpose: purpose.trim(),
                    }
                  : { label: name }),
              },
      })
      if (error || !data) {
        setError(
          error?.code === '23505'
            ? 'Use a different name for this plan.'
            : (messages[error?.message ?? ''] ??
                (action === 'reserve'
                  ? 'Could not confirm the request. Check My bookings before trying again.'
                  : 'Unable to complete this action. Check your access and try again.')),
        )
        return
      }
      if (action === 'search') setDays(data as Day[])
      if (action === 'reserve') {
        setTickets(data as Ticket[])
        go(4)
      }
      if (action === 'remove') setSaved((prev) => prev.filter((s) => s.id !== removeId))
      if (action === 'save' || action === 'watch') {
        setSaved((prev) => [
          ...prev,
          { id: String(data), label: name, ids, filters: action === 'watch' ? filters : null },
        ])
        setLabel('')
        toast.success(action === 'save' ? 'Equipment bundle saved' : 'Availability alert saved')
      }
    } catch {
      setError('Connection lost. Check My bookings before retrying a reservation.')
    } finally {
      setBusy(false)
    }
  }

  if (!resources.length)
    return (
      <EmptyState
        icon={Boxes}
        title="No equipment access yet"
        description="Find equipment at a participating university and apply for access before planning a session."
        action={
          <Link href="/student/explore" className={buttonVariants()}>
            Explore equipment
          </Link>
        }
      />
    )

  if (tickets)
    return (
      <div tabIndex={-1} ref={heading} className="scroll-mt-20">
        <EmptyState
          icon={CalendarCheck}
          title="Session submitted"
          description={
            tickets.filter((t) => t.status === 'approved').length +
            ' approved · ' +
            tickets.filter((t) => t.status === 'pending').length +
            ' awaiting review. Check each decision before travelling.'
          }
          action={
            <Link href="/student/bookings" className={buttonVariants()}>
              My bookings
            </Link>
          }
        />
      </div>
    )

  const preset = (['Day', 'Week', 'Month'] as View[]).find(view => {
    if (!filters.from || !filters.until) return false
    const range = dateRange(view, filters.from, today)
    return range.from === filters.from && range.until === filters.until
  })

  function saveControl(watch: boolean) {
    return (
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-44">
          {watch ? 'Alert name' : 'Bundle name'}
          <Input
            value={label}
            maxLength={70}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Optics experiment"
          />
        </label>
        <Button variant="outline" disabled={!label.trim()} onClick={() => run(watch ? 'watch' : 'save')}>
          {watch ? <Bell aria-hidden /> : <Boxes aria-hidden />}
          {watch ? 'Notify me' : 'Save bundle'}
        </Button>
      </div>
    )
  }

  return (
    <div tabIndex={-1} ref={heading} className="scroll-mt-20 space-y-4 text-sm focus:outline-none">
      <ol className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-white p-1.5" aria-label="Plan a session">
        {['Equipment', 'Time', 'Review'].map((title, i) => (
          <li
            key={title}
            aria-current={step === i + 1 ? 'step' : undefined}
            className={
              'flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs transition-colors sm:flex-row sm:gap-2 sm:text-sm ' +
              (step === i+1 ? 'bg-navy font-semibold text-white' : step > i+1 ? 'text-link' : 'text-ink-muted')
            }
          >
            <span aria-hidden className={'grid size-6 place-items-center rounded-full font-semibold ' + (step === i+1 ? 'bg-action text-ink' : step > i+1 ? 'bg-teal-soft' : 'bg-surface')}>
              {step > i+1 ? <Check className="size-4"/> : i+1}
            </span>
            {title}
          </li>
        ))}
      </ol>
      <fieldset key={step} disabled={busy} aria-busy={busy} className="min-w-0 space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150">
        {step === 1 && (
          <>
            {saved.length > 0 && (
              <SectionCard title="Saved bundles and alerts" bodyClassName="divide-y divide-line py-1">
                {saved.map((kit) => (
                  <div className="flex items-center justify-between gap-2 py-2" key={kit.id}>
                    <button
                      className="min-h-11 text-left wrap-anywhere hover:underline"
                      onClick={() => pick(kit.ids, kit)}
                    >
                      {kit.filters && <Bell className="mr-1 inline size-4" aria-hidden />}
                      {kit.label}
                      <span className="block text-xs text-ink-muted">
                        {kit.ids.length} selected{' '}
                        {kit.filters && '· watching through ' + scheduleDay(kit.filters.until)}
                      </span>
                    </button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={'Remove ' + kit.label}
                      onClick={() => run('remove', kit.id)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                ))}
              </SectionCard>
            )}
            <SectionCard
              title={first ? first.university : 'Choose equipment'}
              description={
                first
                  ? ids.length + ' of ' + first.limit + ' selected on this campus'
                  : 'Add a room and supporting items from one university.'
              }
              bodyClassName="space-y-4"
            >
              <Input
                type="search"
                aria-label="Find equipment"
                placeholder="Equipment or campus"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="max-h-80 divide-y divide-line overflow-auto rounded-lg border border-line">
                {[...chosen, ...candidates].map((r) => (
                  <label
                    key={r.id}
                    className="flex cursor-pointer items-center gap-3 px-3 py-3 transition-colors hover:bg-canvas has-checked:bg-teal-soft has-disabled:opacity-60"
                  >
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-orange-600"
                      checked={ids.includes(r.id)}
                      disabled={!ids.includes(r.id) && ids.length >= r.limit}
                      onChange={(e) => pick(e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id))}
                    />
                    <span className="wrap-anywhere">
                      {r.name}
                      <span className="block text-ink-muted">
                        {r.university} · {r.location}
                      </span>
                    </span>
                  </label>
                ))}
                {!candidates.length && query.trim() && <p role="status" className="p-4 text-ink-muted">{first ? 'No more matches on this campus.' : 'No matching equipment.'}</p>}
              </div>
              {first && saveControl(false)}
              <Button disabled={!first || ids.length > first.limit} onClick={() => go(2)} className="w-full">
                Choose a time <ArrowRight aria-hidden />
              </Button>
            </SectionCard>
          </>
        )}
        {step === 2 && first && (
          <>
            <SectionCard title={names} description={first.university} bodyClassName="space-y-4">
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-surface p-1">
                {(['Day', 'Week', 'Month'] as View[]).map((v) => (
                  <Button
                    variant="outline"
                    size="sm"
                    key={v}
                    aria-pressed={preset === v}
                    className="flex-1 border-transparent bg-transparent hover:bg-white aria-pressed:bg-white aria-pressed:text-link aria-pressed:shadow-sm"
                    onClick={() => change(dateRange(v, filters.from || today, today))}
                  >
                    {v}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3 sm:grid-cols-3 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1.5 [&_label]:font-medium">
                {(['from', 'until', 'after', 'before'] as const).map((key) => (
                  <label key={key} className="min-w-0 capitalize">
                    {key}
                    <Input
                      type={key === 'from' || key === 'until' ? 'date' : 'time'}
                      min={key === 'from' ? today : key === 'until' ? filters.from : undefined}
                      max={
                        key === 'until' && filters.from
                          ? dayAfter(filters.from, 30)
                          : key === 'from'
                            ? dayAfter(today, 3650)
                            : undefined
                      }
                      value={filters[key]}
                      onChange={(e) => change({ [key]: e.target.value })}
                    />
                  </label>
                ))}
                <label>
                  Duration
                  <NativeSelect
                    value={filters.minutes}
                    onChange={(e) => change({ minutes: Number(e.target.value) })}
                  >
                    {Array.from({ length: 720 / first.step }, (_, i) => first.step * (i + 1)).map((n) => (
                      <option value={n} key={n}>
                        {n} min
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label>
                  Travel gap
                  <NativeSelect
                    value={filters.travel}
                    onChange={(e) => change({ travel: Number(e.target.value) })}
                  >
                    {[0, 15, 30, 45, 60, 90, 120, 180, 240, 360, 480].map((n) => (
                      <option value={n} key={n}>
                        {n} min
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              </div>
              <p className="text-ink-muted">
                Search up to 31 days. Set your travel gap before and after sessions at other universities.
              </p>
              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={() => go(1)}>
                  <ArrowLeft aria-hidden /> Equipment
                </Button>
                <Button
                  onClick={() => run('search')}
                  disabled={
                    !filters.from ||
                    !filters.until ||
                    !filters.after ||
                    !filters.before ||
                    filters.after >= filters.before ||
                    filters.from < today ||
                    filters.until < filters.from ||
                    filters.until > dayAfter(today, 3650) ||
                    filters.until > dayAfter(filters.from, 30)
                  }
                >
                  Find a slot
                </Button>
              </div>
            </SectionCard>
            {days && (
              <SectionCard title={days.length ? 'Shared openings' : 'No shared times'} bodyClassName="space-y-4">
                {days.length ? (
                  <Calendar
                    days={days}
                    today={today}
                    filters={filters}
                    choose={(values) => change(values)}
                    select={(date, time) => {
                      setConfirmed(false)
                      setSelection({ date, time, token: crypto.randomUUID() })
                      go(3)
                    }}
                  />
                ) : (
                  <>
                    <p>
                      Try another date, check your reservation limits or review equipment clearance. A one-time
                      alert checks this search on the notification schedule and does not hold a slot.
                    </p>
                    {saveControl(true)}
                  </>
                )}
              </SectionCard>
            )}
          </>
        )}
        {step === 3 && selection && (
          <SectionCard
            title={
              scheduleDay(selection.date.day) +
              ' · ' +
              selection.time +
              '–' +
              sessionEnd(selection.time, filters.minutes) +
              ' IST'
            }
            description={first.university}
            bodyClassName="space-y-4"
          >
            <ul className="divide-y divide-line">
              {selection.date.terms.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="min-w-0 wrap-anywhere">
                    <Link
                      href={'/student/explore/' + t.id}
                      target="_blank"
                      rel="noopener"
                      className="font-semibold underline"
                    >
                      {t.name}
                    </Link>
                    <span className="block text-ink-muted">
                      {t.approval === 'automatic' ? 'Automatic approval' : 'Manager approval'} · {t.expected.kind}{' '}
                      {t.expected.project}
                    </span>
                  </span>
                  <span>{formatINR(t.expected.hourly_rate)} / hour</span>
                </li>
              ))}
            </ul>
            <p className="font-semibold">
              Estimated total ·{' '}
              {formatINR(
                (selection.date.terms.reduce((n, t) => n + t.expected.hourly_rate, 0) * filters.minutes) / 60,
              )}
            </p>
            <label className="block">
              Purpose of this session (at least 15 characters)
              <Textarea value={purpose} maxLength={5000} onChange={(e) => setPurpose(e.target.value)} />
            </label>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="size-5 shrink-0 accent-orange-600"
              />
              I meet the eligibility and training requirements for each item and will follow the safety rules.
            </label>
            <p>
              All requests are submitted together. Managers review their items independently. Check every approval
              before travelling.
            </p>
            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="outline" onClick={() => go(2)}>
                <ArrowLeft aria-hidden /> Times
              </Button>
              <Button disabled={!confirmed || purpose.trim().length < 15} onClick={() => run('reserve')}>
                <Check aria-hidden /> Submit session
              </Button>
            </div>
          </SectionCard>
        )}
      </fieldset>
      <p role="status" className="text-ink-muted">
        {busy ? 'Checking your request…' : step === 2 && days ? days.length + ' days with openings.' : ''}
      </p>
      {error && (
        <p role="alert" className="text-status-rejected">
          {error}
        </p>
      )}
    </div>
  )
}
