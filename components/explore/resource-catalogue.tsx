'use client'

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ChevronLeft, ChevronRight, CloudOff, PackageSearch, RefreshCw, Search, SlidersHorizontal, X,
} from 'lucide-react'
import { EmptyState } from '@/components/page-header'
import { ResourceCard } from '@/components/resource-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger,
} from '@/components/ui/sheet'
import { AVAILABILITY_LABEL } from '@/lib/format'
import {
  AVAILABILITY, catalogueQuery, indexCatalogue, QUERY_LIMIT, readFilters, searchCatalogue, type Filters,
} from '@/lib/resources/catalogue'
import { CATEGORIES, type Resource } from '@/lib/types'

function toggle<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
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
    <fieldset>
      <legend className="text-ink mb-2 text-sm font-semibold">{legend}</legend>
      {options.map((value) => (
        <label
          key={value}
          className="text-ink hover:text-primary flex cursor-pointer items-start gap-2.5 py-1.5 text-[13px] leading-5"
        >
          <input
            type="checkbox"
            checked={selected.includes(value)}
            onChange={() => onToggle(value)}
            className="accent-primary mt-0.5 size-4 shrink-0 cursor-pointer motion-safe:transition-transform active:scale-85"
          />
          <span className="flex-1 wrap-anywhere">{labels?.[value] ?? value}</span>
          {counts ? (
            <span aria-hidden className="text-ink-muted text-xs leading-5 tabular-nums">{counts.get(value) ?? 0}</span>
          ) : null}
        </label>
      ))}
    </fieldset>
  )
}

const COST = { any: 'Any cost', free: 'No charge', paid: 'Paid' }
const RESET = readFilters(new URLSearchParams())

function FilterPanel({
  filters, update, counts, categories, institutions,
}: {
  filters: Filters
  update: (values: Partial<Filters>) => void
  counts?: ReturnType<typeof searchCatalogue>['counts']
  categories: readonly string[]
  institutions: string[]
}) {
  const group = useId()
  return (
    <div className="space-y-5">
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
        labels={AVAILABILITY_LABEL}
        selected={filters.availability}
        onToggle={(v) => update({ availability: toggle(filters.availability, v) })}
        counts={counts?.availability}
      />
      <fieldset>
        <legend className="text-ink mb-2 text-sm font-semibold">Cost</legend>
        {(['any', 'free', 'paid'] as const).map((value) => (
          <label key={value} className="text-ink hover:text-primary flex cursor-pointer items-center gap-2.5 py-1.5 text-[13px] leading-5">
            <input
              type="radio"
              name={group}
              checked={filters.cost === value}
              onChange={() => update({ cost: value })}
              className="accent-primary size-4 cursor-pointer"
            />
            {COST[value]}
          </label>
        ))}
      </fieldset>
    </div>
  )
}

function writeQuery(filters: Filters, replace = false) {
  const url = new URL(window.location.href)
  url.search = catalogueQuery(filters)
  if (url.href === window.location.href) return
  if (replace) window.history.replaceState(null, '', url)
  else window.history.pushState(null, '', url)
}

export function ResourceCatalogue({
  basePath, resources, savedResourceIds,
}: {
  basePath: string
  resources: Resource[] | null
  savedResourceIds: string[] | null
}) {
  const params = useSearchParams()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const retry = () => startTransition(() => router.refresh())
  const [filters, setFilters] = useState(() => readFilters(params))
  const input = useRef<HTMLInputElement>(null)
  const resultsHeader = useRef<HTMLDivElement>(null)

  // React to back, forward and in-app deep links without firing server reads on each keystroke.
  useEffect(() => {
    const next = readFilters(params)
    setFilters((prev) => catalogueQuery(prev) === catalogueQuery(next) ? prev : next)
  }, [params])

  useEffect(() => {
    const timeout = window.setTimeout(() => writeQuery(filters, true), 220)
    return () => window.clearTimeout(timeout)
  }, [filters])

  function update(values: Partial<Filters>) {
    const next = { ...filters, page: 1, ...values }
    setFilters(next)
    if (values.q === undefined) writeQuery(next)
  }

  function changePage(page: number) {
    update({ page })
    resultsHeader.current?.focus({ preventScroll: true })
    resultsHeader.current?.scrollIntoView({ block: 'start' })
  }

  const saved = useMemo(() => new Set(savedResourceIds), [savedResourceIds])
  const index = useMemo(() => indexCatalogue(resources ?? []), [resources])
  const { counts, total, page, pageCount, resources: visible } = useMemo(
    () => searchCatalogue(index, filters), [index, filters],
  )
  const query = catalogueQuery({ ...filters, page })
  const options = useMemo(() => ({
    categories: index.length ? [...new Set(index.map(({ resource }) => resource.category))].sort() : CATEGORIES,
    institutions: [...new Set(index.map(({ resource }) => resource.institution))].sort(),
  }), [index])
  const panel = (
    <FilterPanel filters={filters} update={update} counts={resources ? counts : undefined} {...options} />
  )

  const chips = [
    ...filters.categories.map((v) => ({ key: `c-${v}`, label: v, remove: () => update({ categories: toggle(filters.categories, v) }) })),
    ...filters.institutions.map((v) => ({ key: `i-${v}`, label: v, remove: () => update({ institutions: toggle(filters.institutions, v) }) })),
    ...filters.availability.map((v) => ({ key: `a-${v}`, label: AVAILABILITY_LABEL[v], remove: () => update({ availability: toggle(filters.availability, v) }) })),
    ...(filters.cost !== 'any' ? [{ key: 'cost', label: COST[filters.cost], remove: () => update({ cost: 'any' }) }] : []),
  ]
  const clearFilters = () => update({ categories: [], institutions: [], availability: [], cost: 'any' })
  const reset = () => {
    setFilters(RESET)
    writeQuery(RESET)
    input.current?.focus()
  }
  const countLabel = `${total} ${total === 1 ? 'resource' : 'resources'}`
  const retryButton = (
    <Button onClick={retry} disabled={pending} variant="outline">
      <RefreshCw aria-hidden className={pending ? 'animate-spin' : ''} />
      {pending ? 'Retrying…' : 'Try again'}
    </Button>
  )

  return (
    <div className="grid gap-7 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="hidden lg:block" aria-label="Filters">
        <div className="border-line bg-card sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-2xl border px-5 pb-5">
          <div className="border-line-muted bg-card sticky top-0 z-10 mb-4 flex items-center justify-between border-b py-4">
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
              maxLength={QUERY_LIMIT}
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
              onBlur={() => writeQuery(filters, true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') update({ q: '' })
                if (e.key === 'Enter') {
                  writeQuery(filters, true)
                  resultsHeader.current?.focus({ preventScroll: true })
                }
              }}
              placeholder="Search equipment, spaces or institutions"
              className="border-line bg-card h-12 rounded-xl px-11"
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
            <Sheet>
              <SheetTrigger render={<Button variant="outline" className="h-12 rounded-xl lg:hidden" />}>
                <SlidersHorizontal aria-hidden />
                Filters
                {chips.length ? <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs">{chips.length}</span> : null}
              </SheetTrigger>
              <SheetContent side="left" className="max-w-[340px] gap-0 p-0 data-[side=left]:w-[90vw]">
                <SheetHeader className="border-line border-b p-4">
                  <SheetTitle>Filters</SheetTitle>
                  <SheetDescription className="sr-only">Filter the resource catalogue</SheetDescription>
                </SheetHeader>
                <div className="min-h-0 flex-1 overflow-y-auto p-5">{panel}</div>
                <SheetFooter className="border-line border-t p-4">
                  <SheetClose render={<Button />}>{resources ? `Show ${countLabel}` : 'Done'}</SheetClose>
                  <Button variant="outline" disabled={!chips.length} onClick={clearFilters}>Clear filters</Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        <div ref={resultsHeader} tabIndex={-1} className="mt-4 flex scroll-mt-24 flex-wrap items-center gap-2">
          {resources ? (
            <p role="status" aria-atomic="true" className="text-ink-muted mr-1 text-[13px]">
              {countLabel}{pageCount > 1 ? ` · Page ${page} of ${pageCount}` : ''}
            </p>
          ) : null}
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={c.remove}
              aria-label={`Remove filter: ${c.label}`}
              className="bg-accent text-accent-foreground hover:bg-primary/15 inline-flex max-w-full items-center gap-1.5 rounded-full py-1.5 pr-2 pl-3 text-xs font-medium transition-colors motion-safe:animate-in motion-safe:zoom-in-90"
            >
              <span className="truncate">{c.label}</span>
              <X className="size-3 shrink-0" aria-hidden />
            </button>
          ))}
        </div>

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
              title={index.length ? 'No matching resources' : 'No public resources yet'}
              description={index.length
                ? 'Try a broader search or remove a filter.'
                : 'Listings will appear here when institutions publish equipment or spaces.'}
              action={index.length ? <Button variant="outline" onClick={reset}>Reset search</Button> : retryButton}
            />
          </div>
        ) : (
          <>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((r) => (
                <ResourceCard
                  key={r.id}
                  resource={r}
                  href={`${basePath}/${r.id}${query ? `?from=${encodeURIComponent(query)}` : ''}`}
                  showFavorite={savedResourceIds !== null}
                  initialSaved={saved.has(r.id)}
                  className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300"
                />
              ))}
            </div>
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
