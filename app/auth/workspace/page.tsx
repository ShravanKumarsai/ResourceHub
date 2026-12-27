import type { Metadata } from 'next'
import { restoreIntent, studentHref } from '@/lib/auth/intent'
import { cookies } from 'next/headers'
import { RouteLink as Link } from '@/components/ui/route-link'
import { redirect } from 'next/navigation'
import { LockKeyhole, ShieldAlert } from 'lucide-react'
import { RolePicker } from '@/components/auth/role-picker'
import { authorizedWorkspaces, isWorkspace, selectWorkspace, withResource, workspaceDestination, type WorkspaceId } from '@/lib/auth/access'
import { buttonVariants } from '@/components/ui/button'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { getWorkspaceAccess, getActiveInstitutionMemberships } from '@/lib/auth/workspace'

export const metadata: Metadata = { title: 'Workspace access' }

const workspaceLabels: Record<WorkspaceId, string> = {
  student: 'Student / Researcher',
  resource_manager: 'Equipment manager',
  institution_admin: 'Institution Administrator',
}

export default async function WorkspaceAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; resource?: string; choose?: string }>
}) {
  const params = await searchParams
  const { supabase, user } = await requireAuthenticatedUser('workspace', params.resource)
  const cookieStore = await cookies()
  const intent = restoreIntent(params.resource, cookieStore.get('rh_booking_intent')?.value, user.user_metadata.signup_intent)
  function destination(workspace: WorkspaceId, ids: string[]) {
    if (workspace !== 'student') return workspaceDestination(workspace, undefined)
    if (intent?.campus && !ids.includes(intent.campus)) return withResource('/auth/status', intent.resource)
    return studentHref(intent)
  }
  if (!isWorkspace(params.workspace)) {
    const memberships = await getActiveInstitutionMemberships(supabase, user.id)
    const eligible = memberships.filter(m => m.status === 'active' && m.institution_membership_roles.some(r => r.role === 'student')).map(m => m.institution_id)
    const [account, preferred] = cookieStore.get('rh_workspace')?.value.split(':') ?? []
    const workspace = selectWorkspace(memberships, {
      preferred: account === user.id ? preferred : undefined,
      resource: intent?.resource,
    })
    if (workspace && params.choose !== '1') redirect(destination(workspace, eligible))
    const available = authorizedWorkspaces(memberships)
    if (available.length > 1) return <RolePicker available={available} studentPath={destination('student', eligible)} />
    redirect(withResource('/auth/status', params.resource))
  }
  const workspace = params.workspace
  const { status: access, institutionIds } = await getWorkspaceAccess(supabase, user.id, workspace)
  if (access === 'authorized') redirect(destination(workspace, institutionIds))

  const waitingForReview = access === 'pending' || access === 'rejected'

  return (
    <div className="border-line w-full max-w-2xl rounded-2xl border bg-white p-6 shadow-sm sm:p-8">
      <span
        className={`flex size-12 items-center justify-center rounded-2xl ${
          waitingForReview
            ? 'bg-status-pending-bg text-status-pending'
            : 'bg-status-rejected-bg text-status-rejected'
        }`}
      >
        {waitingForReview ? (
          <LockKeyhole className="size-5" aria-hidden="true" />
        ) : (
          <ShieldAlert className="size-5" aria-hidden="true" />
        )}
      </span>

      <h1 className="mt-5 text-2xl font-semibold">
        {access === 'pending'
            ? `${workspaceLabels[workspace]} access is awaiting approval`
            : access === 'rejected'
              ? `${workspaceLabels[workspace]} request was rejected`
              : 'You do not have access to this workspace'}
      </h1>
      <p className="text-ink-muted mt-2 text-sm leading-6">
        {access === 'pending'
            ? 'Your institution membership request is pending. An institution administrator must approve it before you can enter this workspace.'
            : access === 'rejected'
              ? 'Your institution membership request was rejected. Contact an institution administrator if you believe this is incorrect.'
              : `Your account does not have an active ${workspaceLabels[workspace]} role at an active institution. Review your memberships to choose a workspace.`}
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href={withResource('/auth/status', params.resource)} className={buttonVariants()}>
          View memberships and workspaces
        </Link>
        <Link href="/explore" className={buttonVariants({ variant: 'outline' })}>
          Explore resources
        </Link>
      </div>
    </div>
  )
}
