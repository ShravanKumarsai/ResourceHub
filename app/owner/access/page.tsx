import type { Metadata } from 'next'
import { ArrowUpRight, Layers } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { NativeSelect } from '@/components/ui/native-select'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { AccessForm } from '@/components/owner/access-form'
import { buttonVariants } from '@/components/ui/button'
import { redirect } from 'next/navigation'
import { isUuid } from '@/lib/auth/access'
import { Input } from '@/components/ui/input'
import { getOwnerAccess } from '@/lib/resources/campus-queries'
import { kindLabels } from '@/lib/resources/campus'
import { formatPrice } from '@/lib/format'

export const metadata: Metadata = { title: 'Access & pricing' }

export default async function AccessPricing({ searchParams }: { searchParams: Promise<{ resource?: string; page?: string; q?: string }> }) {
  const params = await searchParams
  const page = Math.max(1, Math.min(1000000, Number.isSafeInteger(Number(params.page)) ? Number(params.page) : 1))
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : ''
  const access = await getOwnerAccess(page, q, isUuid(params.resource) ? params.resource : undefined).catch(() => null)
  if (!access) return <p role="alert">Manager settings are unavailable. Reload the page to try again.</p>
  const { resources, resource, directory } = access
  const pages = Math.ceil(access.count / 15)
  const path = (n: number) => '/owner/access?' + new URLSearchParams({ page: String(n), q })
  if (page > Math.max(1, pages)) redirect(path(Math.max(1, pages)))
  const options = resource && !resources.some(r => r.id === resource.id) ? [resource, ...resources] : resources
  const policy = access?.policies.find(p => p.resource_id === resource?.id)
  const campus = directory?.institutions.find(i => i.id === resource?.institutionId)
  const totals = access?.totals.filter(item => item.resource_id === resource?.id) ?? []
  return (
    <div className="space-y-5">
      <PageHeader title="Access & pricing" description="Set eligibility for each resource and manage hourly prices for visiting students and researchers." />
      <form action="/owner/access" className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-sm font-medium">Search by name or location
          <Input type="search" name="q" defaultValue={q} key={q} maxLength={100} className="mt-2 h-11" />
        </label>
        <button className={buttonVariants({ variant: 'outline' })}>Search</button>
        {q && <Link href="/owner/access" className={buttonVariants({ variant: 'ghost' })}>Clear</Link>}
      </form>
      {pages > 1 && <nav aria-label="Resources" className="flex flex-wrap items-center gap-3 text-sm">
        {page > 1 && <Link className="text-link underline" href={path(page - 1)}>Previous</Link>}
        Page {page} of {pages}
        {page < pages && <Link className="text-link underline" href={path(page + 1)}>Next</Link>}
      </nav>}
      {resources.length > 0 && (
        <form action="/owner/access" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="page" value={page} />
          <input type="hidden" name="q" value={q} />
          <label className="grid min-w-0 flex-1 basis-56 gap-2 text-sm font-medium">Resource
            <NativeSelect name="resource" required defaultValue={resource?.id ?? ''} key={resource?.id} className="h-11">
              {!resource && <option value="">Choose resource</option>}
              {options.map(item => <option value={item.id} key={item.id}>{item.name} · {item.location}{!item.listed && ' · Draft'}</option>)}
            </NativeSelect>
          </label>
          <button className={buttonVariants({ variant: 'outline' })}>View settings</button>
        </form>
      )}
      {!resource ? (
        <EmptyState icon={Layers} title={resources.length ? 'Resource unavailable' : q ? 'No matching resources' : 'No current resources'} description="Choose a resource you manage or add one before setting its access policy."
          action={<Link href="/owner/resources" className={buttonVariants()}>My resources</Link>} />
      ) : !access || !campus ? (
        <p role="alert">We could not load the current policy. Reload this page before changing access.</p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
          <SectionCard title={resource.name} description={resource.institution + ' · ' + resource.location}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-sm">
              <span>Base rate · {formatPrice(resource.hourlyRate)}</span>
              <Link className="inline-flex min-h-11 items-center gap-1 text-link hover:underline" href={'/owner/resources/' + resource.id}>Edit resource <ArrowUpRight size={16} aria-hidden /></Link>
            </div>
            <AccessForm key={resource.id} id={resource.id} baseRate={resource.hourlyRate} policy={policy} departments={campus.departments} />
          </SectionCard>
          <div className="space-y-5">
            <SectionCard title="Usage by applicant" description="Booking counts and session hours for this resource.">
              {!totals.length ? <p className="text-sm text-ink-muted">No bookings recorded yet.</p> : (
                <dl className="divide-y divide-line-muted text-sm">
                  {totals.map(row => <div className="flex flex-wrap justify-between gap-2 py-3" key={row.kind}>
                    <dt>{kindLabels[row.kind]}</dt>
                    <dd className="font-medium tabular-nums">{row.count} {row.count === 1 ? 'booking' : 'bookings'} · {Number(row.hours).toLocaleString('en-IN', { maximumFractionDigits: 2 })} h</dd>
                  </div>)}
                </dl>
              )}
              <Link className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm text-link hover:underline" href="/owner/requests">Review bookings <ArrowUpRight size={16} aria-hidden /></Link>
            </SectionCard>
            <SectionCard title="Partner institutions">
              {campus.partners.length ? directory?.institutions.filter(item => campus.partners.includes(item.id)).map(partner => (
                <Link key={partner.id} href={'/universities/' + partner.id} className="flex min-h-11 items-center gap-1 text-sm wrap-anywhere text-link hover:underline">{partner.name}<ArrowUpRight size={16} aria-hidden /></Link>
              )) : <p className="text-sm leading-6 text-ink-muted">No active partners. An institution administrator can arrange a partnership.</p>}
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  )
}
