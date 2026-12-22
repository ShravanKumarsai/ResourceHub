import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LockKeyhole, ShieldAlert } from 'lucide-react'
import { isWorkspace, workspaceDestination, type WorkspaceId } from '@/lib/auth/access'
import { buttonVariants } from '@/components/ui/button'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { getWorkspaceAccess } from '@/lib/auth/workspace'

export const metadata: Metadata = { title: 'Workspace access' }

const workspaceLabels: Record<WorkspaceId, string> = {
  student: 'Student / Researcher',
  resource_manager: 'Resource Manager',
  institution_admin: 'Institution Administrator',
}

export default async function WorkspaceAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; resource?: string }>
}) {
  const [{ supabase, user }, params] = await Promise.all([
    requireAuthenticatedUser(),
    searchParams,
  ])
  if (!isWorkspace(params.workspace)) redirect('/auth/status')
  const workspace = params.workspace
  const { status: access } = await getWorkspaceAccess(supabase, user.id, workspace)
  if (access === 'authorized') redirect(workspaceDestination(workspace, params.resource))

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
              : `Your account does not have an active ${workspaceLabels[workspace]} role at an active institution. Choosing a workspace never grants access.`}
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/auth/status" className={buttonVariants()}>
          View memberships and workspaces
        </Link>
        <Link href="/explore" className={buttonVariants({ variant: 'outline' })}>
          Explore resources
        </Link>
      </div>
    </div>
  )
}
