import type { Metadata } from 'next'
import { RouteLink as Link } from '@/components/ui/route-link'
import { isUuid } from '@/lib/auth/access'
import { cookies } from 'next/headers'
import { restoreIntent, studentHref } from '@/lib/auth/intent'
import { campusName } from '@/lib/auth/campus'
import { MembershipRequestForm } from '@/components/auth/membership-request-form'
import { buttonVariants } from '@/components/ui/button'
import { requireAuthenticatedUser } from '@/lib/auth/server'

export const metadata: Metadata = { title: 'Account status' }

interface MembershipRecord {
  id: string
  institution_id: string
  status: string
  requested_role: string | null
  requested_at: string
  reviewed_at: string | null
  institution_membership_roles: { role: string }[]
}

interface InstitutionRecord {
  support_email: string | null
  review_days: number | null
  id: string
  name: string
  is_active: boolean
}

export default async function AccountStatusPage({
  searchParams,
}: {
  searchParams: Promise<{
    institution_access?: string
    setup?: string
    setup_error?: string
    workspace?: string
    resource?: string
  }>
}) {
  const [{ supabase, user }, params] = await Promise.all([
    requireAuthenticatedUser(),
    searchParams,
  ])

  const [
    { data: profile, error: profileError },
    { data: memberships, error: membershipsError },
    { data: institutions, error: institutionsError },
  ] = await Promise.all([
      supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
      supabase
        .from('institution_memberships')
        .select(
          'id, institution_id, status, requested_role, requested_at, reviewed_at, institution_membership_roles(role)',
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('institutions').select('id, name, is_active, support_email, review_days').order('name'),
  ])

  if (institutionsError) throw institutionsError
  if (profileError) throw profileError
  if (membershipsError) throw membershipsError

  const intent = restoreIntent(params.resource, (await cookies()).get('rh_booking_intent')?.value, user.user_metadata.signup_intent)
  const resource = intent?.resource
  const membershipRecords = (memberships ?? []) as unknown as MembershipRecord[]
  const registered = new Set(membershipRecords.map((entry) => entry.institution_id))
  const active = ((institutions ?? []) as InstitutionRecord[]).filter((entry) => entry.is_active)
  const institutionNames = new Map(active.map((entry) => [entry.id, campusName(entry.name)]))
  const options = active.filter((entry) => !registered.has(entry.id)).map(item => ({ ...item, name: campusName(item.name) }))

  const setupMessage =
    params.institution_access === 'denied'
      ? 'Institutional access requires an active institution administrator membership. Review your memberships below.'
      : params.setup_error === 'membership'
      ? 'Your account was created, but the membership request could not be completed. Submit it below or contact an administrator.'
      : params.setup_error === 'profile'
        ? 'Your profile could not be updated. Please contact a ResourceHub administrator.'
        : params.setup_error === 'institution'
          ? 'The selected institution is no longer active. Choose an active institution below.'
          : params.setup_error === 'request_role'
            ? 'Choose an application type below.'
          : null

  return (
    <div className="surface-panel mx-auto w-full max-w-3xl p-4 wrap-anywhere sm:p-6">
      <h1 className="text-2xl font-semibold">Your workspaces</h1>
      <p className="text-ink-muted mt-1.5 text-sm leading-6">
        Signed in as <span className="font-medium text-ink">{user.email}</span>
        {profile?.display_name ? ` (${profile.display_name})` : ''}.
      </p>

      {isUuid(resource) && (
        <Link className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-teal hover:underline" href={`/resources/${resource}`}>
          Return to equipment details
        </Link>
      )}

      {setupMessage ? (
        <p role="alert" className="text-status-rejected bg-status-rejected-bg mt-5 rounded-lg px-3 py-2 text-[13px]">
          {setupMessage}
        </p>
      ) : null}

      <section className="mt-5 space-y-2 rounded-xl border border-line p-4">
        <h2 className="font-semibold">Applications and access</h2>
        <p className="text-sm text-ink-muted">Verify your enrollment, apply for visiting access, register a university or track existing requests.</p>
        <Link href="/access" className={buttonVariants()}>My applications</Link>
        <Link href="/projects" className={buttonVariants({ variant: 'outline' })}>Research projects</Link>
        <Link href="/reviews" className={buttonVariants({ variant: 'outline' })}>Department reviews</Link>
      </section>

      {membershipRecords.length > 0 ? (
        <section className="mt-6 space-y-3" aria-labelledby="membership-heading">
          <h2 id="membership-heading" className="text-base font-semibold">
            Workspace membership
          </h2>
          <ul className="divide-line divide-y rounded-lg border">
            {membershipRecords.map((membership) => {
              const campus = active.find(item => item.id === membership.institution_id)
              const roleNames = membership.institution_membership_roles.map((role) =>
                role.role === 'resource_owner'
                  ? 'Equipment manager'
                  : role.role === 'institution_admin'
                    ? 'Institution Administrator'
                    : role.role === 'visitor' ? 'Visiting access' : 'Student',
              )
              const requestedRoleName =
                membership.requested_role === 'resource_owner'
                  ? 'Equipment manager'
                  : membership.requested_role === 'student'
                    ? 'Student'
                    : null

              return (
                <li key={membership.id} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {institutionNames.get(membership.institution_id) ?? 'Inactive institution'}
                    </span>
                    <span className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize ${
                      membership.status === 'active' ? 'bg-status-approved-bg text-status-approved'
                      : membership.status === 'pending' ? 'bg-status-pending-bg text-status-pending'
                      : membership.status === 'rejected' ? 'bg-status-rejected-bg text-status-rejected'
                      : 'bg-surface text-ink-muted'
                    }`}>{membership.status}</span>
                  </div>
                  <p className="text-ink-muted mt-1 text-xs">
                    {membership.status === 'active'
                      ? `Approved role${roleNames.length === 1 ? '' : 's'}: ${roleNames.join(', ') || 'None'}`
                      : `Requested role: ${requestedRoleName ?? 'Not recorded for this legacy request'}`}
                  </p>
                  <p className="text-ink-muted mt-1 text-xs">
                    Requested {new Date(membership.requested_at).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })} IST
                    {membership.reviewed_at
                      ? ` · Reviewed ${new Date(membership.reviewed_at).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })} IST`
                      : ''}
                  </p>
                  {membership.status === 'active' && membership.institution_membership_roles.some(
                    ({ role }) => role === 'student' || role === 'visitor',
                  ) && <p className="mt-2 text-sm text-ink-muted">
                    Workspace access includes booking history and returns. Check <Link className="text-link underline" href="/access">My applications</Link> for equipment permissions and expiry dates.
                  </p>}
                  {campus && membership.status !== 'active' && <p className="mt-2 text-sm">
                    {membership.status === 'pending' && campus.review_days && 'Expected review within ' + campus.review_days + ' days. '}
                    {campus.support_email && <a className="font-medium text-teal underline" href={'mailto:' + campus.support_email}>Contact campus support</a>}
                  </p>}
                  {membership.status === 'active' && institutionNames.has(membership.institution_id) ? (
                    <div className="mt-3 flex flex-wrap gap-2 [&_a]:max-w-full [&_a]:whitespace-normal">
                      {membership.institution_membership_roles.some(
                        (role) => role.role === 'institution_admin',
                      ) ? (
                        <Link href="/institution/dashboard" className={buttonVariants({ size: 'sm' })}>
                          Administrator workspace
                        </Link>
                      ) : null}
                      {membership.institution_membership_roles.some(
                        (role) => role.role === 'student' || role.role === 'visitor',
                      ) ? (
                        <Link href={studentHref(!intent?.campus || intent.campus === membership.institution_id ? intent : undefined)} className={buttonVariants({ size: 'sm' })}>
                          Booking workspace
                        </Link>
                      ) : null}
                      {membership.institution_membership_roles.some(
                        (role) => role.role === 'resource_owner',
                      ) ? (
                        <Link href="/owner/dashboard" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                          Equipment manager workspace
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
          {membershipRecords.some((membership) => membership.status === 'pending') ? (
            <p role="status" className="rounded-lg bg-status-pending-bg p-3 text-sm leading-6 text-status-pending">
              Your request is pending. {user.email_confirmed_at ? 'Email verified.' : 'Check your inbox to verify your email.'}
              {' '}Your campus decides when to review requests. Ask your department office for the review date or to correct your requested role. Include the request date above.
            </p>
          ) : null}
          {membershipRecords.some((membership) => membership.status === 'rejected') ? (
            <p role="status" className="rounded-lg bg-status-rejected-bg p-3 text-sm leading-6 text-status-rejected">
              A membership request was rejected. Contact that institution’s administrator if you need more information.
            </p>
          ) : null}
        </section>
      ) : null}

      {!profile ? (
        <p role="alert" className="text-ink-muted mt-6 text-sm">
          Your profile is unavailable. Contact a ResourceHub administrator.
        </p>
      ) : options.length ? (
        <details className="mt-6 space-y-3 rounded-lg bg-surface p-4">
          <summary className="cursor-pointer font-semibold">Apply to manage equipment</summary>
          <p className="text-ink-muted text-sm leading-6">
            An administrator at the institution will review your request.
          </p>
          <MembershipRequestForm key={options[0].id} institutions={options} />
        </details>
      ) : !membershipRecords.length ? (
        <p role="status" className="text-ink-muted mt-6 text-sm">
          No institutions are currently accepting membership requests.
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/explore" className={buttonVariants()}>Explore resources</Link>
        <Link href="/security" className={buttonVariants({ variant: 'outline' })}>Security and privacy</Link>
      </div>
    </div>
  )
}
