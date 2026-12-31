import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, BadgeCheck, ChevronRight, Mail, MapPin } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { AvailabilityBadge } from '@/components/status-badge'
import { SectionCard } from '@/components/page-header'
import { ApplyLinks, PolicySummary } from '@/components/resource/campus-policy'
import { getDirectory, getCampusResources, getResearchDirectory } from '@/lib/resources/campus-queries'
import { accessHref } from '@/lib/auth/intent'
import { applicationOptions, websiteUrl } from '@/lib/resources/campus'
import { isUuid } from '@/lib/auth/access'
import { coordinates } from '@/lib/resources/research'
import { formatDate } from '@/lib/format'
import { CampusMap } from '@/components/site/campus-map'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const directory = await getDirectory().catch(() => null)
  return { title: directory?.institutions.find(campus => isUuid(id) ? campus.id === id : campus.slug === id)?.name ?? 'University profile' }
}

export default async function University({ params }: Props) {
  const { id: key } = await params
  const directory = await getDirectory().catch(() => null)
  if (!directory) return <p className="container-page py-12" role="alert">University profiles are unavailable. Reload this page to try again.</p>
  const campus = directory.institutions.find(item => isUuid(key) ? item.id === key : item.slug === key)
  if (!campus) notFound()
  const id = campus.id
  const [resources, research] = await Promise.all([
    getCampusResources(id).catch(() => null), getResearchDirectory().catch(() => null),
  ])
  const brand = research?.brands.find(b => b.institution_id === id)
  const point = coordinates(brand)
  const accents = { orange: '#f97316', green: '#4ade80', blue: '#60a5fa', purple: '#c084fc' }
  const labs = research?.labs.filter(l => l.institution_id === id) ?? []
  const methods = new Map(research?.capabilities.map(c => [c.resource_id, c]))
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
      <header className="rounded-2xl border-t-4 bg-navy p-6 text-white sm:p-8" style={{ borderColor: accents[brand?.accent ?? 'orange'] }}>
        {brand?.motto && <p className="mb-3 text-lg font-semibold">{brand.motto}</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {campus.city && <span className="inline-flex items-center gap-1.5"><MapPin size={16} aria-hidden />{campus.city}</span>}
          {campus.domain && <span className="inline-flex items-center gap-1.5"><BadgeCheck size={16} aria-hidden className="text-emphasis" />Verified domain · {campus.domain}</span>}
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{campus.name}</h1>
        {campus.description && <p className="mt-3 max-w-3xl text-sm leading-6 text-white/80">{campus.description}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href={accessHref('/access', { kind: 'student', institution: id })} className={buttonVariants()}>Join as a student <ArrowUpRight aria-hidden /></Link>
          <a href="#equipment" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4">Explore resources</a>
          {website && <a href={website} rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm hover:underline">University website <ArrowUpRight size={16} aria-hidden /></a>}
        </div>
      </header>

      {point && <CampusMap campuses={[{ ...point, id, name: campus.name }]} />}
      {labs.length > 0 && <SectionCard title="Laboratories" description="The university verifies these profiles. Ask the operator to confirm sample compatibility.">
        {labs.map(lab => <details key={lab.id} className="space-y-2 border-b border-line py-2 text-sm leading-6">
          <summary className="cursor-pointer py-2 font-medium">{lab.department} · {lab.name}</summary>
          <p>Verified by {campus.name} · {formatDate(lab.verified_at)}</p>
          <p>{lab.services}</p>
          <p>Operators · {lab.operators}</p>
          {lab.certifications && <p>Certifications · {lab.certifications}</p>}
          {lab.instructions && <p>{lab.instructions}</p>}
          <Link href={'/discover?lab=' + lab.id} className="inline-block py-2 text-link underline">Explore lab equipment</Link>
        </details>)}
      </SectionCard>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4 lg:col-start-2 lg:row-start-1">
          <SectionCard title="How to apply" bodyClassName="space-y-3 text-sm leading-6">
            <p><strong>Campus students</strong> need enrollment approval from {campus.name}.</p>
            {acceptsVisits && <p><strong>Visiting students</strong> need an endorsement from their home institution and approval here. Some equipment is limited to partners.</p>}
            {acceptsResearch && <p><strong>Researchers</strong> can select equipment below and submit a project proposal with dates for review.</p>}
            {campus.review_days && <p>Expected review within {campus.review_days} {campus.review_days === 1 ? 'day' : 'days'}.</p>}
            <Link href="/access" className="inline-flex min-h-11 items-center gap-1 text-link underline">Track applications <ChevronRight size={16} aria-hidden /></Link>
            {campus.support_email && <a className="flex min-h-11 items-center gap-2 text-link hover:underline" href={'mailto:' + campus.support_email}>
              <Mail size={16} className="shrink-0" aria-hidden />{campus.support_email}
            </a>}
          </SectionCard>
          {campus.departments.length > 0 && <SectionCard title="Departments">
            <ul className="flex flex-wrap gap-2">{campus.departments.map(dept => <li key={dept} className="rounded-md bg-canvas px-2 py-1 text-sm">{dept}</li>)}</ul>
          </SectionCard>}
          {partners.length > 0 && <SectionCard title="Partner institutions">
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
            const policy = resourcePolicies.get(resource.id)
            const method = methods.get(resource.id)
            const lab = labs.find(l => l.id === method?.lab_id)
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
                {method && lab && <p className="text-sm">{[lab.department, lab.name, method.method, method.samples, method.resolution].filter(Boolean).join(' · ')}</p>}
                <PolicySummary policy={policy} baseRate={Number(resource.hourly_rate)} />
                <ApplyLinks institution={id} resource={resource.id} mode={policy?.mode ?? 'internal'} />
              </article>
            )
          })}
        </section>
      </div>
    </div>
  )
}
