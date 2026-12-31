import { ApplyLinks, PolicySummary } from './campus-policy'
import type { Quote } from '@/lib/resources/campus'
import { hasCampusName } from '@/lib/auth/campus'
import { authHref, bookingIntent, type BookingIntent } from '@/lib/auth/intent'
import { Suspense } from 'react'
import type { Resource } from '@/lib/types'
import { ScheduleProvider, WeekSchedule } from './week-schedule'
import { RecordVisit } from '@/components/explore/recent'
import { notFound } from 'next/navigation'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft, CalendarClock, ChevronRight, MapPin, ShieldAlert, UserRound } from 'lucide-react'
import { EmptyState, SectionCard } from '@/components/page-header'
import { ResourceImage } from '@/components/resource/resource-image'
import { AvailabilityBadge } from '@/components/status-badge'
import { buttonVariants } from '@/components/ui/button'
import { FavoriteButton } from '@/components/resource/favorite-button'
import { BookingPanel } from '@/components/resource/booking-panel'
import { formatPrice } from '@/lib/format'
import { CATEGORY_ICON } from '@/lib/categories'
import { catalogueHref } from '@/lib/resources/catalogue'
import { getListedResource, getResourceViewer, resourceAccess } from '@/lib/resources/queries'
import { PackageSearch } from 'lucide-react'

function PublicBookingCard({ resource, intent, quote }: { resource: Resource; intent?: BookingIntent; quote: Quote }) {
  return (
    <div className="surface-panel p-5">
      <h2 className="-mx-5 -mt-5 flex items-center gap-3 rounded-t-xl bg-navy px-5 py-4 text-base font-semibold text-white">
        <CalendarClock className="size-5 shrink-0 text-emphasis" aria-hidden />
        Request time on this resource
      </h2>
      <div className="mt-4"><PolicySummary policy={quote} baseRate={resource.hourlyRate} /></div>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Approval</dt>
          <dd className="font-medium">{resource.approval}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Maximum session</dt>
          <dd className="font-medium">{resource.maxDurationHours} hours</dd>
        </div>
      </dl>
      <Link href={authHref('/login',intent)} className={buttonVariants({ className: 'mt-5 w-full whitespace-normal text-center' })}>
        Log in to view times and book
      </Link>
      <p className="text-ink-muted mt-3 text-center text-[13px]">
        New here?{' '}
        <Link href={authHref('/register',intent)} className="text-teal font-medium hover:underline">
          Create an account
        </Link>
      </p>
      {resource.institutionId && (quote.mode === 'external' || quote.mode === 'partners' || quote.mode === 'restricted') && (
        <div className="mt-4 space-y-2 border-t border-line-muted pt-4">
          <p className="text-sm font-semibold">Apply for access</p>
          <ApplyLinks institution={resource.institutionId} resource={resource.id} mode={quote.mode} />
        </div>
      )}
    </div>
  )
}

function BulletList({ items }: { items: string[] }) {
  if (!items.length) return null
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
  id, from, embedded = false, mode, draft, lowData = false,
}: {
  id: string
  from?: string | string[]
  mode?: "hi" | "lite"
  lowData?: boolean
  draft?: {date?:string;start?:string;end?:string}
  embedded?: boolean
}) {
  const [resource] = await Promise.all([
    getListedResource(id),
    getResourceViewer().catch(() => null),
  ])
  if (!resource) notFound()

  const access = await resourceAccess(resource).catch(() => null)
  const quote = access?.quote
  const rate = quote?.allowed ? quote.hourly_rate : resource.hourlyRate
  const intent = bookingIntent({...draft,resource:id,campus:resource.institutionId})
  const kind = resource.category+' '+resource.name
  const room = /\b(room|hall|auditorium|theatre|classroom|venue|seminar|workspaces?)\b/i.test(kind)
  const compute = /\b(gpu|cluster|compute|computing|server)\b/i.test(kind)
  const station = /\b(lab|station|bench|workshop)\b/i.test(kind)
  if (mode) {
    const hi = mode==='hi'
    const base = '/resources/'+id
    return <article lang={hi?'hi':'en'} className="mx-auto max-w-2xl space-y-5 px-4 py-8 leading-7 wrap-anywhere">
      <nav className="flex flex-wrap justify-between gap-3 font-medium text-teal underline">
        <Link href={catalogueHref('/'+mode,from)}>{hi?'खोज पर लौटें':'Back to results'}</Link>
        <Link href={base+'?mode='+(hi?'lite':'hi')+(typeof from==='string'?'&from='+encodeURIComponent(from):'')} lang={hi?'en':'hi'}>{hi?'English':'हिन्दी'}</Link>
      </nav>
      <h1 lang="en" className="text-3xl font-semibold">{resource.name}</h1>
      <p lang="en">{resource.institution} · {resource.location} · {resource.ownerName}</p>
      <p>{!quote?.allowed && (hi ? 'आधार दर · ' : 'Base rate · ')}{formatPrice(rate)} · {hi?'अधिकतम':'Maximum'} {resource.maxDurationHours} {hi?'घंटे':'hours'}</p>
      <p>{hi?'मेज़बान संस्थान की अनुमति ज़रूरी है। विवरण और सुरक्षा निर्देश मूल भाषा में हैं।':'The host institution must approve access. The manager’s details and instructions appear in their original language.'}</p>
      <p lang="en">{resource.description}</p>
      <h2 className="text-xl font-semibold">{hi?'पात्रता और प्रशिक्षण':'Eligibility and training'}</h2>
      <div lang="en"><BulletList items={[...resource.eligibility,...resource.training]} /></div>
      <h2 className="text-xl font-semibold">{hi?'सुरक्षा और उपयोग के नियम':'Safety and use'}</h2>
      <p>{hi?'इस्तेमाल से पहले प्रबंधक से सुरक्षा के सभी नियम समझ लें। खराबी होने पर इस्तेमाल बंद करें और प्रबंधक को बताएँ।':'Confirm safety rules before use. Stop and notify the manager if anything is damaged.'}</p>
      <div lang="en"><BulletList items={[...resource.safety,...resource.instructions]} /></div>
      {resource.underRepair || resource.availability==='unavailable' ? <p>{hi?'अभी नई बुकिंग बंद है।':'Requests are paused.'}</p> :
        <Link className="inline-flex min-h-11 items-center font-semibold text-teal underline" href={access?.signedIn ? base+'?mode=booking' : authHref('/login',intent)}>
          {hi?'समय और बुकिंग के लिए अंग्रेज़ी में आगे बढ़ें':'Continue to times and booking in English'}
        </Link>}
    </article>
  }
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

      <ScheduleProvider key={resource.id} className="grid grid-cols-1 gap-6 wrap-anywhere lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-8">
        <div className="min-w-0 space-y-6">
          <div>
            <Link
              href={`${catalogue}?category=${encodeURIComponent(resource.category)}`}
              className="eyebrow inline-flex items-center gap-2 rounded-md bg-teal-soft px-2.5 py-1.5 transition-colors hover:underline"
            >
              {CategoryIcon ? <CategoryIcon className="size-4" aria-hidden /> : null}
              {resource.category}
            </Link>
            <h1 className="mt-2 text-3xl leading-tight font-semibold tracking-[-.05em] text-balance sm:text-4xl">{resource.name}</h1>
            <div className="text-ink-muted mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <AvailabilityBadge underRepair={resource.underRepair} availability={resource.availability} />
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" aria-hidden="true" />
                <span>
                  {resource.institutionId && hasCampusName(resource.institution) && <>
                    <Link className="font-medium text-link hover:underline" href={'/universities/' + resource.institutionId}>{resource.institution}</Link> ·{' '}
                  </>}{resource.location}
                </span>
              </span>
              <span className="flex items-center gap-1.5">
                <UserRound className="size-4" aria-hidden="true" />
                {resource.ownerName}
              </span>
              {access?.canBook && <a href="#schedule" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-3 font-medium text-white transition-colors hover:bg-primary"><CalendarClock size={16} className="text-emphasis" aria-hidden />View weekly schedule</a>}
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

          <section className="space-y-3 text-sm leading-6" aria-labelledby="resource-scope">
            <h2 id="resource-scope" className="text-xl font-semibold">{room ? 'Room and permitted events' : compute ? 'Compute access' : station ? 'Station and supervision' : 'Use and collection'}</h2>
            <p className="text-base leading-7">{resource.description}</p>
            {room && <p className="text-ink-muted">Check seating, access, AV and setup time with {resource.ownerName || 'the manager'} before inviting guests. Include setup and cleanup in the requested time.</p>}
            {resource.useCases.length > 0 && <BulletList items={resource.useCases} />}
            <h3 className="font-semibold">Who can book</h3>
            {quote && <PolicySummary policy={quote} baseRate={resource.hourlyRate} />}
            <p>{resource.approval} · Up to {resource.maxDurationHours} h</p>
            {!hasCampusName(resource.institution) && <p className="text-status-pending">Check the campus name with {resource.ownerName || 'the manager'} or your institution office before joining.</p>}
            <BulletList items={resource.eligibility} />
            {resource.training.length>0 && <>
              <h3 className="font-semibold">Required training</h3>
              <BulletList items={resource.training} />
            </>}
          </section>
          {!lowData && <div className="border-line bg-surface relative aspect-[16/9] overflow-hidden rounded-xl border">
            <ResourceImage
              src={resource.image}
              alt={`${resource.name} at ${resource.institution}`}
              sizes="(min-width: 1024px) 60vw, 100vw"
              className="object-cover"
            />
          </div>}
          {access?.canBook && (
            <div id="schedule" className="scroll-mt-24">
              <Suspense fallback={<div role="status" className="surface-panel min-h-80 p-5">Loading weekly schedule…</div>}>
                <InitialSchedule resource={resource} />
              </Suspense>
            </div>
          )}
        </div>

        <aside className="min-w-0 self-start lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Booking">
          {resource.underRepair ? (
            <SectionCard title="Under maintenance">
              <p className="text-sm">New bookings and checkout are paused until the manager confirms repairs. If you already have a reservation, check My bookings before travelling.</p>
            </SectionCard>
          ) : access?.canBook == null || !quote ? (
            <SectionCard title="Booking access unavailable">
              <p role="alert" className="text-ink-muted text-sm">We couldn’t check your access. Reload to try again.</p>
            </SectionCard>
          ) : !access.signedIn ? (
            <PublicBookingCard resource={resource} intent={intent} quote={quote} />
          ) : access.canBook ? (
            <Suspense fallback={<div role="status" className="surface-panel p-5 text-sm text-ink-muted">Checking equipment requirements…</div>}>
              <BookingControls resource={{ ...resource, hourlyRate: rate }} quote={quote} />
            </Suspense>
          ) : (
            <SectionCard title="Apply for access" bodyClassName="space-y-4">
              <p className="text-ink-muted text-sm leading-6">
                {quote.mode === 'department' ? 'Only verified students in ' + quote.department + ' can book here.' :
                  quote.mode === 'restricted' ? 'Submit a research proposal for this resource. The host reviews each request individually.' :
                  quote.mode === 'partners' ? 'Students from partner institutions need approval from both campuses.' :
                  quote.mode === 'external' ? 'Visiting students need a home campus endorsement. Researchers can apply directly.' :
                  'You need approved student enrollment at ' + resource.institution + ' to book here.'}
              </p>
              {resource.institutionId && <ApplyLinks institution={resource.institutionId} resource={resource.id} mode={quote.mode} includeStudent />}
              <Link href="/access" className="inline-flex min-h-11 items-center text-sm text-link underline">Track applications</Link>
            </SectionCard>
          )}
        </aside>

        <div className="min-w-0 space-y-6">
          {resource.highlights.length>0 && <SectionCard title="Highlights">
            <ul className="mt-5 grid gap-3 empty:hidden sm:grid-cols-2">
              {resource.highlights.map((h, i) => (
                <li key={i} className="bg-canvas flex gap-3 rounded-lg px-3.5 py-3 text-sm leading-5">
                  <span className="bg-teal mt-1.5 size-1.5 shrink-0 rounded-full" aria-hidden="true" />
                  {h}
                </li>
              ))}
            </ul>
          </SectionCard>}

          {resource.specs.length ? (
            <SectionCard title={room?"Seating and facilities":compute?"Compute specifications":"Specifications"}>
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

          <SectionCard title="Safety requirements">
            <div className="bg-status-pending-bg text-status-pending mb-4 flex gap-2.5 rounded-lg p-3 text-[13px] leading-5">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {resource.safety.length ? 'Review these rules with the manager before use.' : 'Safety rules are unconfirmed. Check with the manager before use.'}
            </div>
            <BulletList items={resource.safety} />
          </SectionCard>

          {resource.instructions.length>0 && <SectionCard title={room?"Entry and setup":"Usage instructions"}>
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
            </SectionCard>}
        </div>
      </ScheduleProvider>
    </div>
  )
}

// Start the first week on the app server next to Supabase, using the
// verified student's own session. Refresh and week navigation stay interactive.
async function InitialSchedule({ resource }: { resource: Resource }) {
  const { supabase } = await getResourceViewer()
  const { data, error } = await supabase.rpc('resource_week_schedule', { p_resource_id: resource.id })
  return (
    <WeekSchedule resource={resource.id} maxHours={resource.maxDurationHours} unavailable={resource.availability === 'unavailable'}
      initialWeek={error ? [] : data ?? []} />
  )
}

// The weekly schedule can start loading while equipment checks run.
// No booking form is rendered until those checks succeed.
async function BookingControls({ resource, quote }: { resource: Resource; quote: Quote }) {
  // Use the same clearance decision as the planner and checkout. A local
  // practical result alone cannot establish that the current SOP was accepted.
  const { supabase } = await getResourceViewer()
  const { data, error } = await supabase.rpc('equipment_safety', { p_action: 'training', p_data: { id: resource.id } })
  if (error || !data) return <p role="alert">Unable to verify equipment rules. Reload before booking.</p>
  const rules = data as { required: boolean; qualified: boolean; passed: boolean; status?: string }
  return (
    <div className="space-y-3">
      {rules.required && <section id="training" className="surface-panel space-y-2 p-5 text-sm scroll-mt-24">
        <h2 className="font-semibold">Training clearance</h2>
        <p>{rules.qualified ? 'Current qualification verified. It must remain valid through the session.'
          : !rules.passed ? 'Complete the latest safety procedure and quiz before collection.'
          : rules.status === 'pending' ? 'Practical assessment pending.' : 'Complete a practical assessment before approval and collection.'}</p>
        <Link href={'/training?id=' + resource.id} className="inline-flex min-h-11 items-center text-link underline">Open training passport</Link>
      </section>}
      {(!rules.required || resource.approval === 'Owner approval' || rules.qualified) &&
        <BookingPanel resource={resource} bookingsHref="/student/bookings" quote={quote} />}
    </div>
  )
}
