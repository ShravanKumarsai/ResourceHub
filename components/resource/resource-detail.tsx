import { ScheduleProvider, WeekSchedule } from './week-schedule'
import { RecordVisit } from '@/components/explore/recent'
import { AssetOperations } from '@/components/resource/asset-operations'
import { readEquipment } from '@/lib/asset-operations'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, ChevronRight, MapPin, ShieldAlert, UserRound } from 'lucide-react'
import { EmptyState, SectionCard } from '@/components/page-header'
import { ResourceImage } from '@/components/resource/resource-image'
import { AvailabilityBadge } from '@/components/status-badge'
import { buttonVariants } from '@/components/ui/button'
import { FavoriteButton } from '@/components/resource/favorite-button'
import { BookingPanel, PublicBookingCard } from '@/components/resource/booking-panel'
import { formatPrice } from '@/lib/format'
import { CATEGORY_ICON } from '@/lib/categories'
import { catalogueHref } from '@/lib/resources/catalogue'
import { getListedResource, resourceAccess } from '@/lib/resources/queries'
import { PackageSearch } from 'lucide-react'

function BulletList({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-ink-muted text-sm">Not specified by the owner.</p>
  return (
    <ul className="space-y-2.5 text-sm leading-6">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3">
          <span className="bg-teal mt-2.5 size-1.5 shrink-0 rounded-full" aria-hidden="true" />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  )
}

export function ResourceNotFound({ embedded = false }: { embedded?: boolean }) {
  return (
    <div className={embedded ? '' : 'container-page py-16'}>
      <EmptyState
        icon={PackageSearch}
        title="Resource not found"
        description="This resource may have been removed or is no longer listed."
        action={
          <Link href={embedded ? '/student/explore' : '/explore'} className={buttonVariants({ variant: 'outline' })}>
            <ArrowLeft aria-hidden />
            Explore resources
          </Link>
        }
      />
    </div>
  )
}

export async function ResourceDetail({
  id, from, embedded = false,
}: {
  id: string
  from?: string | string[]
  embedded?: boolean
}) {
  const resource = await getListedResource(id)
  if (!resource) notFound()

  const access = await resourceAccess(resource).catch(() => null)
  const rules = access?.canBook ? await readEquipment(resource.id).catch(() => null) : null
  const catalogue = embedded ? '/student/explore' : '/explore'
  const listHref = catalogueHref(catalogue, from)
  const CategoryIcon = Object.hasOwn(CATEGORY_ICON, resource.category) ? CATEGORY_ICON[resource.category] : null

  return (
    <div className={embedded ? '' : 'container-page py-8 lg:py-10'}>
      <RecordVisit id={resource.id} />
      <nav aria-label="Breadcrumb" className="text-ink-muted mb-5 flex items-center gap-1.5 text-[13px]">
        <Link href={listHref} className="hover:text-navy shrink-0 hover:underline">
          Explore resources
        </Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        <span className="text-ink truncate" aria-current="page">
          {resource.name}
        </span>
      </nav>

      <ScheduleProvider key={resource.id} className="grid grid-cols-1 gap-6 wrap-anywhere motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-8">
        <div className="min-w-0 space-y-6">
          <div>
            <Link
              href={`${catalogue}?category=${encodeURIComponent(resource.category)}`}
              className="eyebrow inline-flex items-center gap-2 hover:underline"
            >
              {CategoryIcon ? <CategoryIcon className="size-4" aria-hidden /> : null}
              {resource.category}
            </Link>
            <h1 className="mt-1.5 text-3xl leading-tight font-semibold text-balance">{resource.name}</h1>
            <div className="text-ink-muted mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <AvailabilityBadge availability={resource.availability} />
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" aria-hidden="true" />
                {resource.institution} · {resource.location}
              </span>
              <span className="flex items-center gap-1.5">
                <UserRound className="size-4" aria-hidden="true" />
                {resource.ownerName}
              </span>
              {access?.canBook && <a href="#schedule" className="text-teal font-semibold hover:underline">View weekly schedule</a>}
              {access?.saved != null ? (
                <FavoriteButton resourceId={resource.id} initialSaved={access.saved} />
              ) : <span role="alert">Saved status is unavailable.</span>}
              {embedded || access?.canBook ? (
                <Link href="/student/saved" className="text-teal font-medium hover:underline">
                  View saved resources
                </Link>
              ) : null}
            </div>
          </div>

          <div className="border-line bg-surface relative aspect-[16/9] overflow-hidden rounded-xl border">
            <ResourceImage
              src={resource.image}
              alt={`${resource.name} at ${resource.institution}`}
              sizes="(min-width: 1024px) 60vw, 100vw"
              className="object-cover"
            />
          </div>
          {access?.canBook && <WeekSchedule resource={resource.id} unavailable={resource.availability === 'unavailable'} />}
        </div>

        <aside className="min-w-0 self-start lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Booking">
          {access?.canBook == null ? (
            <SectionCard title="Booking access unavailable">
              <p role="alert" className="text-ink-muted text-sm">We couldn’t check your membership. Reload to try again.</p>
            </SectionCard>
          ) : !access.signedIn ? (
            <PublicBookingCard resource={resource} />
          ) : access.canBook ? (
            !rules ? <p role="alert">Unable to verify equipment rules. Reload before booking.</p> :
              <div className="space-y-3">
                {rules.required && <AssetOperations id={resource.id} initial={rules}/>}
                {(!rules.required || resource.approval==='Owner approval' || (rules.ready && rules.status==='verified')) &&
                  <BookingPanel resource={resource} bookingsHref="/student/bookings" />}
              </div>
          ) : (
            <SectionCard title="Student membership required">
              <p className="text-ink-muted text-sm leading-6">
                Booking requires an active student or researcher role at {resource.institution}.
              </p>
              <p className="mt-3 text-sm">{formatPrice(resource.hourlyRate)} · Up to {resource.maxDurationHours} h</p>
              <Link href="/auth/status" className={buttonVariants({ variant: 'outline', className: 'mt-4' })}>
                Check membership
              </Link>
            </SectionCard>
          )}
        </aside>

        <div className="min-w-0 space-y-6">
          <SectionCard title="Overview">
            <p className="text-[15px] leading-7 text-pretty">{resource.description}</p>
            <ul className="mt-5 grid gap-3 empty:hidden sm:grid-cols-2">
              {resource.highlights.map((h, i) => (
                <li key={i} className="bg-canvas flex gap-3 rounded-lg px-3.5 py-3 text-sm leading-5">
                  <span className="bg-teal mt-1.5 size-1.5 shrink-0 rounded-full" aria-hidden="true" />
                  {h}
                </li>
              ))}
            </ul>
          </SectionCard>

          {resource.specs.length ? (
            <SectionCard title="Specifications">
              <dl className="divide-line-muted divide-y text-sm">
                {resource.specs.map((s, i) => (
                  <div key={i} className="grid grid-cols-[40%_1fr] gap-4 py-3 first:pt-0 last:pb-0 sm:grid-cols-[200px_1fr]">
                    <dt className="text-ink-muted">{s.label}</dt>
                    <dd className="font-medium">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </SectionCard>
          ) : null}

          <div className="grid gap-6 md:grid-cols-2">
            <SectionCard title="Who can book">
              <BulletList items={resource.eligibility} />
            </SectionCard>
            <SectionCard title="Required training">
              <BulletList items={resource.training} />
            </SectionCard>
          </div>

          <SectionCard title="Safety requirements">
            <div className="bg-status-pending-bg text-status-pending mb-4 flex gap-2.5 rounded-lg p-3 text-[13px] leading-5">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Review the requirements with the manager before operating equipment. Missing instructions do not mean training is optional.
            </div>
            <BulletList items={resource.safety} />
          </SectionCard>

          <div className="grid gap-6 md:grid-cols-2">
            <SectionCard title="Suitable for">
              <BulletList items={resource.useCases} />
            </SectionCard>
            <SectionCard title="Usage instructions">
              {!resource.instructions.length ? (
                <p className="text-ink-muted text-sm">Not specified by the owner.</p>
              ) : null}
              <ol className="space-y-3 text-sm leading-6">
                {resource.instructions.map((t, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="bg-surface text-navy flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                      {i + 1}
                    </span>
                    <span>{t}</span>
                  </li>
                ))}
              </ol>
            </SectionCard>
          </div>
        </div>
      </ScheduleProvider>
    </div>
  )
}
