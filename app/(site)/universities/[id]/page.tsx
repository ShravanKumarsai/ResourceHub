import { workspaceInfo } from '@/components/app/workspace-frame'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CampusMap } from '@/components/site/campus-map'
import { ClipboardList, Building2, Network, ArrowLeft, ArrowUpRight, BadgeCheck, ChevronRight, Mail, MapPin } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { AvailabilityBadge } from '@/components/status-badge'
import { SectionCard } from '@/components/page-header'
import { ApplyLinks, PolicySummary } from '@/components/resource/campus-policy'
import { getDirectory, getCampusResources } from '@/lib/resources/campus-queries'
import { accessHref } from '@/lib/auth/intent'
import { applicationOptions, websiteUrl } from '@/lib/resources/campus'
import { publicLabs } from '@/lib/resources/campus-setup'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const directory = await getDirectory().catch(() => null)
  return { title: directory?.institutions.find(campus => campus.id === id || campus.slug === id)?.name ?? 'University profile' }
}

export default async function University({ params }: Props) {
  const { id: key } = await params
  const directory = await getDirectory().catch(() => null)
  if (!directory) return <p className="container-page py-12" role="alert">University profiles are unavailable. Reload this page to try again.</p>
  const campus = directory.institutions.find(i => i.id === key) ?? directory.institutions.find(i => i.slug === key)
  if (!campus) notFound()
  const id = campus.id
  const [resources, info, workspace] = await Promise.all([getCampusResources(id).catch(() => null), publicLabs(id), workspaceInfo()])
  const member = workspace?.studentCampuses.includes(id)
  const brand = info?.profiles[0]
  const labs = new Map(info?.labs.map(l => [l.resource_id, l]))
  const color = { orange: 'bg-orange-700', blue: 'bg-blue-700', teal: 'bg-teal-700', rose: 'bg-rose-700' }
  const website = websiteUrl(campus.website)
  const partners = directory.institutions.filter(item => campus.partners.includes(item.id))
  const policies = directory.policies.filter(p => p.institution_id === id)
  const resourcePolicies = new Map(policies.map(p => [p.resource_id, p]))
  const acceptsVisits = policies.some(p => applicationOptions(p.mode).visit)
  const acceptsResearch = policies.some(p => applicationOptions(p.mode).researcher)
  const query = new URLSearchParams({ institution: campus.name }).toString()

  return (
    <div className="container-page space-y-6 py-5 wrap-anywhere lg:py-8">
      <Link href="/universities" className="inline-flex min-h-11 items-center gap-2 text-sm text-link hover:underline">
        <ArrowLeft size={16} aria-hidden />All universities
      </Link>
      <header className="rounded-2xl bg-navy p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {brand?.mark && <span className={`rounded-lg px-3 py-2 font-bold tracking-widest ${color[brand.accent]}`}>{brand.mark}</span>}
          {campus.city && <span className="inline-flex items-center gap-1.5"><MapPin size={16} aria-hidden />{campus.city}</span>}
          {campus.domain && <span className="inline-flex items-center gap-1.5"><BadgeCheck size={16} aria-hidden className="text-emphasis" />Verified domain · {campus.domain}</span>}
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{campus.name}</h1>
        {campus.description && <p className="mt-3 max-w-3xl text-sm leading-6 text-white/80">{campus.description}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          {member ? <Link href="/student/dashboard" className={buttonVariants()}>Student dashboard <ArrowUpRight aria-hidden /></Link> :
            <Link href={accessHref('/access', { kind: 'student', institution: id })} className={buttonVariants()}>Join as a student <ArrowUpRight aria-hidden /></Link>}
          <a href="#equipment" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4">Explore resources</a>
          {website && <a href={website} rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm hover:underline">University website <ArrowUpRight size={16} aria-hidden /></a>}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4 lg:col-start-2 lg:row-start-1">
          <SectionCard icon={<ClipboardList />} title="How to apply" bodyClassName="space-y-3 text-sm leading-6">
            {member ? <p>You already have student or visiting access here. Check each listing for training and booking requirements.</p> :
              <p><strong>Campus students</strong> need enrollment approval from {campus.name}.</p>}
            {acceptsVisits && <p><strong>Visiting students</strong> need an endorsement from their home institution and approval here. Some equipment is limited to partners.</p>}
            {acceptsResearch && <p><strong>Researchers</strong> can select equipment below and submit a project proposal with dates for review.</p>}
            {campus.review_days && <p>Expected review within {campus.review_days} {campus.review_days === 1 ? 'day' : 'days'}.</p>}
            <Link href="/access" className="inline-flex min-h-11 items-center gap-1 text-link underline">Track applications <ChevronRight size={16} aria-hidden /></Link>
            {campus.support_email && <a className="flex min-h-11 items-center gap-2 text-link hover:underline" href={'mailto:' + campus.support_email}>
              <Mail size={16} className="shrink-0" aria-hidden />{campus.support_email}
            </a>}
          </SectionCard>
          {brand?.latitude != null && brand.longitude != null && <SectionCard icon={<MapPin />} title="Campus location">
            <CampusMap name={campus.name} lat={brand.latitude} lon={brand.longitude}/>
          </SectionCard>}
          {campus.departments.length > 0 && <SectionCard icon={<Building2 />} title="Departments">
            <ul className="flex flex-wrap gap-2">{campus.departments.map(dept => <li key={dept} className="rounded-md bg-canvas px-2 py-1 text-sm">{dept}</li>)}</ul>
          </SectionCard>}
          {partners.length > 0 && <SectionCard icon={<Network />} title="Partner institutions">
            {partners.map(partner => <Link key={partner.id} className="flex min-h-11 items-center justify-between gap-2 text-sm text-link hover:underline" href={'/universities/' + partner.id}>
              {partner.name} <ChevronRight size={16} aria-hidden className="shrink-0" />
            </Link>)}
          </SectionCard>}
        </div>
        <section id="equipment" className="min-w-0 scroll-mt-24 space-y-4 lg:col-start-1 lg:row-start-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-tight">Resources ({resources?.length ?? campus.resource_count})</h2>
            {resources?.length ? <Link href={'/explore?' + query} className="inline-flex min-h-11 items-center gap-1 text-sm text-link hover:underline">Search this campus <ArrowUpRight size={16} aria-hidden /></Link> : null}
          </div>
          {!resources ? <p role="alert">Could not load resources. Reload to try again.</p> : !resources.length ? <p className="surface-panel p-5 text-sm">This university has no public listings yet.</p> : resources.map(resource => {
            const lab = labs.get(resource.id)
            const policy = resourcePolicies.get(resource.id)
            return (
              <article className="surface-panel space-y-4 p-5" key={resource.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="eyebrow">{resource.category}</span>
                  <AvailabilityBadge availability={resource.availability} underRepair={resource.under_repair} />
                </div>
                <div>
                  <h3 className="text-xl font-semibold tracking-tight">
                    <Link className="inline-flex min-h-11 items-center gap-2 hover:text-link hover:underline" href={'/resources/' + resource.id + '?from=' + encodeURIComponent(query)}>
                      {resource.name}<ArrowUpRight size={18} aria-hidden className="shrink-0 text-link" />
                    </Link>
                  </h3>
                  <p className="text-sm text-ink-muted">{resource.location}{resource.training.length > 0 && ' · Training listed'}</p>
                </div>
                {lab && <div className="rounded-lg bg-canvas p-3 text-sm">
                  <p className="font-semibold">{lab.department} · {lab.lab}</p>
                  <dl className="mt-2 grid gap-1.5 empty:hidden">
                    {lab.methods && <div><dt className="inline font-medium">Methods · </dt><dd className="inline text-ink-muted">{lab.methods}</dd></div>}
                    {lab.samples && <div><dt className="inline font-medium">Samples · </dt><dd className="inline text-ink-muted">{lab.samples}</dd></div>}
                    {lab.precision_note && <div><dt className="inline font-medium">Precision · </dt><dd className="inline text-ink-muted">{lab.precision_note}</dd></div>}
                  </dl>
                </div>}
                <PolicySummary policy={policy} baseRate={Number(resource.hourly_rate)} />
                {resource.under_repair && <p className="text-sm font-medium text-status-maintenance">Bookings are paused until repairs are complete.</p>}
                {policy?.mode === 'partners' && workspace && !workspace.homeCampuses.includes(id) && !workspace.homeCampuses.some(home=>campus.partners.includes(home))
                  ? <p className="text-sm">Visits require active enrollment at a partner university. <Link className="font-medium text-link underline" href="/access?kind=student">Verify your home university</Link></p>
                  : <ApplyLinks institution={id} resource={resource.id} mode={policy?.mode ?? 'internal'} />}
              </article>
            )
          })}
        </section>
      </div>
    </div>
  )
}
