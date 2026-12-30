import { RouteLink as Link } from '@/components/ui/route-link'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { PolicySummary, ApplyLinks } from '@/components/resource/campus-policy'
import { CampusMap } from '@/components/site/campus-map'
import { AvailabilityBadge } from '@/components/status-badge'
import { PageHeader } from '@/components/page-header'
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
  if (!directory || !listings || !facts) return <div className="container-page py-10">
    <h1 className="text-2xl font-semibold">Research discovery</h1>
    <p role="alert">Research details are temporarily unavailable.</p>
    <Link className="inline-flex min-h-11 items-center text-link underline" href="/explore">Explore the catalogue</Link>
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
  return <div className="container-page min-h-[70vh] space-y-6 py-8 wrap-anywhere">
    <PageHeader title="Research discovery" description="Search by experiment, sample or method. Compare published rates and one-hour openings across campuses." />
    <form action="/discover" className="surface-panel grid gap-4 p-5 text-sm font-medium md:grid-cols-3">
      {ids.map(id => <input key={id} type="hidden" name="item" value={id} />)}
      <label className="grid min-w-0 gap-2 md:col-span-2">Research task or equipment
        <Input type="search" name="q" defaultValue={filters.q} maxLength={140} placeholder="Surface imaging, Raman, microscope…" className="h-11" />
      </label>
      <label className="grid min-w-0 gap-2">Access
        <NativeSelect name="audience" defaultValue={audience} className="h-11">
          <option value="">All access policies</option><option value="researcher">Research applications</option>
          <option value="visit">Visiting students</option>
        </NativeSelect>
      </label>
      {(['method','sample','precision'] as const).map(key => <label key={key} className="grid min-w-0 gap-2">
        {{ method:'Method', sample:'Sample type', precision:'Precision and units' }[key]}
        <Input name={key} defaultValue={filters[key]} maxLength={140} className="h-11" />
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
        <Button type="submit">Find equipment</Button>
        <Link className="inline-flex min-h-11 items-center text-link underline" href="/discover">Reset</Link>
      </div>
    </form>
    {origin?.latitude != null && origin.longitude != null && home ?
      <CampusMap name={home.name} lat={origin.latitude} lon={origin.longitude} />
      : near && <p role="status">Choose a starting campus with a published pin to sort by distance.</p>}
    {selected.length > 0 && <section id="comparison" className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Compare on {formatDate(day)}</h2>
        <Link className={buttonVariants({ variant: 'outline' })} href={shortlistHref(ids)}>Project shortlist</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {selected.map(({ resource, campus, listing, policy }, index) => {
          const slot = windows[index]
          const timing = plannedTimes(readFilters(params), slot)
          return <article key={resource.id} className="surface-panel min-w-0 space-y-2 p-4 text-sm">
            <h3 className="font-semibold">{resource.name}</h3>
            <p>{campus.name}</p>
            <p>{listing.precision || 'Precision unspecified'}</p>
            <p>{!slot ? 'Schedule unavailable' : slot.kind === 'none' ? 'No one-hour opening' : slot.start + '–' + slot.end + ' IST'}</p>
            <PolicySummary policy={policy} baseRate={resource.hourlyRate} />
            <div className="flex flex-wrap gap-x-4">
              <Link href={'/resources/' + resource.id + '?' + timing} className="inline-flex min-h-11 items-center text-link underline">Check session</Link>
              <Link href={link(ids.filter(id => id !== resource.id),page,'comparison')} className="inline-flex min-h-11 items-center text-link underline">Remove</Link>
            </div>
          </article>
        })}
      </div>
    </section>}
    <section id="results" className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{results.length} matching instruments</h2>
        {!!selected.length && <a href="#comparison" className="inline-flex min-h-11 items-center text-link underline">Compare selected ({ids.length})</a>}
      </div>
      {home && <p className="text-sm text-ink-muted">Distances run in a straight line from {home.name} between published campus pins.</p>}
      {!results.length && <p>Try a broader method or remove a sample filter. Some laboratories have yet to publish their capabilities.</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {results.slice((page-1)*perPage,page*perPage).map(({ resource, campus, policy, lab, distance, reason, listing }) => {
          const pin = pins.get(campus.id)
          const chosen = ids.includes(resource.id)
          return <article key={resource.id} className="surface-panel flex min-w-0 flex-col gap-3 p-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="eyebrow">{resource.category}</span>
              <AvailabilityBadge availability={resource.availability} underRepair={!!resource.underRepair} />
            </div>
            <h3 className="text-xl font-semibold">
              <Link href={'/resources/' + resource.id} className="inline-flex min-h-11 items-center hover:underline">{resource.name}</Link>
            </h3>
            <Link href={'/universities/' + campus.id} className="inline-flex min-h-11 items-center text-link underline">
              {campus.name}{campus.domain && ' · Verified domain'}{distance != null && ' · ' + distance.toFixed(1) + ' km'}
            </Link>
            {lab && <p className="font-medium">{lab.department} · {lab.lab}</p>}
            {reason && <p className="text-ink-muted">Matched on {reason}</p>}
            <dl className="grid gap-2">
              {listing.methods && <div><dt className="font-medium">Methods and uses</dt><dd>{listing.methods}</dd></div>}
              {listing.samples && <div><dt className="font-medium">Samples</dt><dd>{listing.samples}</dd></div>}
              {listing.precision && <div><dt className="font-medium">Precision</dt><dd>{listing.precision}</dd></div>}
            </dl>
            <PolicySummary policy={policy} baseRate={resource.hourlyRate} />
            <ApplyLinks institution={campus.id} resource={resource.id} mode={policy.mode} />
            <div className="mt-auto flex flex-wrap gap-2">
              {(chosen || ids.length < MAX_SHORTLIST) && <Link className={buttonVariants({ variant: 'outline' })}
                href={link(chosen ? ids.filter(id => id !== resource.id) : [...ids,resource.id], page, 'comparison')}>
                {chosen ? 'Remove from comparison' : 'Add to comparison'}
              </Link>}
            </div>
            {pin?.latitude != null && pin.longitude != null && <CampusMap name={campus.name} lat={pin.latitude} lon={pin.longitude} />}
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
}
