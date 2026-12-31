import type { Metadata } from 'next'
import { ArrowUpRight, Building2, ChevronRight, Search, SearchX } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { directoryResults } from '@/lib/resources/campus'
import { CampusMap } from '@/components/site/campus-map'
import { coordinates } from '@/lib/resources/research'
import { getDirectory, getResearchDirectory } from '@/lib/resources/campus-queries'

export const metadata: Metadata = {
  title: 'Universities',
  description: 'Find a university by city or department and check who can apply for its research equipment.',
}

export default async function Universities({
  searchParams,
}: { searchParams: Promise<{ q?: string; audience?: string }> }) {
  const [params, directory, research] = await Promise.all([searchParams, getDirectory().catch(() => null), getResearchDirectory().catch(() => null)])
  const term = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : ''
  const audience = params.audience === 'visit' || params.audience === 'researcher' ? params.audience : ''
  const results = directory ? directoryResults(directory, term, audience) : []
  return (
    <div className="min-h-[70vh] bg-canvas">
      <div className="container-page space-y-6 py-8 lg:py-12">
        <PageHeader
          title="Universities"
          description="Join your own campus or find equipment at a university that welcomes visiting students and researchers."
          actions={<Link className={buttonVariants({ variant: 'outline' })} href="/access?kind=institution">Register a university <ArrowUpRight aria-hidden /></Link>}
        />
        <Link href="/discover" className="inline-flex min-h-11 items-center gap-2 font-medium text-link underline">Compare research capabilities across campuses <ArrowUpRight aria-hidden size={16} /></Link>
        <CampusMap campuses={results.flatMap(({ campus }) => {
          const point = coordinates(research?.brands.find(b => b.institution_id === campus.id))
          return point ? [{ id: campus.id, name: campus.name, ...point }] : []
        })} />
        <form action="/universities" className="surface-panel grid items-end gap-3 p-4 text-sm font-medium md:grid-cols-[1fr_15rem_auto]">
          <label className="grid gap-2">University, city or department
            <Input type="search" name="q" defaultValue={term} maxLength={100} className="h-11" />
          </label>
          <label className="grid gap-2">Access
            <NativeSelect name="audience" defaultValue={audience} className="h-11">
              <option value="">All universities</option>
              <option value="visit">Visiting students</option>
              <option value="researcher">Research applications</option>
            </NativeSelect>
          </label>
          <button className={buttonVariants()}><Search aria-hidden />Search</button>
        </form>
        {!directory ? <p role="alert">The directory is unavailable. Reload this page to try again.</p> : <>
          <div className="flex items-center justify-between gap-3 text-sm">
            <h2 className="font-semibold">{results.length} {results.length === 1 ? 'university' : 'universities'}</h2>
            {(term || audience) && <Link href="/universities" className="inline-flex min-h-11 items-center text-link underline">Clear filters</Link>}
          </div>
          {results.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {results.map(({ campus, visit, researcher }) => (
                <Link key={campus.id} href={'/universities/' + campus.id} className="surface-panel group flex flex-col gap-4 p-5 wrap-anywhere transition-colors hover:border-action">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-navy p-3 text-emphasis"><Building2 aria-hidden /></div>
                    <div className="min-w-0">
                      <h3 className="text-xl font-semibold tracking-tight group-hover:text-teal">{campus.name}</h3>
                      {campus.city && <p className="text-sm text-ink-muted">{campus.city}</p>}
                    </div>
                    <ChevronRight aria-hidden className="ml-auto shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
                  </div>
                  {campus.departments.length > 0 && <p className="text-sm leading-6 text-ink-muted">{campus.departments.slice(0, 4).join(' · ')}
                    {campus.departments.length > 4 && ' +' + (campus.departments.length - 4)}
                  </p>}
                  <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line-muted pt-3 text-xs font-medium">
                    <span className="mr-auto text-sm">{campus.resource_count} {campus.resource_count === 1 ? 'resource' : 'resources'}</span>
                    {visit && <span className="rounded-md bg-teal-soft px-2 py-1 text-teal">Visiting students</span>}
                    {researcher && <span className="rounded-md bg-teal-soft px-2 py-1 text-teal">Research applications</span>}
                    {!visit && !researcher && campus.resource_count > 0 && <span className="text-ink-muted">Campus only</span>}
                  </div>
                </Link>
              ))}
            </div>
          ) : <EmptyState icon={SearchX} title="No universities found" description={term || audience ? 'Try a different name or remove the access filter.' : 'No university profiles are currently available.'} />}
        </>}
      </div>
    </div>
  )
}
