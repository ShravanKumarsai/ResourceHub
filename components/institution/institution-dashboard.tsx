import { campusName, hasCampusName } from '@/lib/auth/campus'
import { RouteLink as Link } from '@/components/ui/route-link'
import {
  ArrowDownRight,
  ArrowRight,
  CalendarDays,
  Clock3,
  PackageOpen,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { OperationsSummary } from '@/components/dashboard/operations-summary'
import { buttonVariants } from '@/components/ui/button'
import {
  MembershipReviewSection,
  type PendingApplicant,
} from '@/components/institution/membership-review-section'
import { InstitutionNameForm } from '@/components/institution/institution-name-form'
import { InstitutionOperations, Pager, type Pages } from '@/components/institution/institution-operations'
import type {
  InstitutionBookingEntry,
  InstitutionResourceEntry,
} from '@/lib/institution/dashboard-queries'
import { DashboardQueryError } from '@/components/dashboard/dashboard-state'

interface Institution {
  staff_mfa_required: boolean
  support_email: string | null
  review_days: number | null
  id: string
  name: string
  slug: string
  is_active: boolean
}

interface InstitutionDashboardProps {
  reviews: { overdue: number; endorsements: number; conflicts: number; expiring:number; scheduled:number; turnaround:number|null } | null
  pages: Pages
  institution: Institution
  pendingCount: number | null
  membershipCounts: { active: number; pending: number } | null
  resourceCount: number | null
  resources: InstitutionResourceEntry[]
  resourcesLoadError: boolean
  bookingCount: number | null
  bookings: InstitutionBookingEntry[]
  bookingsLoadError: boolean
  openIncidentCount: number | null
  pendingApplicants: PendingApplicant[] | null
  applicantLoadError: boolean
}

export function InstitutionDashboard({
  institution,
  reviews,
  pages,
  membershipCounts,
  resourceCount,
  resources,
  resourcesLoadError,
  bookingCount,
  bookings,
  bookingsLoadError,
  openIncidentCount,
  pendingCount,
  pendingApplicants,
  applicantLoadError,
}: InstitutionDashboardProps) {
  const priorities = [
    { count: openIncidentCount, label: 'Open incidents', href: '/institution/incidents' },
    { count: reviews?.expiring, label: 'Visitor or research access expires within 14 days', href: '/institution/access?view=grants' },
    { count: reviews?.conflicts, label: 'Access conflicts', href: '/institution/access?view=grants' },
    { count: reviews?.overdue, label: 'Overdue applications', href: '/institution/access?view=requests' },
    { count: reviews?.endorsements, label: 'Overdue endorsements', href: '/institution/access?view=visits' },
    { count: pendingCount, label: 'Membership requests', href: '#memberships' },
  ].filter(item => item.count)
  return (
    <div className="space-y-5 sm:space-y-8">
      <section id="overview" className="scroll-mt-24">
        <div className="flex flex-col gap-3 sm:flex-row sm:gap-5 sm:items-end sm:justify-between">
          <div className="min-w-0 wrap-anywhere">
            <p className="eyebrow">INSTITUTION ADMINISTRATION</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-[38px] sm:leading-tight">
              {campusName(institution.name)}
            </h1>
            <p className="text-ink-muted mt-2 max-w-2xl text-sm leading-6 sm:text-[15px]">
              Review membership requests, bookings and equipment across your institution.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/institution/access" className={buttonVariants()}>
              <ShieldCheck size={16} aria-hidden /> Review access
            </Link>
            <Link href="/institution/reports" className={buttonVariants({ variant: 'outline' })}>
              View reports <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </div>

        <nav aria-label="Access needing attention" className="mt-5 flex flex-wrap items-center gap-x-5 rounded-xl border border-line bg-card px-4 py-2 text-sm">
          <h2 className="inline-flex min-h-11 items-center gap-2 font-semibold"><Clock3 size={16} aria-hidden /> Today</h2>
          {priorities.map(({count,label,href}) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center gap-2 font-medium text-link hover:underline">
              {label} ({count})<ArrowRight size={15} aria-hidden />
            </Link>
          ))}
          {!priorities.length && <span className="text-ink-muted">{reviews && pendingCount !== null && openIncidentCount !== null ?
            'No urgent reviews or open incidents.' : 'Some review totals could not be loaded.'}</span>}
        </nav>

        {!hasCampusName(institution.name) && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-teal-soft p-4 text-sm">
            <p>Students see a placeholder on your listings. Add the official institution name.</p>
            <a className="font-semibold text-teal underline underline-offset-4" href="#settings">Update name</a>
          </div>
        )}
        {membershipCounts === null ? (
          <div className="mt-6">
            <DashboardQueryError
              title="Membership totals could not be loaded"
              description="Your administrator access was verified, but the institution-scoped membership query failed."
            />
          </div>
        ) : null}

        <div className="mt-5">
          <OperationsSummary label="Institution overview" items={[
            {
              label: 'Active memberships', value: membershipCounts?.active, detail: 'View directory',
              icon: UsersRound, href: '/institution',
            },
            {
              label: 'Pending requests', value: membershipCounts?.pending,
              detail: membershipCounts?.pending === 0 ? 'No requests waiting' : 'Review membership',
              icon: Clock3, href: '#memberships',
            },
            {
              label: 'Accessible resources', value: resourceCount, detail: 'Listed or owned by you',
              icon: PackageOpen, href: '#resources',
            },
            {
              label: 'Bookings', value: bookingCount, detail: 'View schedules',
              icon: CalendarDays, href: '#bookings',
            },
          ]} />
        </div>
        <section aria-label="Campus planning" className="surface-panel mt-4 p-4 text-sm">
          <h2 className="font-semibold">Campus planning</h2>
          {reviews && <p className="my-2">{reviews.scheduled} confirmed sessions in the next 7 days · {reviews.turnaround==null?'No application decisions in the past 30 days':'Mean review time '+reviews.turnaround+' days over the past 30 days'}</p>}
          <div className="flex flex-wrap gap-x-5 font-medium text-link [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a:hover]:underline">
            <Link href="/institution/reports">Usage and department reports</Link>
            <Link href="/institution/finance">Finance approvals</Link>
            <Link href="/institution/onboarding">Campus setup</Link>
            <Link href="/institution/settings">Security rules · Staff MFA {institution.staff_mfa_required?'required':'optional'}</Link>
          </div>
        </section>
        <details className="surface-panel mt-5 wrap-anywhere px-4 py-1 text-sm" open={!hasCampusName(institution.name) || resourceCount === 0}>
          <summary className="cursor-pointer py-3 font-semibold marker:text-link hover:text-link">Campus launch checklist</summary>
          <ol className="list-decimal space-y-2 pb-4 pl-5 leading-6 marker:text-link motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-200">
            <li><a href="#settings" className="font-medium text-teal underline">Official name</a> · {hasCampusName(institution.name) ? 'Recorded' : 'Required to publish'}. Confirm your institutional domain with campus IT.</li>
            <li><Link href="/institution" className="font-medium text-teal underline">Review staff access</Link> and designate a backup administrator before requiring two-step sign-in.</li>
            <li><Link href="/institution/settings" className="font-medium text-teal underline">Review booking hours and limits</Link>. Ask managers to block closures before opening reservations.</li>
            <li>Student support · {institution.support_email ?? 'Add a public contact in settings'}.
              {institution.review_days ? ' Review target of ' + institution.review_days + ' days.' : ' Set a review target.'}</li>
            <li>Staff verification · {institution.staff_mfa_required ? 'Required' : 'Optional'}. Test recovery with your backup administrator.</li>
            <li><Link href="/#practice" className="font-medium text-teal underline">Rehearse with sample equipment</Link> before testing live inventory.</li>
            <li><Link href="/explore" className="font-medium text-teal underline">Preview public listings</Link>. Verify photos, fees, eligibility and available hours before sharing with students.</li>
          </ol>
        </details>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.85fr)]">
        <div className="min-w-0 space-y-6">
          <InstitutionOperations
            pages={pages}
            resources={resources}
            resourceCount={resourceCount}
            resourcesLoadError={resourcesLoadError}
            bookings={bookings}
            bookingCount={bookingCount}
            bookingsLoadError={bookingsLoadError}
          />

          <section id="memberships" className="scroll-mt-24 surface-panel wrap-anywhere p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow">MEMBERSHIP MANAGEMENT</p>
                <h2 className="mt-1.5 text-lg font-semibold">Institution access</h2>
              </div>
              <Link href="/institution" className="inline-flex min-h-11 items-center text-teal hover:text-navy text-sm font-semibold">
                View directory
              </Link>
              <span className="flex size-10 items-center justify-center rounded-xl bg-teal-soft text-teal">
                <UsersRound className="size-5" aria-hidden="true" />
              </span>
            </div>
            <p className="text-sm leading-6 text-ink-muted">
              <Link href="/institution/access" className="font-semibold text-link underline underline-offset-4">
                Review student and research applications
              </Link> to verify enrollment, endorse visits and manage temporary access.
            </p>
            <div className="mt-5 space-y-4">
              {pages.membershipPage > 1 && pendingApplicants?.length === 0 ? (
                <p className="text-ink-muted text-sm">No requests remain on this page.</p>
              ) : (
                <MembershipReviewSection applicants={pendingApplicants} loadError={applicantLoadError} />
              )}
              <Pager pages={pages} kind="memberships" count={pendingCount} />
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section id="settings" className="scroll-mt-24 surface-panel wrap-anywhere p-4 sm:p-6">
            <p className="eyebrow">INSTITUTION SETTINGS</p>
            <h2 className="mt-1.5 text-lg font-semibold">Institution profile</h2>
            <p className="text-ink-muted mt-1 text-sm leading-6">
              Use the official name students see when they choose a campus.
            </p>

            <InstitutionNameForm key={institution.name} defaultName={hasCampusName(institution.name) ? institution.name : ''} slug={institution.slug} />
          </section>

          <section className="surface-panel wrap-anywhere p-4 sm:p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-[18px] text-teal" aria-hidden="true" />
              <h2 className="text-base font-semibold">Access and privacy</h2>
            </div>
            <p className="text-ink-muted mt-2 text-sm leading-6">
              <Link href="/institution#requests" className="font-medium text-teal underline">Review correction and removal requests</Link> for your campus.
            </p>
            <Link href="/institution/incidents" className="mt-4 flex min-h-11 items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3 py-2 text-sm transition-colors hover:border-link">
              <span className="text-ink-muted">Open incidents</span>
              <span className="font-semibold text-ink">{openIncidentCount === null ? '—' : openIncidentCount}</span>
              <ArrowRight className="size-4 text-link" aria-hidden />
            </Link>
            {openIncidentCount === null ? (
              <div className="mt-3">
                <DashboardQueryError title="Open incident count could not be loaded" />
              </div>
            ) : null}
            <Link href="/auth/status" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal hover:underline">
              View account status <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </section>

          <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface/70 p-4">
            <ArrowDownRight className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <p className="text-ink-muted text-xs leading-5">
              Institution administrators can view authorized listings and booking records here. Existing database permissions do not grant administrators resource edits, booking decisions, or condition-report access.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
