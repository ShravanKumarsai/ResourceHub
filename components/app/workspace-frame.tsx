import 'server-only'
import { cookies } from 'next/headers'
import { cache, type ReactNode } from 'react'
import { AppShell } from './app-shell'
import { getAccountIdentity, getProfileName } from '@/lib/auth/identity'
import { getVerifiedViewer, requireAuthenticatedUser } from '@/lib/auth/server'
import { getActiveInstitutionMemberships } from '@/lib/auth/workspace'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { navigationContext, resolveWorkspaceAccess } from '@/lib/auth/access'

// Request-scoped. Never infer a grant from the last workspace the browser displayed.
export const workspaceInfo = cache(async () => {
  const jar = await cookies()
  if (!getOptionalSupabaseConfig() || !jar.getAll().some(c => c.name.startsWith('sb-')) ||
      !(await getVerifiedViewer()).user) return null

  const { user, supabase } = await requireAuthenticatedUser()
  const [memberships] = await Promise.all([
    getActiveInstitutionMemberships(supabase, user.id),
    getProfileName(supabase, user.id),
  ])
  const [account, campus] = jar.get('rh_admin_campus')?.value.split(':') ?? []
  const { role, institutionName } = navigationContext(memberships, {
    preferred: jar.get('rh_navigation')?.value,
    adminCampus: account === user.id ? campus : undefined,
    enrolled: !!user.factors?.some(f => f.factor_type === 'totp' && f.status === 'verified'),
  })
  const identity = await getAccountIdentity(supabase, user, institutionName)
  const studentCampuses = resolveWorkspaceAccess(memberships, 'student').institutionIds
  const homeCampuses = memberships.filter(row => row.status === 'active' &&
    row.institution_membership_roles.some(grant => grant.role === 'student')).map(row => row.institution_id)
  const home = role === 'personal' ? '/access' : '/' + role + '/dashboard'
  return { role, home, identity, studentCampuses, homeCampuses, userId: user.id, initialSidebarOpen: jar.get('sidebar_state')?.value !== 'false' }
})

// Pages, actions and RLS still enforce their own permissions.
export async function WorkspaceFrame({ children, guest }: { children: ReactNode; guest?: ReactNode }) {
  const info = await workspaceInfo()
  if (!info) return guest
  return <AppShell role={info.role} userId={info.userId} identity={info.identity} initialSidebarOpen={info.initialSidebarOpen}>
    {children}
  </AppShell>
}

export async function WorkspaceLayout({ children }: { children: ReactNode }) {
  await requireAuthenticatedUser()
  return <WorkspaceFrame>{children}</WorkspaceFrame>
}
