import { workspaceInfo } from '@/components/app/workspace-frame'
import { CampusList } from './campus-list'
import { TaskGuide } from '@/components/app/task-guide'
import type { Metadata } from 'next'
import { ArrowUpRight, Search } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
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
  const [params, directory, workspace] = await Promise.all([searchParams, getDirectory().catch(() => null), workspaceInfo()])
  const term = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : ''
  const audience = params.audience === 'visit' || params.audience === 'researcher' ? params.audience : ''
  const homes = workspace?.homeCampuses ?? []
  const results = directory ? directoryResults(directory, '', '').map(({campus:c, visit, researcher})=>({
    id:c.id, name:c.name, home:homes.includes(c.id), partner:c.partners.some(id=>homes.includes(id)),
    visit, researcher, city:c.city, subjects:c.subjects ?? [], departments:c.departments, domain:c.domain,
    available:c.available, count:c.resource_count, days:c.review_days, mark:c.mark,
  })).sort((a,b)=>Number(b.home)-Number(a.home)) : []
  return (
    <div className="min-h-[70vh] bg-canvas">
      <div className="container-page space-y-4 py-5 sm:space-y-6 sm:py-8 lg:py-12">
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
        <form action="/universities" className="surface-panel grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 p-3 text-sm font-medium sm:p-4 lg:grid-cols-[minmax(0,1fr)_14rem_auto]">
          <label className="col-span-full grid min-w-0 gap-2 lg:col-span-1">University, city or department
            <Input type="search" name="q" placeholder="Search by name, city or subject" defaultValue={term} maxLength={100} className="h-11" />
          </label>
          <label className="grid min-w-0 grid-cols-1 gap-2">Access
            <NativeSelect name="audience" defaultValue={audience} className="h-11">
              <option value="">All universities</option>
              <option value="visit">Visiting students</option>
              <option value="researcher">Research applications</option>
            </NativeSelect>
          </label>
          <button className={buttonVariants({className:'max-sm:size-11 max-sm:px-0'})}><Search aria-hidden /><span className="max-sm:sr-only">Search</span></button>
        </form>
        {!directory ? <p role="alert">The directory is unavailable. Reload this page to try again.</p> :
          <CampusList key={JSON.stringify([term,audience,workspace?.userId])} campuses={results} term={term} audience={audience} account={workspace?.userId ?? 'guest'}/>}
        <div className="flex flex-wrap justify-between gap-x-5 border-t border-line text-sm font-medium text-link">
          <Link className="inline-flex min-h-11 items-center gap-2 hover:underline" href="/discover">Search research capabilities <ArrowUpRight aria-hidden size={16} /></Link>
          <Link className="inline-flex min-h-11 items-center gap-2 hover:underline" href="/access?kind=institution">Register a university <ArrowUpRight aria-hidden size={16} /></Link>
        </div>
      </div>
    </div>
  )
}
