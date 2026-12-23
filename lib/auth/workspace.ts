import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import {
  resolveWorkspaceAccess,
  type MembershipAccessRow,
  type WorkspaceId,
} from '@/lib/auth/access'

export type { WorkspaceAccessStatus, WorkspaceId } from '@/lib/auth/access'

export async function getActiveInstitutionMemberships(
  supabase: Awaited<ReturnType<typeof requireAuthenticatedUser>>['supabase'],
  userId: string,
) {
  const { data, error } = await supabase
    .from('institution_memberships')
    .select(
      'institution_id, status, requested_role, institution_membership_roles(role), institutions!inner(is_active)',
    )
    .eq('user_id', userId)
    .eq('institutions.is_active', true)

  if (error) throw error
  return (data ?? []) as unknown as MembershipAccessRow[]
}

export async function getWorkspaceAccess(
  supabase: Awaited<ReturnType<typeof requireAuthenticatedUser>>['supabase'],
  userId: string,
  workspace: WorkspaceId,
) {
  return resolveWorkspaceAccess(await getActiveInstitutionMemberships(supabase, userId), workspace)
}

export const requireWorkspaceRole = cache(async (workspace: 'student' | 'resource_manager') => {
  const { supabase, user } = await requireAuthenticatedUser()
  const { status, institutionIds } = await getWorkspaceAccess(supabase, user.id, workspace)
  if (status !== 'authorized') {
    redirect(`/auth/workspace?workspace=${workspace}`)
  }
  return { supabase, user, institutionIds }
})
