import { TaskGuide } from '@/components/app/task-guide'
import type { Metadata } from 'next'
import { ArrowUpRight, Building2, ChevronRight, Search, SearchX } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { directoryResults } from '@/lib/resources/campus'
import { getDirectory } from '@/lib/resources/campus-queries'

export const metadata: Metadata = {
  title: 'Universities',
  description: 'Find a university by city or department and check who can apply for its research equipment.',
}

export default async function Universities({
  searchParams,
}: { searchParams: Promise<{ q?: string; audience?: string }> }) {
  const [params, directory] = await Promise.all([searchParams, getDirectory().catch(() => null)])
  const term = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : ''
  const audience = params.audience === 'visit' || params.audience === 'researcher' ? params.audience : ''
  const results = directory ? directoryResults(directory, term, audience) : []
  return (
    <div className="min-h-[70vh] bg-canvas">
      <div className="container-page space-y-6 py-8 lg:py-12">
        <PageHeader
          title="Universities"
          description="Find a campus, check who can use its equipment and apply for access."
          actions={<Link className={buttonVariants({ variant: 'outline' })} href="/access">My applications <ArrowUpRight aria-hidden /></Link>}
        />
        <TaskGuide title="Which access route should I use?" steps={[
          ['Your own university', 'Choose your university and select “Join as a student”. Your college verifies your enrollment.'],
          ['Visiting student', 'Filter for visiting students and select equipment. Your home college endorses the visit before the host reviews it.'],
          ['Independent research', 'Filter for research applications. Choose equipment and send the university your proposal and dates.'],
        ]} />
        <form action="/universities" className="surface-panel grid items-end gap-3 p-4 text-sm font-medium lg:grid-cols-[minmax(0,1fr)_14rem_auto]">
          <label className="grid gap-2">University, city or department
            <Input type="search" name="q" placeholder="Search by name, city or subject" defaultValue={term} maxLength={100} className="h-11" />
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
            <div className="grid gap-4 lg:grid-cols-2">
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
        <div className="flex flex-wrap justify-between gap-x-5 border-t border-line text-sm font-medium text-link">
          <Link className="inline-flex min-h-11 items-center gap-2 hover:underline" href="/discover">Search research capabilities <ArrowUpRight aria-hidden size={16} /></Link>
          <Link className="inline-flex min-h-11 items-center gap-2 hover:underline" href="/access?kind=institution">Register a university <ArrowUpRight aria-hidden size={16} /></Link>
        </div>
      </div>
    </div>
  )
}
