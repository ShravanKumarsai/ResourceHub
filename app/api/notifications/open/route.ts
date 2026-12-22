import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { resolveWorkspaceAccess, type MembershipAccessRow } from '@/lib/auth/access'
import { jsonResponse } from '@/lib/notifications/api'

export const dynamic = 'force-dynamic'

// Browser notifications can outlive the session. Resolve the inbox from
// current permissions rather than a role, user or URL in the push payload.
export async function GET() {
  const { supabase, user } = await requireAuthenticatedUser()
  const { data, error } = await supabase
    .from('institution_memberships')
    .select('institution_id, status, requested_role, institution_membership_roles(role), institutions!inner(is_active)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .eq('institutions.is_active', true)

  if (error) return jsonResponse({ error: 'inbox_unavailable' }, 503)
  const memberships = (data ?? []) as unknown as MembershipAccessRow[]
  for (const [workspace, path] of [
    ['resource_manager', '/owner/notifications'],
    ['student', '/student/notifications'],
    ['institution_admin', '/institution/notifications'],
  ] as const) {
    if (resolveWorkspaceAccess(memberships, workspace).status === 'authorized') {
      redirect(path)
    }
  }
  redirect('/auth/status')
}
