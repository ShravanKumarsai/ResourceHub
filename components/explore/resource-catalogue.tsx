'use client'

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CloudOff, PackageSearch, RefreshCw, Search, SlidersHorizontal, X,
} from 'lucide-react'
import { EmptyState } from '@/components/page-header'
import { ResourceCard } from '@/components/resource-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger,
} from '@/components/ui/sheet'
import { campusName } from '@/lib/auth/campus'
import {
  ACCESS, type AccessFilter, AVAILABILITY, REQUEST_STATUS, plannedTimes, catalogueQuery, PAGE_SIZE, QUERY_LIMIT, readFilters, type Filters, type SearchPage,
} from '@/lib/resources/catalogue'
import { MAX_SHORTLIST } from '@/lib/resources/resource-id'
import { RouteLink as Link } from '@/components/ui/route-link'
import { discoveryIntent } from '@/lib/resources/discovery-intent'
import { indiaDate } from '@/lib/format'
import { Compare } from './compare'
import { type Resource } from '@/lib/types'

function toggle<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

function FilterGroup({ name, count, children }: { name: string; count: number; children: React.ReactNode }) {
  // Keep the group open when the last selection is cleared.
  const [initiallyOpen] = useState(count > 0)
  return (
    <details className="group" open={initiallyOpen}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-semibold hover:text-link [&::-webkit-details-marker]:hidden">
        {name}
        {count > 0 && <span className="rounded-md bg-teal-soft px-2 py-0.5 text-xs text-link">{count}<span className="sr-only"> selected</span></span>}
        <ChevronDown className="ml-auto size-4 text-ink-muted motion-safe:transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <fieldset className="pb-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-150">
        <legend className="sr-only">{name}</legend>
        {children}
      </fieldset>
    </details>
  )
}

function CheckGroup<T extends string>({
  legend, options, selected, onToggle, counts, labels,
}: {
  legend: string
  options: readonly T[]
  selected: T[]
  onToggle: (value: T) => void
  counts?: Map<string, number>
  labels?: Record<T, string>
}) {
  if (!options.length) return null
  return (
    <FilterGroup name={legend} count={selected.length}>
      {options.map((value) => (
        <label
          key={value}
          className="text-ink -mx-2 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm leading-5 hover:bg-canvas has-checked:bg-teal-soft has-checked:text-teal sm:min-h-9"
        >
          <input
            type="checkbox"
            checked={selected.includes(value)}
            onChange={() => onToggle(value)}
            className="accent-teal size-4 shrink-0 cursor-pointer motion-safe:transition-transform motion-safe:active:scale-85"
          />
          <span className="flex-1 wrap-anywhere">{labels?.[value] ??
            (legend === 'Institution' ? campusName(value) : value)}</span>
          {counts ? (
            <span aria-hidden className="text-ink-muted text-xs leading-5 tabular-nums">{counts.get(value) ?? 0}</span>
          ) : null}
        </label>
      ))}
    </FilterGroup>
  )
}

const COST = { any: 'Any cost', free: 'No charge', paid: 'Paid' }
const RESET = readFilters(new URLSearchParams())

function FilterPanel({
  filters, update, counts, categories, institutions,
}: {
  filters: Filters
  update: (values: Partial<Filters>) => void
  counts?: Record<'categories' | 'institutions' | 'availability', Map<string, number>>
  categories: readonly string[]
  institutions: string[]
}) {
  const group = useId()
  return (
    <div className="divide-line-muted divide-y">
      <fieldset className="mt-4 grid min-w-0 gap-2 pb-4 text-sm">
        <legend className="mb-2 font-semibold"><span className="flex items-center gap-2"><CalendarDays size={16} className="text-teal" aria-hidden /> Find a time · IST</span></legend>
        <label className="grid min-w-0 gap-1">Date
          <Input type="date" className="h-11 min-w-0 px-2" value={filters.date} onChange={e=>update({date:e.target.value})} />
        </label>
        <label className="grid gap-1">Session length
          <NativeSelect className="h-11" value={filters.minutes} onChange={e=>update({minutes:Number(e.target.value)})}>
            {[...new Set([15,30,45,60,90,120,150,180,240,300,360,420,480,filters.minutes])].sort((a,b)=>a-b)
              .map(m=><option key={m} value={m}>{m} minutes</option>)}
          </NativeSelect>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid min-w-0 gap-1">From
            <input type="time" className="h-11 min-w-0 rounded-lg border border-input bg-white px-1 text-sm" value={filters.start} onChange={e=>update({start:e.target.value})} />
          </label>
          <label className="grid min-w-0 gap-1">Until
            <input type="time" className="h-11 min-w-0 rounded-lg border border-input bg-white px-1 text-sm" value={filters.until} onChange={e=>update({until:e.target.value})} />
          </label>
        </div>
        <p className="text-xs leading-5 text-ink-muted">Approved students can see campus openings for the selected date.</p>
      </fieldset>
      <CheckGroup legend="Access" options={Object.keys(ACCESS) as AccessFilter[]} selected={filters.access}
        onToggle={value => update({ access: toggle(filters.access, value) })} labels={ACCESS} />
      <p className="text-xs text-ink-muted">Sign in for personal matches. Bookable by me checks the selected day or today in IST.</p>
      <CheckGroup
        legend="Category"
        options={categories}
        selected={filters.categories}
        onToggle={(v) => update({ categories: toggle(filters.categories, v) })}
        counts={counts?.categories}
      />
      <CheckGroup
        legend="Institution"
        options={institutions}
        selected={filters.institutions}
        onToggle={(v) => update({ institutions: toggle(filters.institutions, v) })}
        counts={counts?.institutions}
      />
      <CheckGroup
        legend="Availability"
        options={AVAILABILITY}
        labels={REQUEST_STATUS}
        selected={filters.availability}
        onToggle={(v) => update({ availability: toggle(filters.availability, v) })}
        counts={counts?.availability}
      />
      <FilterGroup name="Cost" count={filters.cost === 'any' ? 0 : 1}>
        {(['any', 'free', 'paid'] as const).map((value) => (
          <label key={value} className="-mx-2 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-canvas has-checked:bg-teal-soft has-checked:text-link sm:min-h-9">
            <input
              type="radio"
              name={group}
              checked={filters.cost === value}
              onChange={() => update({ cost: value })}
              className="accent-teal size-4 cursor-pointer"
            />
            {COST[value]}
          </label>
        ))}
      </FilterGroup>
    </div>
  )
}

// A phone sheet can mix several choices before a single navigation. Close or
// Escape discards edits. The toolbar's search and sort remain independent.
function MobileFilters({
  filters, update, categories, institutions, count,
}: Pick<React.ComponentProps<typeof FilterPanel>, 'filters' | 'update' | 'categories' | 'institutions'> & { count: number }) {
  const [draft, setDraft] = useState<Filters | null>(null)
  const current = draft ?? filters
  function apply() {
    if (!draft) return
    // Keep search and sort independent. Only typing should replace browser history.
    const { date, start, until, minutes, categories, institutions, availability, access, cost } = draft
    const selection = { date, start, until, minutes, categories, institutions, availability, access, cost }
    if (catalogueQuery({ ...filters, ...selection }) !== catalogueQuery(filters)) update(selection)
  }
  return (
    <Sheet onOpenChange={open => { if (open) setDraft(filters) }}>
      <SheetTrigger render={<Button variant="outline" className="h-12 rounded-lg lg:hidden" />}>
        <SlidersHorizontal aria-hidden />
        Filters
        {count > 0 && <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs">{count}</span>}
      </SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-lg gap-0 rounded-t-2xl p-0">
        <SheetHeader className="border-line border-b p-4">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription className="sr-only">Select filters, then apply to update the catalogue.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">
          <FilterPanel filters={current} categories={categories} institutions={institutions}
            update={values => setDraft({ ...current, ...values })} />
        </div>
        <SheetFooter className="border-line flex-row border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Button variant="ghost" onClick={() => setDraft(RESET)}>Clear filters</Button>
          <SheetClose render={<Button className="flex-1" onClick={apply} />}>Apply filters</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export function ResourceCatalogue({
  basePath, initialFilters, result, savedResourceIds,
}: {
  basePath: string
  initialFilters: Filters
  result: SearchPage & {resources: Resource[]} | null
  savedResourceIds: string[] | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const retry = () => startTransition(() => router.refresh())
  const [filters, setFilters] = useState(initialFilters)
  const [compare, setCompare] = useState<Resource[]>([])
  const input = useRef<HTMLInputElement>(null)
  const resultsHeader = useRef<HTMLDivElement>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    if (!pending && timer.current === null) setFilters(initialFilters)
  }, [initialFilters, pending])
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
  }, [])

  function writeQuery(next: Filters, replace = false) {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    const query = catalogueQuery(next)
    const href = window.location.pathname + (query ? '?' + query : '')
    startTransition(() => {
      if (replace) router.replace(href, { scroll: false })
      else router.push(href, { scroll: false })
    })
  }

  function update(values: Partial<Filters>) {
    const next = { ...filters, page: 1, ...values }
    setFilters(next)
    if (values.q === undefined) writeQuery(next)
    else {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => writeQuery(next, true), 300)
    }
  }

  function changePage(page: number) {
    update({ page })
    resultsHeader.current?.focus({ preventScroll: true })
    resultsHeader.current?.scrollIntoView({ block: 'start' })
  }

  const saved = useMemo(() => new Set(savedResourceIds), [savedResourceIds])
  const resources = result?.resources
  const total = result?.total ?? 0
  const page = result?.page ?? 1
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const query = catalogueQuery({ ...initialFilters, page })
  // Search keystrokes change the draft filters. Keep the current card grid
  // intact until new results arrive or the comparison selection changes.
  const openings = result?.openings
  const cards = useMemo(() => !resources?.length ? null : (
    <div className={resources.length === 1 ? 'mt-5' : 'mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3'}>
      {resources.map((r) => {
        const params = plannedTimes(initialFilters, openings?.[r.id])
        if (query) params.set('from',query)
        return (
        <ResourceCard
          key={r.id}
          wide={resources.length === 1}
          priority={r === resources[0]}
          resource={r}
          minutes={initialFilters.minutes}
          date={initialFilters.date}
          opening={openings?.[r.id]}
          href={basePath+'/'+r.id+(params.size ? '?'+params.toString() : '')}
          showFavorite={savedResourceIds !== null}
          initialSaved={saved.has(r.id)}
          compare={total > 1 || compare.length > 0 ? {
            selected: compare.some(item => item.id === r.id),
            disabled: compare.length === MAX_SHORTLIST && !compare.some(item => item.id === r.id),
            toggle: () => setCompare(items => items.some(item => item.id === r.id)
              ? items.filter(item => item.id !== r.id) : [...items, r].slice(0,MAX_SHORTLIST)),
          } : undefined}
          className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150"
        />
      )})}
    </div>
  ), [total, initialFilters, openings, resources, basePath, query, saved, savedResourceIds, compare])

  const isFiltered = Boolean(initialFilters.date || initialFilters.q || initialFilters.access.length || initialFilters.categories.length ||
    initialFilters.institutions.length || initialFilters.availability.length || initialFilters.cost !== 'any')
  const counts = useMemo(() => ({
    categories: new Map(result?.categories),
    institutions: new Map(result?.institutions),
    availability: new Map(result?.availability),
  }), [result])
  const options = {
    categories: [...new Set([...counts.categories.keys(), ...filters.categories])],
    institutions: [...new Set([...counts.institutions.keys(), ...filters.institutions])],
  }
  const panel = (
    <FilterPanel filters={filters} update={update} counts={resources ? counts : undefined} {...options} />
  )

  const timeReset = {date:'', minutes:60, start:'', until:''}
  const chips = [
    ...(filters.date || filters.start || filters.until || filters.minutes!==60 ? [{key:'time',
      label:[filters.date,filters.start && 'from '+filters.start,filters.until && 'until '+filters.until,filters.minutes+' min'].filter(Boolean).join(' · '),
      remove:()=>update(timeReset)}] : []),
    ...filters.access.map(v => ({ key: 'access-' + v, label: ACCESS[v], remove: () => update({ access: toggle(filters.access, v) }) })),
    ...filters.categories.map((v) => ({ key: `c-${v}`, label: v, remove: () => update({ categories: toggle(filters.categories, v) }) })),
    ...filters.institutions.map((v) => ({ key: `i-${v}`, label: campusName(v), remove: () => update({ institutions: toggle(filters.institutions, v) }) })),
    ...filters.availability.map((v) => ({ key: `a-${v}`, label: REQUEST_STATUS[v], remove: () => update({ availability: toggle(filters.availability, v) }) })),
    ...(filters.cost !== 'any' ? [{ key: 'cost', label: COST[filters.cost], remove: () => update({ cost: 'any' }) }] : []),
  ]
  const clearFilters = () => update({ ...timeReset, access: [], categories: [], institutions: [], availability: [], cost: 'any' })
  const reset = () => {
    setFilters(RESET)
    writeQuery(RESET)
    input.current?.focus()
  }
  const discovery = new URLSearchParams()
  if (filters.q) discovery.set('q',filters.q)
  if (filters.date) discovery.set('date',filters.date)
  if (filters.start) discovery.set('start',filters.start)
  if (filters.until) discovery.set('until',filters.until)
  if (filters.minutes!==60) discovery.set('minutes',String(filters.minutes))
  if (filters.institutions.length===1) discovery.set('city',campusName(filters.institutions[0]))
  if (filters.access.includes('researchers')) discovery.set('audience','researcher')
  if (filters.cost==='free') discovery.set('max','0')
  const destination = basePath==='/student/explore' ? '/student/explore/discovery' : '/discover'
  const discoveryHref = discovery.size ? destination+'?'+discovery : destination
  const intent = discoveryIntent(filters.q,indiaDate())
  const structured = Boolean(intent.day || intent.city || intent.max || intent.minutes || intent.open)
  function cancelSearch() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  const countLabel = `${total} ${total === 1 ? 'resource' : 'resources'}`
  const retryButton = (
    <Button onClick={retry} disabled={pending} variant="outline">
      <RefreshCw aria-hidden className={pending ? 'animate-spin' : ''} />
      {pending ? 'Retrying…' : 'Try again'}
    </Button>
  )

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="hidden lg:block" aria-label="Filters">
        <div className="surface-panel sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto px-5 pb-1">
          <div className="border-line-muted bg-card sticky top-0 z-10 flex items-center justify-between border-b py-4">
            <h2 className="flex items-center gap-2 font-semibold"><SlidersHorizontal className="size-4" aria-hidden />Filters</h2>
            {chips.length ? (
              <button type="button" onClick={clearFilters} className="text-primary text-[13px] font-medium hover:underline">
                Clear filters
              </button>
            ) : null}
          </div>
          {panel}
        </div>
      </aside>

      <div className="min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="text-ink-muted pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2" aria-hidden />
            <Input
              ref={input}
              aria-label="Search resources"
              enterKeyHint="search"
              maxLength={QUERY_LIMIT}
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}

              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') update({ q: '' })
                if (e.key === 'Enter') {
                  if (structured) {
                    cancelSearch()
                    router.push(discoveryHref)
                    return
                  }
                  writeQuery(filters, true)
                  resultsHeader.current?.focus({ preventScroll: true })
                }
              }}
              placeholder="Try surface imaging or SEM"
              className="border-input bg-card h-12 rounded-xl px-11"
            />
            {filters.q ? (
              <Button variant="ghost" size="icon-sm" aria-label="Clear search"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full motion-safe:animate-in motion-safe:zoom-in-75"
                onClick={() => {
                  update({ q: '' })
                  input.current?.focus()
                }}
              >
                <X aria-hidden />
              </Button>
            ) : null}
          </div>
          <div className="flex gap-3">
            <div className="min-w-0 flex-1 sm:w-48">
              <NativeSelect
                aria-label="Sort results"
                className="bg-card h-12 rounded-xl"
                value={filters.sort}
                onChange={(e) => update({ sort: e.target.value as Filters['sort'] })}
              >
                <option value="relevance">Sort by relevance</option>
                <option value="name">Name (A–Z)</option>
                <option value="availability">Availability</option>
                <option value="price">Lowest cost</option>
              </NativeSelect>
            </div>
            <MobileFilters filters={filters} update={update} count={chips.length} {...options} />
          </div>
        </div>

        <Link href={discoveryHref} onClick={cancelSearch} className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline underline-offset-4">
          {structured ? 'Use dates, price and location in Research discovery →' : 'Find a lab by experiment, sample or precision'}
        </Link>
        <div ref={resultsHeader} tabIndex={-1} className="mt-4 flex scroll-mt-24 flex-wrap items-center gap-2">
          {resources ? (
            <p role="status" aria-atomic="true" className="text-ink mr-1 text-sm font-semibold tabular-nums">
              {pending ? 'Searching…' : countLabel}{!pending && pageCount > 1 ? ` · Page ${page} of ${pageCount}` : ''}
            </p>
          ) : null}
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={c.remove}
              aria-label={`Remove filter: ${c.label}`}
              className="bg-accent text-accent-foreground hover:bg-primary/15 inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full py-1.5 sm:min-h-8 pr-2 pl-3 text-xs font-medium transition-colors motion-safe:animate-in motion-safe:zoom-in-90"
            >
              <span className="truncate">{c.label}</span>
              <X className="size-3 shrink-0" aria-hidden />
            </button>
          ))}
        </div>

        {(total > 1 || compare.length > 0) && <Compare items={compare} setItems={setCompare} basePath={basePath} filters={initialFilters} openings={openings} />}
        {resources && !savedResourceIds ? (
          <div role="alert" className="bg-surface mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-sm">
            Saved resources could not be loaded. {retryButton}
          </div>
        ) : null}

        {!resources ? (
          <div className="mt-5" role="alert">
            <EmptyState
              icon={CloudOff}
              title="Resource listings are unavailable"
              description="Your search and filters will stay here while you retry."
              action={retryButton}
            />
          </div>
        ) : !total ? (
          <div className="mt-5">
            <EmptyState
              icon={PackageSearch}
              title={isFiltered ? 'No matching resources' : 'No public resources yet'}
              description={isFiltered
                ? 'Try a broader search or remove a filter.'
                : 'Listings will appear here when institutions publish equipment or spaces.'}
              action={isFiltered ? <Button variant="outline" onClick={reset}>Reset search</Button> : retryButton}
            />
          </div>
        ) : (
          <>
            {cards}
            {pageCount > 1 ? (
              <nav aria-label="Catalogue pages" className="mt-7 flex items-center justify-center gap-3 sm:gap-6">
                <Button size="sm" variant="outline" disabled={page === 1} onClick={() => changePage(page - 1)}>
                  <ChevronLeft aria-hidden />Previous
                </Button>
                <span className="text-ink-muted text-sm tabular-nums">{page} / {pageCount}</span>
                <Button size="sm" variant="outline" disabled={page === pageCount} onClick={() => changePage(page + 1)}>
                  Next<ChevronRight aria-hidden />
                </Button>
              </nav>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
