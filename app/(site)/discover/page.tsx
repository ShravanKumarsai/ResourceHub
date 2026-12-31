import { Search, SearchX } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { PolicySummary } from '@/components/resource/campus-policy'
import { AvailabilityBadge } from '@/components/status-badge'
import { getDirectory, getCampusResources, getResearchDirectory } from '@/lib/resources/campus-queries'
import { applicationOptions } from '@/lib/resources/campus'
import { coordinates, distanceKm, recommend } from '@/lib/resources/research'
import { getVerifiedViewer } from '@/lib/auth/server'
import { indiaDate, formatPrice } from '@/lib/format'

export const metadata = { title: 'Research capabilities' }
type Fit = { allowed: boolean; rate: number | null; slot: { start: string; end: string } | null }

export default async function Discover({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [params, research, directory, resources, viewer] = await Promise.all([
    searchParams,
    getResearchDirectory().catch(() => null),
    getDirectory().catch(() => null),
    getCampusResources(undefined, true).catch(() => null),
    getVerifiedViewer().catch(() => null),
  ])
  const value = (k: string) => (typeof params[k] === 'string' ? params[k].trim().slice(0, 160) : '')
  const q = value('q')
  const fields = ['method', 'samples', 'resolution'] as const
  const labels = { method: 'Testing method', samples: 'Compatible sample', resolution: 'Precision or units' }
  const requested = value('date')
  const day =
    /^\d{4}-\d{2}-\d{2}$/.test(requested) &&
    requested >= indiaDate() &&
    Number.isFinite(Date.parse(requested)) &&
    requested === new Date(requested).toISOString().slice(0, 10)
      ? requested
      : indiaDate()
  const campuses = new Map(directory?.institutions.map((c) => [c.id, c]))
  const pins = new Map(research?.brands.map((b) => [b.institution_id, coordinates(b)]))
  const origin = pins.get(value('origin')) ?? null
  const labs = new Map(research?.labs.map((l) => [l.id, l]))
  const capabilities = new Map(research?.capabilities.map((c) => [c.resource_id, c]))
  const policies = new Map(directory?.policies.map((p) => [p.resource_id, p]))
  const results = (resources ?? [])
    .flatMap((resource) => {
      const campus = campuses.get(resource.institution_id)
      const cap = capabilities.get(resource.id)
      const lab = cap && labs.get(cap.lab_id)
      const policy = policies.get(resource.id)
      const options = applicationOptions(policy?.mode ?? 'internal')
      if (
        !campus ||
        (value('campus') && value('campus') !== campus.id) ||
        (value('lab') && value('lab') !== lab?.id) ||
        (value('audience') === 'researcher' && !options.researcher) ||
        (value('audience') === 'visit' && !options.visit) ||
        fields.some((field) => value(field) && !cap?.[field].toLowerCase().includes(value(field).toLowerCase()))
      )
        return []
      const match = recommend(
        q,
        resource.name,
        [
          campus.name,
          campus.city,
          resource.category,
          resource.description,
          resource.use_cases,
          resource.highlights,
          cap?.method,
          cap?.samples,
          cap?.resolution,
          lab?.name,
          lab?.department,
        ].join(' '),
      )
      if (q && !match.score) return []
      const distance = distanceKm(origin, pins.get(campus.id) ?? null)
      return [{ resource, campus, cap, lab, policy, distance, ...match }]
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.distance ?? Infinity) - (b.distance ?? Infinity) ||
        a.resource.name.localeCompare(b.resource.name),
    )
  const pages = Math.ceil(results.length / 9)
  const page = Math.max(1, Math.min(pages, Math.floor(Number(value('page'))) || 1))
  const paginate = (to: number) =>
    '/discover?' +
    new URLSearchParams({
      ...Object.fromEntries(
        ['q', 'date', 'campus', 'lab', 'origin', 'audience', ...fields].map((k) => [k, value(k)]),
      ),
      page: String(to),
    })
  const rows = await Promise.all(
    results.slice((page - 1) * 9, page * 9).map(async (row) => {
      const fit = viewer?.user
        ? await viewer.supabase.rpc('catalogue_fit', {
            p_resource: row.resource.id,
            p_day: day,
            p_from: null,
            p_until: null,
            p_minutes: 60,
          })
        : null
      return { ...row, fit: fit?.data as Fit | null }
    }),
  )
  return (
    <div className="container-page min-h-[70vh] space-y-6 py-8 wrap-anywhere">
      <PageHeader
        title="Research capabilities"
        description="Describe your experiment or filter university-verified methods. Confirm compatibility with the lab before preparing a sample."
        actions={
          <Link href="/universities" className="text-sm text-link underline">
            Universities and map
          </Link>
        }
      />
      <form action="/discover" className="surface-panel space-y-4 p-4 text-sm font-medium sm:p-6">
        <label className="grid gap-2">
          What are you trying to do?
          <Input
            name="q"
            type="search"
            defaultValue={q}
            maxLength={160}
            placeholder="Analyse the surface of a metal sample"
            className="h-12"
          />
        </label>
        <div className="grid gap-3 md:grid-cols-3 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_select]:h-11 [&_input]:h-11">
          {fields.map((key) => (
            <label key={key}>
              {labels[key]}
              <Input name={key} maxLength={160} defaultValue={value(key)} />
            </label>
          ))}
          <label>
            University
            <NativeSelect name="campus" defaultValue={value('campus')}>
              <option value="">All universities</option>
              {directory?.institutions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label>
            Laboratory
            <NativeSelect name="lab" defaultValue={value('lab')}>
              <option value="">All laboratories</option>
              {research?.labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · {campuses.get(l.institution_id)?.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label>
            Applications
            <NativeSelect name="audience" defaultValue={value('audience')}>
              <option value="">All applicants</option>
              <option value="researcher">Researchers</option>
              <option value="visit">Visiting students</option>
            </NativeSelect>
          </label>
          <label>
            Distance from
            <NativeSelect name="origin" defaultValue={value('origin')}>
              <option value="">
                {[...pins.values()].some(Boolean) ? 'Choose starting campus' : 'No locations published yet'}
              </option>
              {directory?.institutions
                .filter((c) => pins.get(c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </NativeSelect>
          </label>
          <label>
            Check one hour (IST)
            <Input type="date" name="date" min={indiaDate()} defaultValue={day} />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <button type="submit" className={buttonVariants()}>
              <Search aria-hidden />
              Compare
            </button>
            <Link className="inline-flex min-h-11 items-center text-link underline" href="/discover">
              Clear
            </Link>
          </div>
        </div>
      </form>
      {!directory || !research || !resources ? (
        <p role="alert">Research listings are unavailable. Try again shortly.</p>
      ) : (
        <>
          <h2 className="text-xl font-semibold">
            {results.length} {results.length === 1 ? 'option' : 'options'}
          </h2>
          <p className="text-sm leading-6 text-ink-muted">
            {q && 'Suggestions use matching words and related methods. '}
            {origin && 'Distances are straight-line estimates. '}
            {viewer?.user
              ? 'Personal openings depend on current access and training. Confirm on the resource page.'
              : 'Sign in to see personal eligibility and available times. Public labels show whether requests are open.'}
          </p>
          {!rows.length ? (
            <EmptyState
              icon={SearchX}
              title="No matching equipment"
              description="Try fewer search terms or remove a capability filter. Only labs that publish matching details appear under these filters."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map(({ resource, campus, lab, cap, policy, reasons, distance, fit }) => (
                <article key={resource.id} className="surface-panel flex min-w-0 flex-col gap-4 p-5 text-sm">
                  <Link href={'/universities/' + campus.slug} className="text-link hover:underline">
                    {campus.name}
                  </Link>
                  <h3 className="text-lg font-semibold">{resource.name}</h3>
                  <div>
                    <AvailabilityBadge availability={resource.availability} underRepair={resource.under_repair} />
                  </div>
                  {reasons.length > 0 && <p className="text-ink-muted">Suggested for {reasons.join(' · ')}</p>}
                  {origin && (
                    <p>{distance === null ? 'Distance unknown' : distance + ' km from starting campus'}</p>
                  )}
                  {lab && cap && (
                    <div className="space-y-2 rounded-lg bg-canvas p-3">
                      <p className="font-medium">
                        {lab.department} · {lab.name}
                      </p>
                      <p>{cap.method}</p>
                      {cap.samples && <p>Samples · {cap.samples}</p>}
                      {cap.resolution && <p>Precision · {cap.resolution}</p>}
                    </div>
                  )}
                  <PolicySummary policy={policy} baseRate={Number(resource.hourly_rate)} />
                  {viewer?.user && (
                    <p>
                      {!fit
                        ? 'Personal availability unavailable'
                        : !fit.allowed
                          ? 'Access required for this time'
                          : fit.slot
                            ? 'Open ' +
                              fit.slot.start +
                              '–' +
                              fit.slot.end +
                              ' IST · ' +
                              formatPrice(Number(fit.rate))
                            : 'No eligible one-hour opening found'}
                    </p>
                  )}
                  <Link
                    href={'/resources/' + resource.id}
                    className={buttonVariants({ variant: 'outline', className: 'mt-auto' })}
                  >
                    Check details
                  </Link>
                </article>
              ))}
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Research results" className="flex items-center gap-4">
              {page > 1 && (
                <Link className="text-link underline" href={paginate(page - 1)}>
                  Previous
                </Link>
              )}
              {page} / {pages}
              {page < pages && (
                <Link className="text-link underline" href={paginate(page + 1)}>
                  Next
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  )
}
