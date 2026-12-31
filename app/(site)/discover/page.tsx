import { RouteLink as Link } from '@/components/ui/route-link'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { PolicySummary, ApplyLinks } from '@/components/resource/campus-policy'
import { CampusMap } from '@/components/site/campus-map'
import { AvailabilityBadge } from '@/components/status-badge'
import { EmptyState } from '@/components/page-header'
import { ResourceImage } from '@/components/resource/resource-image'
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Columns2, Landmark, Search, SearchX, SlidersHorizontal } from 'lucide-react'
import { getDirectory } from '@/lib/resources/campus-queries'
import { publicLabs } from '@/lib/resources/campus-setup'
import { listListedResources } from '@/lib/resources/queries'
import { researchMatch, distanceKm } from '@/lib/resources/research'
import { applicationOptions } from '@/lib/resources/campus'
import { shortlistIds, shortlistHref, MAX_SHORTLIST } from '@/lib/resources/resource-id'
import { plannedTimes, readFilters, type Opening } from '@/lib/resources/catalogue'
import { createClient } from '@/lib/supabase/server'
import { formatDate, indiaDate } from '@/lib/format'

export const metadata = { title: 'Research discovery' }
export const dynamic = 'force-dynamic'
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function Discover({ searchParams }: Props) {
  const [query, directory, listings, facts] = await Promise.all([
    searchParams, getDirectory().catch(() => null), listListedResources().catch(() => null), publicLabs(),
  ])
  if (!directory || !listings || !facts) return <div className="container-page space-y-6 py-10">
    <h1 className="text-3xl font-semibold">Research discovery</h1>
    <EmptyState icon={SearchX} title="Research details are temporarily unavailable"
      description="Try again in a few minutes or look for instruments in the catalogue."
      action={<Link className={buttonVariants()} href="/explore">Explore the catalogue</Link>}/>
  </div>
  const field = (key: string) => {
    const value = query[key]
    return typeof value === 'string' ? value.trim().slice(0, 140) : ''
  }
  const filters = { q: field('q'), method: field('method'), sample: field('sample'), precision: field('precision') }
  const from = field('from')
  const audience = field('audience')
  const near = field('sort') === 'distance'
  const verified = field('verified') === 'yes'
  const open = field('open') === 'yes'
  const params = new URLSearchParams({ ...filters, from, audience })
  if (near) params.set('sort','distance')
  if (verified) params.set('verified','yes')
  if (open) params.set('open','yes')
  const date = readFilters(new URLSearchParams({date: field('date')})).date
  const day = date >= indiaDate() && date < '9999-12-31' ? date : indiaDate()
  params.set('date', day)
  const names = new Map(directory.institutions.map(i => [i.id, i]))
  const labs = new Map(facts.labs.map(l => [l.resource_id, l]))
  const pins = new Map(facts.profiles.map(p => [p.institution_id, p]))
  const policies = new Map(directory.policies.map(p => [p.resource_id, p]))
  const origin = pins.get(from)
  const home = names.get(from)
  const items = listings.flatMap(resource => {
    const policy = policies.get(resource.id)
    const campus = names.get(resource.institutionId ?? '')
    if (!policy || !campus || campus.id !== policy.institution_id) return []
    const lab = labs.get(resource.id)
    const pin = pins.get(campus.id)
    const distance = distanceKm(origin, pin)
    const methods = [lab?.methods, ...resource.useCases].filter(Boolean).join(' · ')
    const samples = [lab?.samples, ...resource.instructions.filter(line => /^sample prep(aration)?:/i.test(line))].filter(Boolean).join(' · ')
    const precision = [lab?.precision_note, ...resource.specs.filter(s =>
      /precision|resolution|accuracy|tolerance|sensitivity/i.test(s.label)).map(s => s.label + ' ' + s.value)].filter(Boolean).join(' · ')
    const listing = {
      title: resource.name, methods, samples, precision,
      overview: [resource.description, resource.category, campus.name, campus.city, lab?.lab, lab?.department,
        resource.location, ...resource.specs.map(s => s.label + ' ' + s.value)].join(' '),
    }
    return [{ resource, campus, lab, policy, distance, listing }]
  })
  const results = items.flatMap(item => {
    const { resource, policy, campus, listing } = item
    const options = applicationOptions(policy.mode)
    if (verified && !campus.domain || open && (resource.underRepair || resource.availability === 'unavailable')) return []
    if (audience === 'researcher' && !options.researcher || audience === 'visit' && !options.visit) return []
    if (audience === 'visit' && policy.mode === 'partners' && home && !campus.partners.includes(home.id)) return []
    const match = researchMatch(filters, listing)
    return match ? [{ ...item, ...match }] : []
  }).sort((a, b) => {
    const proximity = (a.distance ?? Infinity) - (b.distance ?? Infinity)
    const score = b.score - a.score
    return (near ? proximity || score : score || proximity) || a.resource.name.localeCompare(b.resource.name)
  })
  const perPage = 12
  const pages = Math.max(1, Math.ceil(results.length / perPage))
  const page = Math.max(1, Math.min(pages, Math.trunc(Number(field('page'))) || 1))
  const selected = shortlistIds(query.item).flatMap(id => items.filter(i => i.resource.id === id))
  const ids = selected.map(i => i.resource.id)
  const link = (chosen = ids, target = page, anchor = 'results') => {
    const next = new URLSearchParams(params)
    chosen.forEach(id => next.append('item',id))
    next.set('page',String(target))
    return '/discover?' + next + '#' + anchor
  }
  const client = await createClient()
  const windows = await Promise.all(selected.map(async ({ resource }) => {
    if (resource.underRepair || resource.availability === 'unavailable') return { kind: 'none' } as const
    const { data, error } = await client.rpc('catalogue_window', {
      p_resource: resource.id, p_day: day, p_from: null, p_until: null, p_minutes: 60,
    })
    return error ? null : data as unknown as Opening | null
  }))
  const count = [filters.method, filters.sample, filters.precision, audience, from, near, verified, open, day !== indiaDate()].filter(Boolean).length
  const reset = ids.length ? '/discover?' + new URLSearchParams(ids.map(id => ['item', id])) : '/discover'
  return <div className="min-h-[70vh] bg-canvas pb-14 wrap-anywhere">
    <header className="relative isolate overflow-hidden bg-[#20201f] text-white">
      <div aria-hidden className="absolute inset-y-0 right-0 -z-10 w-2/3 [mask-image:linear-gradient(to_right,transparent,black_45%)] sm:w-1/2 [[data-data-saver]_&]:hidden">
        <ResourceImage src="/images/arm.webp" alt="" sizes="50vw" className="object-cover object-center" priority />
        <div className="absolute inset-0 bg-linear-to-r from-[#20201f]/85 to-[#20201f]/75 md:from-[#20201f]/60 md:to-[#20201f]/20" />
      </div>
      <div className="container-page pt-9 pb-16 sm:pt-14 sm:pb-20">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-widest text-emphasis uppercase"><span className="h-0.5 w-6 bg-action"/>University labs</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-.055em] text-white sm:text-5xl lg:text-6xl">Research discovery</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-pretty text-white/85 sm:text-base">Find instruments for your experiment. Compare campus rates, access and one-hour openings.</p>
      </div>
    </header>
    <div className="container-page relative -mt-9 space-y-7 sm:-mt-10">
      <form key={params.toString()} role="search" action="/discover#results" className="surface-panel p-3 text-sm font-medium sm:px-5 sm:pt-4 sm:pb-2">
        {ids.map(id => <input key={id} type="hidden" name="item" value={id} />)}
        <div className="flex items-center gap-2 border-b border-line-muted pb-3 sm:gap-5">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <Search aria-hidden className="size-5 shrink-0 text-ink-muted" />
            <span className="sr-only">Research task or equipment</span>
            <input type="search" name="q" defaultValue={filters.q} maxLength={140} placeholder="Search instruments" className="min-h-11 w-full min-w-0 rounded-md px-1 text-base placeholder:text-ink-muted" />
          </label>
          <Button type="submit" aria-label="Find equipment" className="px-3 sm:px-5"><span className="hidden sm:inline">Find equipment</span><ArrowRight aria-hidden /></Button>
        </div>
        <details className="group" open={count > 0}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-md hover:text-link">
            <SlidersHorizontal aria-hidden className="size-4"/>Filters
            {count > 0 && <span className="rounded-full bg-teal-soft px-2 text-xs leading-5 text-link">{count}</span>}
            <span className="ml-auto text-xs font-normal text-ink-muted">Compare · {formatDate(day)}</span>
            <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180"/>
          </summary>
          <div className="grid gap-4 border-t border-line-muted py-4 motion-safe:animate-in motion-safe:fade-in sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid min-w-0 gap-2">Access
              <NativeSelect name="audience" defaultValue={audience} className="h-11">
                <option value="">All access policies</option><option value="researcher">Research applications</option>
                <option value="visit">Visiting students</option>
              </NativeSelect>
            </label>
            {(['method','sample','precision'] as const).map(key => <label key={key} className="grid min-w-0 gap-2">
              {{ method:'Method', sample:'Sample type', precision:'Precision and units' }[key]}
              <Input name={key} defaultValue={filters[key]} maxLength={140} placeholder={{method: 'Raman spectroscopy', sample: 'Thin films', precision: '0.1 nm'}[key]} className="h-11" />
            </label>)}
            <label className="grid min-w-0 gap-2">Starting campus
              <NativeSelect name="from" defaultValue={from} className="h-11">
                <option value="">Choose a university</option>
                {directory.institutions.map(i => <option key={i.id} value={i.id}>{i.name}{pins.get(i.id)?.latitude == null ? ' · no pin' : ''}</option>)}
              </NativeSelect>
            </label>
            <label className="grid min-w-0 gap-2">Sort
              <NativeSelect name="sort" defaultValue={near ? 'distance' : ''} className="h-11">
                <option value="">Best match</option><option value="distance">Closest to starting campus</option>
              </NativeSelect>
            </label>
            <label className="grid min-w-0 gap-2">Comparison date (IST)
              <Input type="date" className="h-11 min-w-0" name="date" min={indiaDate()} defaultValue={day} />
            </label>
            <div className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-2">
              <label className="flex min-h-11 items-center gap-2"><input className="size-5" type="checkbox" name="verified" value="yes" defaultChecked={verified} />Verified domains</label>
              <label className="flex min-h-11 items-center gap-2"><input className="size-5" type="checkbox" name="open" value="yes" defaultChecked={open} />Accepting requests</label>
              <Button type="submit" className="sm:ml-auto">Apply filters</Button>
              <Link className="inline-flex min-h-11 items-center text-link underline" href={reset}>Reset</Link>
            </div>
          </div>
        </details>
      </form>
      {origin?.latitude != null && origin.longitude != null && home ?
        <CampusMap name={home.name} lat={origin.latitude} lon={origin.longitude} />
        : near && <p role="status">Choose a starting campus with a published pin to sort by distance.</p>}
      {selected.length > 0 && <section id="comparison" className="scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Compare on {formatDate(day)}</h2>
          <Link className={buttonVariants({ variant: 'outline' })} href={shortlistHref(ids)}>Project shortlist</Link>
        </div>
        <div className={'grid gap-3 ' + (ids.length <= 2 ? 'sm:grid-cols-2' : ids.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2 xl:grid-cols-4')}>
          {selected.map(({ resource, campus, listing, policy }, index) => {
            const slot = windows[index]
            const timing = plannedTimes(readFilters(params), slot)
            return <article key={resource.id} className="surface-panel min-w-0 space-y-2 p-4 text-sm">
              <h3 className="font-semibold">{resource.name}</h3>
              <p>{campus.name}</p>
              <p>{listing.precision || 'Precision unspecified'}</p>
              <p className="rounded-lg bg-canvas px-3 py-2 font-semibold tabular-nums">{!slot ? 'Schedule unavailable' : slot.kind === 'none' ? 'No one-hour opening' : slot.start + '–' + slot.end + ' IST'}</p>
              <PolicySummary policy={policy} baseRate={resource.hourlyRate} />
              <div className="flex flex-wrap gap-x-4">
                <Link href={'/resources/' + resource.id + '?' + timing} className="inline-flex min-h-11 items-center text-link underline">Check session</Link>
                <Link href={link(ids.filter(id => id !== resource.id), page, ids.length > 1 ? 'comparison' : 'results')} className="inline-flex min-h-11 items-center text-link underline">Remove</Link>
              </div>
            </article>
          })}
        </div>
      </section>}
      <section id="results" className="scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{results.length} matching {results.length === 1 ? 'instrument' : 'instruments'}</h2>
            {(filters.q || count > 0) && <p className="mt-1 text-sm text-ink-muted">{filters.q && '“' + filters.q + '” '}{count > 0 && count + (count === 1 ? ' filter' : ' filters')} <Link className="ml-2 inline-flex min-h-11 items-center text-link underline" href={reset}>Clear search</Link></p>}
          </div>
          {!!selected.length && <a href="#comparison" className="inline-flex min-h-11 items-center text-link underline">Compare selected ({ids.length})</a>}
        </div>
        {home && <p className="text-sm text-ink-muted">Distances run in a straight line from {home.name} between published campus pins.</p>}
        {!results.length && <EmptyState icon={SearchX} title={items.length ? 'No instruments match this search' : 'No lab listings yet'}
          description={items.length ? 'Try another method or remove a sample filter.' : 'Browse the catalogue for other resources while universities publish their lab details.'}
          action={<Link href={items.length ? reset : '/explore'} className={buttonVariants()}>{items.length ? 'Show all instruments' : 'Explore the catalogue'}</Link>}/>}
        <div className={'grid gap-4 md:grid-cols-2 ' + (results.length > 2 ? 'xl:grid-cols-3' : '')}>
          {results.slice((page-1)*perPage,page*perPage).map(({ resource, campus, policy, lab, distance, reason, listing }) => {
            const pin = pins.get(campus.id)
            const chosen = ids.includes(resource.id)
            return <article key={resource.id} className="surface-panel group/card flex min-w-0 flex-col text-sm transition-shadow hover:shadow-md">
              {resource.image && <div className="relative aspect-[2/1] overflow-hidden rounded-t-xl [[data-data-saver]_&]:hidden">
                <ResourceImage src={resource.image} alt="" sizes="(min-width:1280px) 390px, (min-width:768px) 48vw, 95vw" className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/card:scale-[1.03]" />
              </div>}
              <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="eyebrow">{resource.category}</span>
                <AvailabilityBadge availability={resource.availability} underRepair={!!resource.underRepair} />
              </div>
              <h3 className="text-xl font-semibold">
                <Link href={'/resources/' + resource.id} className="flex min-h-11 items-center justify-between gap-2 leading-tight tracking-tight hover:text-link">{resource.name}<ArrowUpRight className="size-5 shrink-0" aria-hidden/></Link>
              </h3>
              <Link href={'/universities/' + campus.id} className="inline-flex min-h-11 items-center gap-2 text-link hover:underline">
                <Landmark aria-hidden className="size-4 shrink-0"/>{campus.name}{campus.domain && ' · Verified domain'}{distance != null && ' · ' + distance.toFixed(1) + ' km'}
              </Link>
              {lab && <p className="font-medium">{lab.department} · {lab.lab}</p>}
              {reason && <p className="text-ink-muted">Matched on {reason}</p>}
              {(listing.methods || listing.samples || listing.precision) && <details className="border-y border-line-muted">
                <summary className="cursor-pointer py-3 font-medium">Technical details</summary>
                <dl className="grid gap-2 pb-4 text-ink-muted">
                {listing.methods && <div><dt className="font-medium">Methods and uses</dt><dd>{listing.methods}</dd></div>}
                {listing.samples && <div><dt className="font-medium">Samples</dt><dd>{listing.samples}</dd></div>}
                {listing.precision && <div><dt className="font-medium">Precision</dt><dd>{listing.precision}</dd></div>}
                </dl>
              </details>}
              <div className="mt-auto pt-2"><PolicySummary policy={policy} baseRate={resource.hourlyRate} /></div>
              <ApplyLinks institution={campus.id} resource={resource.id} mode={policy.mode} />
              <div className="mt-2 flex flex-wrap gap-2">
                {(chosen || ids.length < MAX_SHORTLIST) ? <Link className={buttonVariants({ variant: chosen ? 'secondary' : 'default', className: 'w-full whitespace-normal' })}
                  href={link(chosen ? ids.filter(id => id !== resource.id) : [...ids,resource.id], page, chosen && ids.length === 1 ? 'results' : 'comparison')}>
                  {chosen ? <Check aria-hidden/> : <Columns2 aria-hidden/>}{chosen ? 'Remove from comparison' : 'Add to comparison'}
                </Link> : <a className="py-3 text-link underline" href="#comparison">Remove an instrument to compare another</a>}
              </div>
              {pin?.latitude != null && pin.longitude != null && <CampusMap name={campus.name} lat={pin.latitude} lon={pin.longitude} />}
              </div>
            </article>
          })}
        </div>
        {pages > 1 && <nav aria-label="Discovery pages" className="flex flex-wrap items-center justify-center gap-4">
          {page > 1 && <Link className={buttonVariants({variant:'outline'})} href={link(ids,page-1)}>Previous</Link>}
          <span>{page} of {pages}</span>
          {page < pages && <Link className={buttonVariants({variant:'outline'})} href={link(ids,page+1)}>Next</Link>}
        </nav>}
      </section>
    </div>
  </div>
}
