import { institutionDateTime } from './ist'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft, Mail, UsersRound } from 'lucide-react'

export interface InstitutionMembershipDirectoryEntry {
  membership_id: string
  applicant_name: string | null
  applicant_email: string | null
  requested_role: string | null
  approved_roles: string[]
  status: string
  requested_at: string
  reviewed_at: string | null
  late_flag_count: number | null
  late_flag_threshold: number | null
}

function roleLabel(role: string) {
  if (role === 'student') return 'Student'
  if (role === 'visitor') return 'Visiting student or researcher'
  if (role === 'resource_owner') return 'Resource Manager'
  if (role === 'institution_admin') return 'Institution Administrator'
  return role
}

export function MembershipDirectory({
  institutionName,
  entries,
  loadError,
  lateFlagLoadError,
}: {
  institutionName: string
  entries: InstitutionMembershipDirectoryEntry[] | null
  loadError: boolean
  lateFlagLoadError: boolean
}) {
  return (
    <div className="mt-6 min-w-0 wrap-anywhere">
      <Link
        href="/institution/dashboard"
        className="text-ink-muted hover:text-navy inline-flex items-center gap-2 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Institution dashboard
      </Link>

      <header className="mt-7">
        <p className="eyebrow">INSTITUTION ADMINISTRATION</p>
        <div className="mt-2 flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-navy text-emphasis">
            <UsersRound className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Membership directory
            </h1>
            <p className="text-ink-muted mt-1 text-sm">{institutionName}</p>
          </div>
        </div>
        <p className="text-ink-muted mt-4 max-w-2xl text-sm leading-6">
          Membership details are available only to active administrators of this institution.
          Keep contact details private. A workspace role can remain active for returns and history after booking access ends. Check granted access for current permissions.
        </p>
        <Link href="/institution/access" className="inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline">
          Review applications and manage access
        </Link>
      </header>

      {loadError || entries === null ? (
        <section
          role="alert"
          className="mt-7 rounded-xl border border-status-pending/25 bg-status-pending-bg p-5"
        >
          <h2 className="text-sm font-semibold text-status-pending">
            Membership information could not be loaded
          </h2>
          <p className="text-ink-muted mt-1 text-sm">
            Refresh the page to try again.
          </p>
        </section>
      ) : entries.length === 0 ? (
        <section className="mt-7 rounded-xl border border-dashed border-line p-8 text-center">
          <h2 className="font-semibold">No membership records yet</h2>
          <p className="text-ink-muted mt-1 text-sm">
            Requests and approved members for this institution will appear here.
          </p>
        </section>
      ) : (
        <>
        {lateFlagLoadError ? (
          <p role="alert" className="mt-5 rounded-lg border border-status-pending/25 bg-status-pending-bg p-3 text-sm text-status-pending">
            Late-return threshold indicators could not be loaded. Refresh to retry.
          </p>
        ) : null}
        <ul className="mt-7 space-y-3">
          {entries.map((entry) => {
            const roles =
              entry.status === 'active'
                ? entry.approved_roles.map(roleLabel)
                : entry.requested_role
                  ? [roleLabel(entry.requested_role)]
                  : []

            return (
              <li
                key={entry.membership_id}
                className="surface-panel p-4 sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="wrap-anywhere font-semibold">
                      {entry.applicant_name?.trim() || 'Name not provided'}
                    </h2>
                    <p className="text-ink-muted mt-1 flex min-w-0 items-center gap-1.5 break-all text-sm">
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      {entry.applicant_email || 'Email unavailable'}
                    </p>
                    <p className="text-ink-muted mt-2 text-sm">
                      {entry.status === 'active' ? 'Approved role' : 'Requested role'}:
                      {' '}{roles.join(', ') || 'Not recorded for this legacy request'}
                    </p>
                    {entry.status === 'active' &&
                    entry.approved_roles.includes('student') &&
                    entry.late_flag_count !== null &&
                    entry.late_flag_threshold !== null ? (
                      <p
                        className={
                          entry.late_flag_count >= entry.late_flag_threshold
                            ? 'mt-2 w-fit rounded-full bg-status-rejected-bg px-3 py-1 text-xs font-medium text-status-rejected'
                            : 'mt-2 w-fit rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink-muted'
                        }
                      >
                        {entry.late_flag_count >= entry.late_flag_threshold
                          ? `Late-return threshold reached (${entry.late_flag_count} flags)`
                          : `Late returns: ${entry.late_flag_count} / ${entry.late_flag_threshold}`}
                      </p>
                    ) : null}
                  </div>
                  <span className={`w-fit rounded-md px-3 py-1 text-xs font-semibold capitalize ${entry.status === 'active'
                    ? 'bg-status-approved-bg text-status-approved' : entry.status === 'pending'
                      ? 'bg-status-pending-bg text-status-pending' : 'bg-surface text-navy'}`}>
                    {entry.status}
                  </span>
                </div>
                <p className="text-ink-muted mt-3 text-xs">
                  Requested {institutionDateTime(entry.requested_at)}
                  {entry.reviewed_at ? ` · Reviewed ${institutionDateTime(entry.reviewed_at)}` : ''}
                </p>
              </li>
            )
          })}
        </ul>
        </>
      )}
    </div>
  )
}
